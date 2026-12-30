import React, { useCallback, useMemo, useRef, useState } from 'react';
import {
  ActivityIndicator,
  AppState,
  Linking,
  Platform,
  RefreshControl,
  ScrollView,
  StyleSheet,
  Text,
  TouchableOpacity,
  View,
} from 'react-native';
import { useFocusEffect, useNavigation } from '@react-navigation/native';
import { Ionicons } from '@expo/vector-icons';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { supabase } from '../lib/supabase';
import {
  PRECISION_MAX_M,
  autour,
  libelleDistance,
  lienPlan,
  marquerLue,
  type Endroit,
  type LieuAnecdote,
} from '../lib/autour';
import { accesPosition, demanderPosition, releverPosition, type Releve } from '../lib/position';
import { alerteReseau, notifierErreurSession } from '../lib/avisMagasin';
import { noter } from '../lib/mesure';
import { t } from '../lib/textes';
import type { Anecdote } from '../types';

/**
 * Où en est l'écran. « expliquer » précède la fenêtre du système : elle ne
 * s'affiche qu'une fois sur iOS, et un refus réflexe serait définitif.
 */
type Etat = 'attente' | 'expliquer' | 'reglages' | 'coupee' | 'introuvable' | 'reseau' | 'pret';

/** Revenir sur l'onglet ne relance pas le GPS à chaque fois. */
const FRAICHEUR_MS = 60_000;

/**
 * Les anecdotes des lieux à quelques minutes à pied. La position est relevée
 * une fois, à l'ouverture, et reste sur le téléphone : la base envoie tous
 * les lieux, et c'est ici qu'on mesure.
 */
