import React, { useCallback, useEffect, useRef, useState } from 'react';
import {
  View,
  Text,
  FlatList,
  StyleSheet,
  ActivityIndicator,
  RefreshControl,
  TouchableOpacity,
} from 'react-native';
import { useFocusEffect, useNavigation, useRoute, RouteProp } from '@react-navigation/native';
import { Ionicons } from '@expo/vector-icons';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { supabase } from '../lib/supabase';
import { Anecdote, HistoryEntry, Statistiques } from '../types';
import { imagePubliee, tableImagesAbsente, type PhotoAnecdote } from '../lib/imageAnecdote';
import { libelleJoker } from '../lib/serie';
import { nouveautesOuvertes } from '../lib/ouverture';
import BilanAnnee from '../components/BilanAnnee';
import { libelleSerie } from '../components/Serie';
import { chargerBilan, type BilanMontrable } from '../lib/monBilan';

/** Forme renvoyée par la jointure : Supabase imbrique l'anecdote sous une clé. */
interface HistoryRow {
  id: string;
  user_id: string;
  anecdote_id: string;
  sent_at: string;
  sent_on: string | null;
  read_at: string | null;
  anecdote: Anecdote | null;
}

type Filtre = 'tout' | 'non_lues';

/**
 * L'accueil peut demander l'ouverture directe sur le rattrapage. `demandeLe`
 * n'est pas décoratif : sans lui, un second appui sur la relance ne changerait
 * rien puisque `filtre` porterait déjà la même valeur, et l'écran resterait sur
 * l'onglet que le lecteur avait choisi entre-temps.
 */
type ParamsListe = { Liste: { filtre?: Filtre; demandeLe?: number } | undefined };

/** Date du jour au format AAAA-MM-JJ, dans le fuseau de l'appareil. */
function aujourdhui(): string {
  const d = new Date();
  const mois = String(d.getMonth() + 1).padStart(2, '0');
  const jour = String(d.getDate()).padStart(2, '0');
  return `${d.getFullYear()}-${mois}-${jour}`;
}

/**
 * En retard, et pas seulement pas encore lue : la journée en cours est exclue,
 * exactement comme dans `mes_statistiques`. Sinon le compteur de l'onglet et
 * les pastilles de la liste se contrediraient d'une unité toute la journée.
 */
function estEnRetard(entry: HistoryEntry, jour: string): boolean {
  return !entry.read_at && !!entry.sent_on && entry.sent_on < jour;
}

