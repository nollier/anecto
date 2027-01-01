import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  AccessibilityInfo,
  ActivityIndicator,
  AppState,
  FlatList,
  Linking,
  RefreshControl,
  ScrollView,
  StyleSheet,
  Text,
  TouchableOpacity,
  View,
  useWindowDimensions,
} from 'react-native';
import { useFocusEffect, useIsFocused, useNavigation, useRoute, type RouteProp } from '@react-navigation/native';
import { Ionicons } from '@expo/vector-icons';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { supabase } from '../lib/supabase';
import {
  DUREES_BALADE,
  MINUTES_MAX,
  PRECISION_MAX_M,
  autour,
  distanceM,
  endroits,
  endroitsDeVille,
  libelleDistance,
  marquerLue,
  minutesAPied,
  proposerBalade,
  villes,
  type Balade,
  type BaladeEnCours,
  type Endroit,
  type LieuAnecdote,
  type VilleAExplorer,
} from '../lib/autour';
import { garderBalade, relireBalade } from '../lib/baladeEnCours';
import { garderCarnet, relireCarnet } from '../lib/carnet';
import { CARNET_VIDE, ajouterBalade, ajouterMacaron, aPortee, paliers, testeurMacaron, typeLieu, type Carnet } from '../lib/macarons';
import { accesPosition, demanderPosition, dernierePosition, releverPosition, suivrePosition, type Releve } from '../lib/position';
import { alerteReseau, notifierErreurSession } from '../lib/avisMagasin';
import { noter } from '../lib/mesure';
import { t } from '../lib/textes';
import type { Anecdote } from '../types';
import { PropositionBalade, SuiviBalade } from '../components/BaladeAutour';
import CarteAutour from '../components/CarteAutour';
import CarteEndroit from '../components/CarteEndroit';
import EnteteAutour, { LigneLieu, type Affichage } from '../components/EnteteAutour';
import { FeteMacaron, GainMacaron, type EtatMacaron, type Fete } from '../components/Macaron';
import { EPINGLES } from '../components/dessinsLieux';
import type { ParamsCarnet } from './CarnetScreen';

/**
 * Où en est la position. « expliquer » précède la fenêtre du système : elle ne
 * s'affiche qu'une fois sur iOS, et un refus réflexe serait définitif.
 */
type Etat = 'attente' | 'expliquer' | 'reglages' | 'coupee' | 'introuvable' | 'pret';
type Mode = 'pres' | 'villes';

/** Revenir sur l'onglet ne relance ni le GPS ni le téléchargement à chaque fois. */
const FRAICHEUR_POSITION_MS = 60_000;
const FRAICHEUR_LIEUX_MS = 30 * 60_000;

/**
 * Les anecdotes des lieux à quelques minutes à pied, une balade pour les
 * relier, et les autres villes à explorer. La position est relevée une fois, à
 * l'ouverture, et reste sur le téléphone : la base envoie tous les lieux, et
 * c'est ici qu'on mesure.
 */