export default function AutourScreen() {
  const navigation = useNavigation<any>();
  const insets = useSafeAreaInsets();
  const [etat, setEtat] = useState<Etat>('attente');
  const [releve, setReleve] = useState<Releve | null>(null);
  const [lieux, setLieux] = useState<LieuAnecdote[]>([]);
  const [rafraichit, setRafraichit] = useState(false);
  const [ouverture, setOuverture] = useState<string | null>(null);
  const releveLe = useRef(0);
  const enCours = useRef(false);
  const mesure = useRef(false);

  const chercher = useCallback(async (force = false) => {
    if (enCours.current) return;
    if (!force && Date.now() - releveLe.current < FRAICHEUR_MS) return;
    enCours.current = true;
    try {
      const acces = await accesPosition();
      if (acces !== 'accorde') {
        releveLe.current = 0;
        setEtat(acces === 'reglages' ? 'reglages' : 'expliquer');
        return;
      }
      // Une liste déjà affichée reste en place pendant la nouvelle mesure.
      setEtat((e) => (e === 'pret' ? e : 'attente'));
      const [position, reponse] = await Promise.all([releverPosition(), supabase.rpc('lieux_autour')]);
      if (reponse.error) {
        console.error(reponse.error);
        notifierErreurSession();
        setEtat('reseau');
        return;
      }
      if ('probleme' in position) {
        setEtat(position.probleme);
        return;
      }
      const recus = (reponse.data ?? []) as LieuAnecdote[];
      setLieux(recus);
      setReleve(position.releve);
      releveLe.current = Date.now();
      setEtat('pret');
      if (!mesure.current) {
        mesure.current = true;
        const vu = autour(recus, position.releve);
        // Combien, jamais où.
        noter('autour_affiche', { a_pied: vu.aPied, endroits: vu.endroits.length });
      }
    } catch (erreur) {
      console.error(erreur);
      setEtat('introuvable');
    } finally {
      enCours.current = false;
      setRafraichit(false);
    }
  }, []);

  useFocusEffect(
    useCallback(() => {
      void chercher();
      // De retour des réglages du téléphone, ou après avoir marché.
      const abonnement = AppState.addEventListener('change', (e) => {
        if (e === 'active') void chercher();
      });
      return () => abonnement.remove();
    }, [chercher]),
  );

  async function autoriser() {
    const acces = await demanderPosition();
    if (acces === 'accorde') {
      void chercher(true);
      return;
    }
    noter('autour_refuse');
    setEtat(acces === 'reglages' ? 'reglages' : 'expliquer');
  }

  async function ouvrir(id: string) {
    if (ouverture) return;
    setOuverture(id);
    const { data, error } = await supabase.rpc('lire_anecdote_autour', { p_anecdote_id: id });
    setOuverture(null);
    const anecdote = data as Anecdote | null;
    if (error || !anecdote) {
      if (error) console.error(error);
      alerteReseau(t('autour.erreurHistoire'));
      return;
    }
    setLieux((l) => marquerLue(l, id));
    noter('autour_lue', { anecdote_id: id });
    navigation.navigate('AnecdoteAutour', { anecdote });
  }

  const vue = useMemo(() => (releve ? autour(lieux, releve) : null), [lieux, releve]);
  const precise = releve?.precision == null || releve.precision <= PRECISION_MAX_M;

  return (
    <ScrollView
      style={styles.container}
      contentContainerStyle={[styles.content, { paddingTop: insets.top + 20 }]}
      refreshControl={
        etat === 'pret' ? (
          <RefreshControl
            refreshing={rafraichit}
            onRefresh={() => {
              setRafraichit(true);
              void chercher(true);
            }}
          />
        ) : undefined
      }
    >
      <View style={styles.entete}>
        <Text style={styles.titre} accessibilityRole="header">
          {t('autour.titre')}
        </Text>
        <Text style={styles.intro}>
          {etat === 'pret' && vue && !vue.aPied && vue.endroits.length > 0
            ? t('autour.introLoin')
            : t('autour.intro')}
        </Text>
      </View>

      {etat === 'attente' && (
        <View style={styles.attente}>
          <ActivityIndicator size="large" />
          <Text style={styles.intro}>{t('autour.attente')}</Text>
        </View>
      )}

      {etat === 'expliquer' && (
        <Message
          icone="walk-outline"
          titre={t('autour.expliquerTitre')}
          texte={t('autour.expliquerTexte')}
          bouton={t('autour.continuer')}
          onPress={autoriser}
        />
      )}
      {etat === 'reglages' && (
        <Message
          icone="location-outline"
          titre={t('autour.reglagesTitre')}
          texte={t('autour.reglagesTexte')}
          bouton={t('autour.ouvrirReglages')}
          onPress={() => void Linking.openSettings()}
        />
      )}
      {(etat === 'coupee' || etat === 'introuvable' || etat === 'reseau') && (
        <Message
          icone={etat === 'reseau' ? 'cloud-offline-outline' : 'location-outline'}
          titre={t(`autour.${etat}Titre`)}
          texte={t(`autour.${etat}Texte`)}
          bouton={t('autour.reessayer')}
          onPress={() => {
            setEtat('attente');
            void chercher(true);
          }}
        />
      )}

      {etat === 'pret' && !!vue && (
        <>
          {!precise && <Text style={styles.note}>{t('autour.approximative')}</Text>}
          {vue.endroits.length === 0 && (
            <Message icone="map-outline" titre={t('autour.videTitre')} texte={t('autour.videTexte')} />
          )}
          {vue.endroits.map((e) => (
            <CarteEndroit key={e.cle} endroit={e} precise={precise} ouverture={ouverture} onOuvrir={ouvrir} />
          ))}
        </>
      )}
    </ScrollView>
  );
}

function CarteEndroit({
  endroit,
  precise,
  ouverture,
  onOuvrir,
}: {
  endroit: Endroit;
  precise: boolean;
  ouverture: string | null;
  onOuvrir: (id: string) => void;
}) {
  return (
    <View style={styles.carte}>
      <View style={styles.lieu}>
        <View style={styles.lieuTextes}>
          <Text style={styles.distance}>{libelleDistance(endroit.metres, precise)}</Text>
          <Text style={styles.nom} numberOfLines={3}>
            {endroit.nom}
          </Text>
          <Text style={styles.ville}>{endroit.ville}</Text>
        </View>
        <TouchableOpacity
          style={styles.plan}
          accessibilityRole="button"
          accessibilityLabel={t('autour.planLabel', { lieu: endroit.nom })}
          onPress={() => {
            Linking.openURL(lienPlan(endroit, Platform.OS)).catch(() => alerteReseau(t('autour.erreurPlan')));
          }}
        >
          <Ionicons name="navigate-outline" size={18} color="#b3402f" />
          <Text style={styles.planTexte}>{t('autour.plan')}</Text>
        </TouchableOpacity>
      </View>
      {endroit.histoires.map((h) => (
        <TouchableOpacity
          key={h.id}
          style={styles.histoire}
          accessibilityRole="button"
          accessibilityLabel={h.lue ? `${h.titre}, ${t('autour.lue')}` : h.titre}
          accessibilityState={{ busy: ouverture === h.id }}
          onPress={() => onOuvrir(h.id)}
        >
          <View style={styles.histoireTextes}>
            <Text style={[styles.histoireTitre, h.lue && styles.histoireLue]}>{h.titre}</Text>
            {h.lue && <Text style={styles.lue}>{t('autour.lue')}</Text>}
          </View>
          {ouverture === h.id ? (
            <ActivityIndicator size="small" />
          ) : (
            <Ionicons name="chevron-forward" size={18} color="#b3402f" />
          )}
        </TouchableOpacity>
      ))}
    </View>
  );
}