export default function HistoryScreen() {
  const navigation = useNavigation<any>();
  const insets = useSafeAreaInsets();
  const { params } = useRoute<RouteProp<ParamsListe, 'Liste'>>();
  const [entries, setEntries] = useState<HistoryEntry[]>([]);
  const [stats, setStats] = useState<Statistiques | null>(null);
  const [bilan, setBilan] = useState<BilanMontrable | null>(null);
  const [filtre, setFiltre] = useState<Filtre>('tout');
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);

  // Le plus grand retard observé depuis le dernier carnet à jour. C'est lui
  // qu'on annonce au moment du rattrapage : « tu as rattrapé 3 anecdotes »,
  // pas « tu en as rattrapé 1 », qui serait vrai mais mesquin.
  const retardMax = useRef(0);
  const [rattrapage, setRattrapage] = useState<number | null>(null);

  useEffect(() => {
    if (params?.filtre) setFiltre(params.filtre);
  }, [params?.filtre, params?.demandeLe]);

  useFocusEffect(
    useCallback(() => {
      loadHistory();
    }, [])
  );

  async function loadHistory() {
    // La session du téléphone suffit : la base vérifie le jeton à chaque appel.
    const { data: auth } = await supabase.auth.getSession();
    const lecteur = auth.session?.user.id;
    if (!lecteur) {
      setLoading(false);
      setRefreshing(false);
      return;
    }

    const compteurs = Promise.all([supabase.rpc('mes_statistiques'), chargerBilan()]);
    const { data, error } = await supabase
      .from('user_anecdote_history')
      .select('id, user_id, anecdote_id, sent_at, sent_on, read_at, anecdote:anecdotes(*)')
      .eq('user_id', lecteur)
      .order('sent_at', { ascending: false })
      .returns<HistoryRow[]>();

    if (error) {
      console.error(error);
    } else if (data) {
      // L'image n'est pas dans la ligne d'anecdote. Avant la migration, cette
      // lecture échoue : on garde l'historique tel quel, sans photo.
      const ids = data.map((row) => row.anecdote_id);
      const photos = new Map<string, PhotoAnecdote>();
      // Des centaines d'UUID dans une seule URL dépassent ce que PostgREST accepte.
      const TRANCHE = 80;
      const colonnesCompletes =
        'anecdote_id, url, largeur, hauteur, auteur, licence, url_source, texte_alternatif, statut, legende, type_vue';
      const colonnesAvantLegende =
        'anecdote_id, url, largeur, hauteur, auteur, licence, url_source, texte_alternatif, statut';
      let colonnes = colonnesCompletes;
      let tableAbsente = false;
      for (let i = 0; i < ids.length && !tableAbsente; i += TRANCHE) {
        const { data: images, error: erreurImages } = await supabase
          .from('anecdote_images')
          .select(colonnes)
          .eq('statut', 'publiee')
          .in('anecdote_id', ids.slice(i, i + TRANCHE));
        if (erreurImages && colonnes === colonnesCompletes && /legende|type_vue/i.test(erreurImages.message ?? '')) {
          // Migration de la légende pas encore appliquée : on relit sans elle.
          colonnes = colonnesAvantLegende;
          i -= TRANCHE;
          continue;
        }
        if (erreurImages) {
          tableAbsente = tableImagesAbsente(erreurImages.message ?? '');
          if (!tableAbsente) console.error(erreurImages);
          break;
        }
        for (const ligne of (images ?? []) as unknown as (PhotoAnecdote & { anecdote_id: string })[]) {
          const image = imagePubliee(ligne);
          if (image) photos.set(ligne.anecdote_id, image);
        }
      }
      setEntries(
        data.map((row) => ({
          ...row,
          anecdote: row.anecdote
            ? { ...row.anecdote, image: photos.get(row.anecdote_id) ?? null }
            : undefined,
        })),
      );
    }

    const [{ data: mesures }, annee] = await compteurs;
    setBilan(annee);
    const mesuresLues = (mesures as Statistiques[] | null)?.[0] ?? null;
    setStats(mesuresLues);

    // Le moment du rattrapage : le retard vient de tomber à zéro. On le
    // célèbre une fois, à ce passage précis, puis on n'en reparle plus.
    const retard = mesuresLues?.non_lues ?? 0;
    if (retard > 0) {
      retardMax.current = Math.max(retardMax.current, retard);
      setRattrapage(null);
    } else if (retardMax.current > 0) {
      setRattrapage(retardMax.current);
      retardMax.current = 0;
      // Plus rien à filtrer : l'onglet disparaît, mieux vaut ne pas laisser
      // le lecteur seul devant une liste vide.
      setFiltre('tout');
    }

    setLoading(false);
    setRefreshing(false);
  }

  if (loading) {
    return (
      <View style={styles.center}>
        <ActivityIndicator size="large" />
      </View>
    );
  }

  const jour = aujourdhui();
  const retard = stats?.non_lues ?? 0;
  const visibles = filtre === 'non_lues' ? entries.filter((e) => estEnRetard(e, jour)) : entries;

  return (
    <FlatList
      style={styles.container}
      contentContainerStyle={[styles.content, { paddingTop: insets.top + 20 }]}
      data={visibles}
      keyExtractor={(item) => item.id}
      refreshControl={
        <RefreshControl
          refreshing={refreshing}
          onRefresh={() => {
            setRefreshing(true);
            loadHistory();
          }}
        />
      }
      ListHeaderComponent={
        <View style={styles.entete}>
          <Text style={styles.titre} accessibilityRole="header">Historique</Text>

          {/* Le carnet ne dit toujours pas combien d'anecdotes existent dans la
              ville : annoncer « 12 des 30 » révélait la taille du stock et
              transformait une découverte quotidienne en compte à rebours. */}
          {!!stats && entries.length > 0 && (
            <>
              <View style={styles.carnet}>
                <View style={styles.flamme}>
                  {stats.serie > 0 && <Ionicons name="flame" size={20} color="#b3402f" />}
                  <Text style={[styles.carnetTitre, stats.serie === 0 && styles.carnetTitreCasse]}>
                    {libelleSerie(stats)}
                  </Text>
                </View>
                {nouveautesOuvertes() && !!libelleJoker(stats) && (
                  <Text style={styles.carnetJoker}>{libelleJoker(stats)}</Text>
                )}
                <Text style={styles.carnetDetail}>
                  {stats.total_lues} lues ·{' '}
                  <Text style={retard > 0 ? styles.carnetRetard : undefined}>
                    {retard} non lue{retard > 1 ? 's' : ''}
                  </Text>{' '}
                  · record {stats.record} jour{stats.record > 1 ? 's' : ''}
                </Text>

                {/* Carnet à jour, état permanent : une ligne, pas un encadré. */}
                {retard === 0 && stats.total_lues > 0 && (
                  <Text style={styles.carnetAJour}>
                    <Text style={styles.carnetAJourCoche}>✓</Text> {stats.total_lues} anecdote
                    {stats.total_lues > 1 ? 's' : ''} lue{stats.total_lues > 1 ? 's' : ''}, aucune
                    oubliée.
                  </Text>
                )}

                {/* Le rattrapage, lui, est un événement : il a droit à son cadre,
                    une seule fois, à l'instant où le retard vient d'être soldé. */}
                {rattrapage !== null && (
                  <View style={styles.cachet}>
                    <Text style={styles.cachetTitre}>Carnet à jour</Text>
                    <Text style={styles.cachetTexte}>
                      Tu as rattrapé{' '}
                      <Text style={styles.cachetFort}>
                        {rattrapage} anecdote{rattrapage > 1 ? 's' : ''}
                      </Text>
                      . Plus rien ne t'attend.
                    </Text>
                  </View>
                )}
              </View>

              {!!bilan && (
                <View style={styles.bilan}>
                  <BilanAnnee bilan={bilan} />
                </View>
              )}

              {retard > 0 && (
                <View style={styles.onglets}>
                  <TouchableOpacity
                    accessibilityRole="button"
                    style={[styles.onglet, filtre === 'tout' && styles.ongletActif]}
                    onPress={() => setFiltre('tout')}
                  >
                    <Text style={[styles.ongletTexte, filtre === 'tout' && styles.ongletTexteActif]}>
                      Tout
                    </Text>
                  </TouchableOpacity>
                  <TouchableOpacity
                    accessibilityRole="button"
                    style={[styles.onglet, filtre === 'non_lues' && styles.ongletActif]}
                    onPress={() => setFiltre('non_lues')}
                  >
                    <Text
                      style={[styles.ongletTexte, filtre === 'non_lues' && styles.ongletTexteActif]}
                    >
                      Non lues · {retard}
                    </Text>
                  </TouchableOpacity>
                </View>
              )}
            </>
          )}
        </View>
      }
      ListEmptyComponent={
        <Text style={styles.emptyText}>
          {filtre === 'non_lues'
            ? 'Plus rien à rattraper.'
            : "Pas encore d'anecdote lue. Reviens demain !"}
        </Text>
      }
      renderItem={({ item, index }) => {
        const enRetard = estEnRetard(item, jour);
        return (
          <TouchableOpacity
            // Les lignes se suivent sur une seule carte : seules la première et
            // la dernière en portent les coins.
            style={[
              styles.ligne,
              index === 0 && styles.premiere,
              index === visibles.length - 1 && styles.derniere,
            ]}
            accessibilityRole="button"
            // Une anecdote dont le texte a disparu de la base ne s'ouvre pas :
            // la carte reste alors inerte plutôt que d'afficher un écran vide.
            disabled={!item.anecdote}
            onPress={() =>
              navigation.navigate('Anecdote', {
                anecdote: item.anecdote,
                luLe: item.read_at ?? undefined,
              })
            }
          >
            <View style={styles.textes}>
              <View style={styles.quand}>
                {/* Le code de la messagerie non lue : une pastille, rien à lire. */}
                {enRetard && <View style={styles.pastille} />}
                <Text style={[styles.date, enRetard && styles.dateNonLue]}>
                  {new Date(item.sent_at).toLocaleDateString('fr-FR', {
                    day: 'numeric',
                    month: 'long',
                    year: 'numeric',
                  })}
                </Text>
              </View>
              <Text style={styles.histoire}>{item.anecdote?.title}</Text>
              <Text style={styles.lieu}>
                {item.anecdote?.city}
                {item.anecdote?.period ? ` · ${item.anecdote.period}` : ''}
              </Text>
            </View>
            {!!item.anecdote && <Ionicons name="chevron-forward" size={18} color="#6a605b" />}
          </TouchableOpacity>
        );
      }}
    />
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: '#faf6f1' },
  content: { paddingHorizontal: 20, paddingBottom: 40, flexGrow: 1 },
  center: { flex: 1, justifyContent: 'center', alignItems: 'center', backgroundColor: '#faf6f1' },
  entete: { marginBottom: 16 },
  titre: { fontSize: 28, lineHeight: 34, fontWeight: '800', letterSpacing: -0.4, color: '#1a1a1a' },
  emptyText: { textAlign: 'center', fontSize: 16, lineHeight: 22, color: '#6a605b', marginTop: 40 },

  carnet: {
    marginTop: 18,
    padding: 16,
    borderRadius: 16,
    borderWidth: 1,
    borderColor: '#e6e1db',
    backgroundColor: '#fff',
  },
  flamme: { flexDirection: 'row', alignItems: 'center', gap: 6 },
  carnetTitre: { flexShrink: 1, fontSize: 19, lineHeight: 25, fontWeight: '800', color: '#b3402f' },
  // Une série cassée perd la couleur, pas la place : c'est un constat, pas
  // une alerte, et la phrase donne déjà l'action à faire.
  carnetTitreCasse: { color: '#6a605b' },
  carnetJoker: { fontSize: 14, lineHeight: 20, color: '#6a605b', marginTop: 4 },
  carnetDetail: { fontSize: 14, lineHeight: 20, color: '#6a605b', marginTop: 4 },
  carnetRetard: { color: '#b3402f', fontWeight: '700' },
  carnetAJour: { fontSize: 14, lineHeight: 20, color: '#6a605b', marginTop: 4 },
  carnetAJourCoche: { color: '#b3402f', fontWeight: '700' },

  cachet: { marginTop: 14, padding: 14, borderRadius: 14, backgroundColor: '#fbeeeb' },
  cachetTitre: { fontSize: 16, lineHeight: 21, fontWeight: '800', color: '#b3402f' },
  cachetTexte: { fontSize: 14, lineHeight: 20, color: '#1a1a1a', marginTop: 2 },
  cachetFort: { fontWeight: '700' },

  // La carte du bilan porte déjà sa marge du bas.
  bilan: { marginTop: 16, marginBottom: -16 },
  onglets: { flexDirection: 'row', flexWrap: 'wrap', gap: 8, marginTop: 16 },
  onglet: {
    minHeight: 40,
    justifyContent: 'center',
    paddingHorizontal: 16,
    borderRadius: 20,
    borderWidth: 1,
    borderColor: '#e6e1db',
    backgroundColor: '#fff',
  },
  ongletActif: { backgroundColor: '#b3402f', borderColor: '#b3402f' },
  ongletTexte: { fontSize: 14, lineHeight: 19, fontWeight: '700', color: '#6a605b' },
  ongletTexteActif: { color: '#fff' },

  ligne: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    paddingVertical: 14,
    paddingHorizontal: 16,
    borderWidth: 1,
    borderTopWidth: 0,
    borderColor: '#e6e1db',
    backgroundColor: '#fff',
  },
  premiere: { borderTopWidth: 1, borderTopLeftRadius: 16, borderTopRightRadius: 16 },
  derniere: { borderBottomLeftRadius: 16, borderBottomRightRadius: 16 },
  textes: { flex: 1, minWidth: 0 },
  quand: { flexDirection: 'row', alignItems: 'center', gap: 7 },
  pastille: { width: 8, height: 8, borderRadius: 4, backgroundColor: '#b3402f' },
  date: { fontSize: 13, lineHeight: 18, color: '#6a605b' },
  dateNonLue: { fontWeight: '700', color: '#b3402f' },
  histoire: { fontSize: 16, lineHeight: 22, fontWeight: '700', color: '#1a1a1a', marginTop: 2 },
  lieu: { fontSize: 13, lineHeight: 18, color: '#6a605b', marginTop: 2 },
});