export default function AutourScreen() {
  const navigation = useNavigation<any>();
  const route = useRoute<RouteProp<{ Lieux: { choisi?: string } | undefined }, 'Lieux'>>();
  const insets = useSafeAreaInsets();
  const { height: hauteurFenetre } = useWindowDimensions();
  const liste = useRef<FlatList<Endroit>>(null);
  const visible = useIsFocused();
  const [affichage, setAffichage] = useState<Affichage>('carte');
  const [choisi, setChoisi] = useState<string | null>(null);
  const [hauteurFiche, setHauteurFiche] = useState(0);
  const [hauteurEntete, setHauteurEntete] = useState(0);
  /** Sans carte lisible, un lieu s'ouvre dans la liste. */
  const [sansCarte, setSansCarte] = useState(false);
  const [choixBalade, setChoixBalade] = useState(false);
  const [carnet, setCarnet] = useState<Carnet>(CARNET_VIDE);
  const [carnetLu, setCarnetLu] = useState(false);
  const [fete, setFete] = useState<Fete | null>(null);
  /** En direct, pour savoir quand on arrive ; `releve` sert aux listes, qui ne doivent pas bouger. */
  const [direct, setDirect] = useState<Releve | null>(null);
  const [mode, setMode] = useState<Mode>('pres');
  const [ville, setVille] = useState<string | null>(null);
  const [etat, setEtat] = useState<Etat>('attente');
  const [releve, setReleve] = useState<Releve | null>(null);
  const [lieux, setLieux] = useState<LieuAnecdote[] | null>(null);
  const [horsLigne, setHorsLigne] = useState(false);
  const [balade, setBalade] = useState<BaladeEnCours | null>(null);
  const [rafraichit, setRafraichit] = useState(false);
  const [ouverture, setOuverture] = useState<string | null>(null);
  const releveLe = useRef(0);
  const lieuxLe = useRef(0);
  const positionEnCours = useRef(false);
  const lieuxEnCours = useRef(false);
  const mesure = useRef(false);

  const chargerLieux = useCallback(async (force = false) => {
    if (lieuxEnCours.current) return;
    if (!force && Date.now() - lieuxLe.current < FRAICHEUR_LIEUX_MS) return;
    lieuxEnCours.current = true;
    try {
      const { data, error } = await supabase.rpc('lieux_autour');
      if (error) {
        console.error(error);
        notifierErreurSession();
        setHorsLigne(true);
        return;
      }
      setLieux((data ?? []) as LieuAnecdote[]);
      setHorsLigne(false);
      lieuxLe.current = Date.now();
    } finally {
      lieuxEnCours.current = false;
    }
  }, []);

  const situer = useCallback(async (force = false) => {
    if (positionEnCours.current) return;
    if (!force && Date.now() - releveLe.current < FRAICHEUR_POSITION_MS) return;
    positionEnCours.current = true;
    try {
      const acces = await accesPosition();
      if (acces !== 'accorde') {
        releveLe.current = 0;
        setReleve(null);
        setEtat(acces === 'reglages' ? 'reglages' : 'expliquer');
        return;
      }
      // Une liste déjà affichée reste en place pendant la nouvelle mesure.
      setEtat((e) => (e === 'pret' ? e : 'attente'));
      // La mesure part tout de suite ; la carte s'ouvre sans l'attendre.
      const mesure = releverPosition();
      const provisoire = releveLe.current === 0 ? await dernierePosition() : null;
      if (provisoire) {
        setReleve((r) => r ?? provisoire);
        setEtat('pret');
      }
      const position = await mesure;
      if ('probleme' in position) {
        // Introuvable, mais une position récente est affichée : on la garde.
        if (provisoire && position.probleme === 'introuvable') return;
        setEtat(position.probleme);
        return;
      }
      setReleve(position.releve);
      releveLe.current = Date.now();
      setEtat('pret');
    } catch (erreur) {
      console.error(erreur);
      setEtat('introuvable');
    } finally {
      positionEnCours.current = false;
    }
  }, []);

  useFocusEffect(
    useCallback(() => {
      const actualiser = () => {
        void chargerLieux();
        void situer();
      };
      actualiser();
      // De retour des réglages du téléphone, ou après avoir marché.
      const abonnement = AppState.addEventListener('change', (e) => {
        if (e === 'active') actualiser();
      });
      return () => abonnement.remove();
    }, [chargerLieux, situer]),
  );

  // Un lecteur d'écran ne parcourt pas une carte : la liste d'abord.
  useEffect(() => {
    void AccessibilityInfo.isScreenReaderEnabled().then((actif) => {
      if (!actif) return;
      setSansCarte(true);
      setAffichage('liste');
    });
  }, []);

  useEffect(() => {
    void relireCarnet().then((garde) => {
      if (!garde) return;
      setCarnet(garde);
      setCarnetLu(true);
    });
  }, []);

  // Le carnet renvoie vers un lieu.
  const demande = route.params?.choisi;
  useEffect(() => {
    if (!demande) return;
    setChoisi(demande);
    if (!sansCarte) setAffichage('carte');
    navigation.setParams({ choisi: undefined });
  }, [demande, navigation, sansCarte]);

  const accorde = etat === 'pret';
  useEffect(() => {
    if (!visible || !accorde) return;
    return suivrePosition(setDirect);
  }, [visible, accorde]);

  // Une balade commencée avant que le téléphone ne ferme l'app.
  useEffect(() => {
    void relireBalade().then((gardee) => gardee && setBalade((b) => b ?? gardee));
  }, []);

  const precise = releve?.precision == null || releve.precision <= PRECISION_MAX_M;
  const vue = useMemo(() => (releve && lieux ? autour(lieux, releve) : null), [lieux, releve]);
  const gagne = useMemo(() => testeurMacaron(carnet), [carnet]);
  const compteurs = useMemo(() => villes(lieux ?? [], gagne), [lieux, gagne]);
  // Sur la carte, tous les lieux : on peut s'éloigner et voir plus loin.
  const partout = useMemo(() => (releve && lieux ? endroits(lieux, releve) : []), [lieux, releve]);
  const deVille = useMemo(() => (lieux && ville ? endroitsDeVille(lieux, ville) : []), [lieux, ville]);
  const balades = useMemo(() => {
    if (!releve || !lieux || !precise) return [];
    const [courte, longue] = DUREES_BALADE.map((duree) => proposerBalade(lieux, releve, duree, gagne));
    // Une heure n'a d'intérêt que si elle montre plus de lieux.
    return [courte, longue].filter(
      (b): b is Balade => !!b && (b === courte || !courte || b.etapes.length > courte.etapes.length),
    );
  }, [lieux, releve, precise, gagne]);
  const etapes = useMemo(() => {
    if (!balade || !lieux) return null;
    const parCle = new Map(endroits(lieux, { lat: 0, lng: 0 }).map((e) => [e.cle, e]));
    const trouvees = balade.etapes.flatMap((cle) => parCle.get(cle) ?? []);
    return trouvees.length === balade.etapes.length ? trouvees : null;
  }, [balade, lieux]);

  useEffect(() => {
    if (!vue || mesure.current) return;
    mesure.current = true;
    // Combien, jamais où.
    noter('autour_affiche', { a_pied: vue.aPied, endroits: vue.endroits.length });
  }, [vue]);

  const enHaut = () => liste.current?.scrollToOffset({ offset: 0, animated: false });

  async function autoriser() {
    const acces = await demanderPosition();
    if (acces === 'accorde') {
      void situer(true);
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
    setLieux((l) => l && marquerLue(l, id));
    noter('autour_lue', { anecdote_id: id });
    navigation.navigate('AnecdoteAutour', { anecdote });
  }

  function choisirMode(m: Mode) {
    setMode(m);
    setVille(null);
    setChoisi(null);
    enHaut();
  }

  function choisirVille(v: string | null) {
    if (v) noter('autour_ville');
    setVille(v);
    setChoisi(null);
    enHaut();
  }

  function suivre(b: BaladeEnCours | null) {
    setBalade(b);
    setChoisi(null);
    setChoixBalade(false);
    // Une balade finie ne revient pas à la prochaine ouverture.
    void garderBalade(b && b.index < b.etapes.length ? b : null);
    enHaut();
  }

  function partir(b: Balade) {
    noter('autour_balade', { duree: b.duree, etapes: b.etapes.length });
    suivre({ duree: b.duree, minutes: b.minutes, etapes: b.etapes.map((e) => e.cle), index: 0, debut: Date.now() });
  }

  function allerA(index: number) {
    if (!balade) return;
    if (index === balade.etapes.length) noter('autour_balade_finie', { duree: balade.duree, etapes: index });
    suivre({ ...balade, index });
    void situer(true);
  }

  async function rafraichir() {
    setRafraichit(true);
    await Promise.all([chargerLieux(true), mode === 'pres' ? situer(true) : null]);
    setRafraichit(false);
  }

  const enBalade = !!balade && !!etapes;
  const etape = enBalade ? etapes[balade.index] : undefined;
  const pres = !enBalade && mode === 'pres';
  const chargement = !lieux && !horsLigne;
  const cartes = !lieux || enBalade ? [] : pres ? (etat === 'pret' && vue ? vue.endroits : []) : deVille;
  const villeProche = vue?.aPied ? vue.endroits[0]?.ville : null;
  const compteur = compteurs.find((v) => v.ville === (enBalade ? etape?.ville : pres ? villeProche : ville));
  const ici = direct ?? releve;
  // Là où il est vraiment : la dernière position connue ne donne pas de macaron.
  const surPlace = direct ?? (releve?.provisoire ? null : releve);

  function intro() {
    if (mode === 'villes') return t('autour.introVille');
    return etat === 'pret' && vue && !vue.aPied && vue.endroits.length > 0 ? t('autour.introLoin') : t('autour.intro');
  }

  function ouvrirCarnet(v: string) {
    const params: ParamsCarnet = {
      ville: v,
      lieux: endroitsDeVille(lieux ?? [], v).map((e) => ({ cle: e.cle, nom: e.nom, gagne: gagne(e) })),
      balades: carnet.balades.filter((b) => b.ville === v),
    };
    navigation.navigate('Carnet', params);
  }

  function garder(nouveau: Carnet) {
    setCarnet(nouveau);
    // Un carnet qu'on n'a pas pu relire ne doit pas être écrasé.
    if (carnetLu) void garderCarnet(nouveau);
  }

  function etatMacaron(e: Endroit): EtatMacaron {
    if (gagne(e)) return 'gagne';
    if (!surPlace) return ici ? 'loin' : 'sansPosition';
    return aPortee(distanceM(surPlace, e), surPlace.precision) ? 'portee' : 'loin';
  }

  function valider(e: Endroit) {
    if (etatMacaron(e) !== 'portee') return;
    const nouveau = ajouterMacaron(carnet, e, Date.now());
    garder(nouveau);
    const acquis = testeurMacaron(nouveau);
    const deLaVille = endroitsDeVille(lieux ?? [], e.ville);
    const compte = deLaVille.filter(acquis).length;
    const palier =
      compte === deLaVille.length
        ? t('macaron.complet', { ville: e.ville })
        : paliers(deLaVille.length).includes(compte)
          ? t('macaron.badge', { nombre: compte })
          : null;
    const derniere = enBalade && balade.index === etapes.length - 1;
    const suite = t(!enBalade ? 'macaron.continuer' : derniere ? 'balade.terminer' : 'balade.suivante');
    setFete({ type: 'lieu', endroit: e, palier, suite });
  }

  /** L'étape suivante. Vrai si la balade s'achève sur son macaron. */
  function avancer(): boolean {
    if (!enBalade) return false;
    allerA(balade.index + 1);
    if (balade.index < etapes.length - 1 || !etapes.every(gagne)) return false;
    garder(ajouterBalade(carnet, etapes, Date.now()));
    setFete({
      type: 'balade',
      depart: etapes[0].nom,
      arrivee: etapes[etapes.length - 1].nom,
      suite: t('balade.revenir'),
    });
    return true;
  }

  function fermerFete() {
    if (fete?.type === 'balade') suivre(null);
    else if (avancer()) return;
    setFete(null);
  }

  function carnetDepuisFete() {
    const v = fete?.type === 'lieu' ? fete.endroit.ville : etapes?.[0].ville;
    if (fete?.type === 'balade') suivre(null);
    else if (avancer()) return;
    setFete(null);
    if (v) ouvrirCarnet(v);
  }

  const gain = (e: Endroit) => (
    <GainMacaron etat={etatMacaron(e)} onValider={() => valider(e)} onCarnet={() => ouvrirCarnet(e.ville)} />
  );
  const celebration = fete && <FeteMacaron fete={fete} onSuite={fermerFete} onCarnet={carnetDepuisFete} />;

  const surLaCarte = pres || enBalade ? partout : deVille;
  const cartePossible = enBalade ? !!etape : cartes.length > 0;
  const enCarte = affichage === 'carte' && cartePossible;

  const titre = (
    <View style={styles.titreLigne}>
      <Text style={styles.titre} accessibilityRole="header">
        {t('autour.titre')}
      </Text>
      {cartePossible && (
        <TouchableOpacity
          style={styles.bascule}
          accessibilityRole="button"
          onPress={() => setAffichage(enCarte ? 'liste' : 'carte')}
        >
          <Ionicons name={enCarte ? 'list' : 'map-outline'} size={18} color="#b3402f" />
          <Text style={styles.basculeTexte}>{t(enCarte ? 'carte.versListe' : 'carte.versCarte')}</Text>
        </TouchableOpacity>
      )}
    </View>
  );
  const modes = !enBalade && (
    <View style={styles.modes} accessibilityRole="tablist">
      {(['pres', 'villes'] as const).map((m) => (
        <TouchableOpacity
          key={m}
          style={[styles.mode, m === mode && styles.modeActif]}
          accessibilityRole="tab"
          accessibilityState={{ selected: m === mode }}
          onPress={() => choisirMode(m)}
        >
          <Text style={[styles.modeTexte, m === mode && styles.modeTexteActif]}>
            {t(m === 'pres' ? 'autour.modePres' : 'autour.modeVilles')}
          </Text>
        </TouchableOpacity>
      ))}
    </View>
  );

  const entete = (
    <View style={styles.entete}>
      <View style={styles.titres}>
        {titre}
        {!enBalade && <Text style={styles.intro}>{intro()}</Text>}
      </View>
      {modes}

      {enBalade && (
        <SuiviBalade
          balade={balade}
          etapes={etapes}
          distance={etape && ici ? libelleDistance(distanceM(ici, etape), precise) : undefined}
          gain={etape && gain(etape)}
          ouverture={ouverture}
          onOuvrir={ouvrir}
          onAller={(index) => (index === balade.index + 1 ? avancer() : allerA(index))}
          onArreter={() => suivre(null)}
        />
      )}

      {pres && etat === 'expliquer' && (
        <Message
          icone="walk-outline"
          titre={t('autour.expliquerTitre')}
          texte={t('autour.expliquerTexte')}
          bouton={t('autour.continuer')}
          onPress={autoriser}
        />
      )}
      {pres && etat === 'reglages' && (
        <Message
          icone="location-outline"
          titre={t('autour.reglagesTitre')}
          texte={t('autour.reglagesTexte')}
          bouton={t('autour.ouvrirReglages')}
          onPress={() => void Linking.openSettings()}
        />
      )}
      {pres && (etat === 'coupee' || etat === 'introuvable') && (
        <Message
          icone="location-outline"
          titre={t(`autour.${etat}Titre`)}
          texte={t(`autour.${etat}Texte`)}
          bouton={t('autour.reessayer')}
          onPress={() => {
            setEtat('attente');
            void situer(true);
          }}
        />
      )}

      {(pres ? etat === 'attente' || (etat === 'pret' && chargement) : !enBalade && chargement) && (
        <View style={styles.attente}>
          <ActivityIndicator size="large" />
          {pres && <Text style={styles.intro}>{t('autour.attente')}</Text>}
        </View>
      )}
      {!lieux && horsLigne && (!pres || etat === 'pret') && (
        <Message
          icone="cloud-offline-outline"
          titre={t('autour.reseauTitre')}
          texte={t('autour.reseauTexte')}
          bouton={t('autour.reessayer')}
          onPress={() => {
            setHorsLigne(false);
            void chargerLieux(true);
          }}
        />
      )}

      {pres && etat === 'pret' && vue && (
        <>
          {!precise && <Text style={styles.note}>{t('autour.approximative')}</Text>}
          {vue.endroits.length === 0 && (
            <Message icone="map-outline" titre={t('autour.videTitre')} texte={t('autour.videTexte')} />
          )}
        </>
      )}

      {mode === 'villes' && !enBalade && !ville && compteurs.length > 0 && (
        <Villes compteurs={compteurs} onChoisir={choisirVille} />
      )}
    </View>
  );

  const barre = (
    <EnteteAutour
      ville={compteur?.ville ?? null}
      compte={compteur?.decouverts ?? 0}
      total={compteur?.total ?? 0}
      onVille={enBalade ? undefined : () => choisirMode('villes')}
      onCarnet={() => compteur && ouvrirCarnet(compteur.ville)}
      affichage={affichage}
      onAffichage={setAffichage}
      balade={
        enBalade
          ? { active: true, onPress: () => suivre(null) }
          : pres && balades.length > 0
            ? {
                active: false,
                onPress: () => {
                  setChoisi(null);
                  setChoixBalade((c) => !c);
                },
              }
            : undefined
      }
    />
  );

  if (enCarte) {
    const fiche = enBalade ? etape : surLaCarte.find((e) => e.cle === choisi);
    const distance = fiche && ici ? libelleDistance(distanceM(ici, fiche), precise) : undefined;
    const rang = enBalade ? t('balade.etape', { rang: balade.index + 1, total: etapes.length }) : undefined;
    return (
      <View style={styles.container}>
        <CarteAutour
          // Une autre ville ou une balade : la carte repart sur son cadre.
          key={enBalade ? `balade-${balade.debut}` : (ville ?? 'pres')}
          endroits={surLaCarte}
          gagne={gagne}
          vises={fiche && !enBalade ? [fiche] : enBalade ? etapes : pres && releve ? [releve, ...cartes] : surLaCarte}
          ici={surPlace}
          visible={visible}
          choisi={choisi}
          onChoisir={(cle) => {
            setChoixBalade(false);
            if (!enBalade) setChoisi(cle);
          }}
          onEchec={() => {
            setSansCarte(true);
            setAffichage('liste');
            alerteReseau(t('carte.erreur'));
          }}
          balade={enBalade ? { etapes, index: balade.index } : undefined}
          hautLibre={hauteurEntete}
          basLibre={fiche ? hauteurFiche : 0}
        />
        <View
          style={[styles.haut, { paddingTop: insets.top + 8 }]}
          pointerEvents="box-none"
          onLayout={(e) => setHauteurEntete(Math.round(e.nativeEvent.layout.height))}
        >
          {barre}
        </View>
        <View
          style={[styles.bas, { maxHeight: hauteurFenetre - insets.top - hauteurEntete - 110 }]}
          pointerEvents="box-none"
          onLayout={(e) => setHauteurFiche(Math.round(e.nativeEvent.layout.height))}
        >
          {fiche && !enBalade && (
            <TouchableOpacity
              style={styles.fermer}
              accessibilityRole="button"
              accessibilityLabel={t('carte.fermer')}
              onPress={() => setChoisi(null)}
            >
              <Ionicons name="close" size={22} color="#1a1a1a" />
            </TouchableOpacity>
          )}
          {fiche && (
            <ScrollView style={styles.fiche} bounces={false}>
              <CarteEndroit
                key={fiche.cle}
                endroit={fiche}
                surtitre={[rang, distance].filter(Boolean).join(' · ')}
                trajet={enBalade}
                basse
                gain={gain(fiche)}
                ouverture={ouverture}
                onOuvrir={ouvrir}
              />
            </ScrollView>
          )}
          {enBalade && etape && (
            <TouchableOpacity style={styles.suivante} accessibilityRole="button" onPress={avancer}>
              <Text style={styles.suivanteTexte}>
                {t(balade.index === etapes.length - 1 ? 'balade.terminer' : 'balade.suivante')}
              </Text>
            </TouchableOpacity>
          )}
          {!fiche && pres && !precise && <Text style={[styles.note, styles.noteCarte]}>{t('autour.approximative')}</Text>}
          {!fiche && pres && choixBalade && <PropositionBalade balades={balades} onPartir={partir} />}
        </View>
        {celebration}
      </View>
    );
  }

  if (cartePossible && !enBalade) {
    const enListe =
      pres && vue?.aPied
        ? partout.filter((e) => e.ville === villeProche || minutesAPied(e.metres) <= MINUTES_MAX)
        : cartes;
    return (
      <View style={styles.container}>
        <View style={[styles.hautListe, { paddingTop: insets.top + 8 }]}>{barre}</View>
        <FlatList
          ref={liste}
          style={styles.container}
          contentContainerStyle={styles.contenuListe}
          data={enListe}
          keyExtractor={(e) => e.cle}
          extraData={[choisi, ouverture, ici, surPlace, gagne]}
          ListHeaderComponent={
            <View style={styles.avantListe}>
              {pres && !precise && <Text style={styles.note}>{t('autour.approximative')}</Text>}
              {pres && choixBalade && <PropositionBalade balades={balades} onPartir={partir} />}
            </View>
          }
          renderItem={({ item, index }) => {
            const etatLieu = etatMacaron(item);
            const dessin = etatLieu === 'gagne' || etatLieu === 'portee' ? etatLieu : 'decouvrir';
            const distance = ici ? libelleDistance(distanceM(ici, item), precise) : undefined;
            return (
              <View style={[styles.rangee, index === 0 && styles.premiere, index === enListe.length - 1 && styles.derniere]}>
                <LigneLieu
                  image={EPINGLES[`${typeLieu(item.nom)}-${dessin}`]}
                  nom={item.nom}
                  etat={t(dessin === 'decouvrir' ? 'macaron.aDecouvrir' : `macaron.${dessin}`)}
                  distance={distance}
                  premiere={index === 0}
                  onPress={() => {
                    if (sansCarte) return setChoisi(choisi === item.cle ? null : item.cle);
                    setChoixBalade(false);
                    setChoisi(item.cle);
                    setAffichage('carte');
                  }}
                />
                {sansCarte && choisi === item.cle && (
                  <View style={styles.depliee}>
                    <CarteEndroit
                      endroit={item}
                      surtitre={distance}
                      gain={gain(item)}
                      ouverture={ouverture}
                      onOuvrir={ouvrir}
                    />
                  </View>
                )}
              </View>
            );
          }}
          refreshControl={<RefreshControl refreshing={rafraichit} onRefresh={() => void rafraichir()} />}
        />
        {celebration}
      </View>
    );
  }

  return (
    <View style={styles.container}>
      <ScrollView
        contentContainerStyle={[styles.content, { paddingTop: insets.top + 20 }]}
        refreshControl={<RefreshControl refreshing={rafraichit} onRefresh={() => void rafraichir()} />}
      >
        {entete}
      </ScrollView>
      {celebration}
    </View>
  );
}

/** Les villes à explorer, chacune avec ses macarons gagnés. */
function Villes({ compteurs, onChoisir }: { compteurs: VilleAExplorer[]; onChoisir: (ville: string) => void }) {
  return (
    <View style={styles.carte}>
      {compteurs.map((v, i) => (
        <TouchableOpacity
          key={v.ville}
          style={[styles.villeLigne, i > 0 && styles.trait]}
          accessibilityRole="button"
          accessibilityLabel={t('autour.compteur', { ...v })}
          onPress={() => onChoisir(v.ville)}
        >
          <Text style={styles.villeNom}>{v.ville}</Text>
          <Text style={styles.villeCompte}>{t('autour.compteurCourt', { ...v })}</Text>
          <Ionicons name="chevron-forward" size={18} color="#b3402f" />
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
  entete: { gap: 16 },
  titres: { gap: 6 },
  titre: { fontSize: 28, lineHeight: 34, fontWeight: '800', letterSpacing: -0.4, color: '#1a1a1a' },
  titreLigne: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 12 },
  bascule: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    minHeight: 44,
    paddingHorizontal: 14,
    borderRadius: 12,
    backgroundColor: '#fbeeeb',
  },
  basculeTexte: { fontSize: 15, fontWeight: '700', color: '#b3402f' },
  haut: { position: 'absolute', top: 0, left: 0, right: 0, paddingHorizontal: 14 },
  bas: { position: 'absolute', left: 10, right: 10, bottom: 10, gap: 8 },
  hautListe: { paddingHorizontal: 14, paddingBottom: 10 },
  avantListe: { gap: 10, paddingBottom: 4 },
  contenuListe: { paddingHorizontal: 14, paddingBottom: 30 },
  rangee: { paddingHorizontal: 16, borderLeftWidth: 1, borderRightWidth: 1, borderColor: '#e6e1db', backgroundColor: '#fff' },
  premiere: { borderTopWidth: 1, borderTopLeftRadius: 16, borderTopRightRadius: 16 },
  derniere: { borderBottomWidth: 1, borderBottomLeftRadius: 16, borderBottomRightRadius: 16 },
  depliee: { paddingBottom: 14 },
  suivante: {
    minHeight: 48,
    borderRadius: 14,
    borderWidth: 1,
    borderColor: '#e6e1db',
    backgroundColor: '#fff',
    alignItems: 'center',
    justifyContent: 'center',
  },
  suivanteTexte: { fontSize: 16, fontWeight: '700', color: '#b3402f' },
  fiche: { flexGrow: 0, flexShrink: 1, borderRadius: 16 },
  fermer: {
    alignSelf: 'flex-end',
    width: 44,
    height: 44,
    borderRadius: 22,
    borderWidth: 1,
    borderColor: '#e6e1db',
    backgroundColor: '#fff',
    alignItems: 'center',
    justifyContent: 'center',
  },
  noteCarte: { padding: 10, borderRadius: 12, overflow: 'hidden', backgroundColor: '#fff' },
  intro: { fontSize: 16, lineHeight: 23, color: '#6a605b' },
  modes: { flexDirection: 'row', gap: 3, padding: 3, borderRadius: 13, backgroundColor: '#efeae4' },
  mode: { flex: 1, minHeight: 44, borderRadius: 10, alignItems: 'center', justifyContent: 'center' },
  modeActif: { backgroundColor: '#fff' },
  modeTexte: { fontSize: 16, fontWeight: '600', color: '#6a605b' },
  modeTexteActif: { fontWeight: '700', color: '#1a1a1a' },
  attente: { alignItems: 'center', gap: 14, paddingVertical: 48 },
  note: { fontSize: 14, lineHeight: 20, color: '#6a605b' },
  carte: {
    paddingHorizontal: 16,
    borderRadius: 16,
    borderWidth: 1,
    borderColor: '#e6e1db',
    backgroundColor: '#fff',
  },
  villeLigne: { flexDirection: 'row', alignItems: 'center', gap: 10, minHeight: 54, paddingVertical: 10 },
  trait: { borderTopWidth: 1, borderTopColor: '#efeae4' },
  villeNom: { flex: 1, minWidth: 0, fontSize: 17, lineHeight: 23, fontWeight: '600', color: '#1a1a1a' },
  villeCompte: { fontSize: 14, color: '#6a605b' },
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