function Message({
  icone,
  titre,
  texte,
  bouton,
  onPress,
}: {
  icone: keyof typeof Ionicons.glyphMap;
  titre: string;
  texte: string;
  bouton?: string;
  onPress?: () => void;
}) {
  return (
    <View style={[styles.carte, styles.message]}>
      <Ionicons name={icone} size={34} color="#b3402f" />
      <Text style={styles.messageTitre}>{titre}</Text>
      <Text style={styles.messageTexte}>{texte}</Text>
      {!!bouton && (
        <TouchableOpacity style={styles.bouton} accessibilityRole="button" onPress={onPress}>
          <Text style={styles.boutonTexte}>{bouton}</Text>
        </TouchableOpacity>
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: '#faf6f1' },
  content: { paddingHorizontal: 20, paddingBottom: 40, gap: 16 },
  entete: { gap: 6 },
  titre: { fontSize: 28, lineHeight: 34, fontWeight: '800', letterSpacing: -0.4, color: '#1a1a1a' },
  intro: { fontSize: 16, lineHeight: 23, color: '#6a605b' },
  attente: { alignItems: 'center', gap: 14, paddingVertical: 48 },
  note: { fontSize: 14, lineHeight: 20, color: '#6a605b' },
  carte: {
    paddingHorizontal: 16,
    borderRadius: 16,
    borderWidth: 1,
    borderColor: '#e6e1db',
    backgroundColor: '#fff',
  },
  lieu: { flexDirection: 'row', alignItems: 'flex-start', gap: 12, paddingVertical: 14 },
  lieuTextes: { flex: 1, minWidth: 0 },
  distance: { fontSize: 14, lineHeight: 19, fontWeight: '700', color: '#b3402f' },
  nom: { marginTop: 2, fontSize: 18, lineHeight: 24, fontWeight: '800', color: '#1a1a1a' },
  ville: { fontSize: 14, lineHeight: 20, color: '#6a605b' },
  plan: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    minHeight: 44,
    paddingHorizontal: 12,
    borderRadius: 12,
    backgroundColor: '#fbeeeb',
  },
  planTexte: { fontSize: 14, fontWeight: '700', color: '#b3402f' },
  histoire: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    minHeight: 56,
    paddingVertical: 12,
    borderTopWidth: 1,
    borderTopColor: '#efeae4',
  },
  histoireTextes: { flex: 1, minWidth: 0 },
  histoireTitre: { fontSize: 16, lineHeight: 22, fontWeight: '600', color: '#1a1a1a' },
  histoireLue: { fontWeight: '400', color: '#6a605b' },
  lue: { fontSize: 13, lineHeight: 18, color: '#6a605b' },
  message: { alignItems: 'center', paddingVertical: 26, gap: 8 },
  messageTitre: { fontSize: 19, lineHeight: 25, fontWeight: '800', color: '#1a1a1a', textAlign: 'center' },
  messageTexte: { fontSize: 16, lineHeight: 23, color: '#4d4844', textAlign: 'center' },
  bouton: {
    alignSelf: 'stretch',
    minHeight: 52,
    marginTop: 12,
    borderRadius: 12,
    backgroundColor: '#b3402f',
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: 16,
  },
  boutonTexte: { fontSize: 17, fontWeight: '700', color: '#fff' },
});
