import React, { useCallback, useEffect, useRef, useState } from 'react';
import {
  View,
  Text,
  StyleSheet,
  ActivityIndicator,
  ScrollView,
  TouchableOpacity,
  RefreshControl,
  NativeSyntheticEvent,
  NativeScrollEvent,
  LayoutChangeEvent,
} from 'react-native';
import { useFocusEffect, useNavigation } from '@react-navigation/native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { supabase } from '../lib/supabase';
import AvisAnecdote from '../components/AvisAnecdote';
import PartageAnecdote from '../components/PartageAnecdote';
import { Anecdote, Statistiques, Voisinage } from '../types';
import { chargerVoisinage, libelleVoisine, proposerVoisines, repondreVoisines } from '../lib/voisinage';
import DemandeNotifications from '../components/DemandeNotifications';
import { doitProposerNotifications } from '../lib/demandeNotifications';
import { attendreQuestionConnuPar } from '../lib/connuPar';
import { QuestionQuiz, ResultatQuiz, PartageResultatQuiz } from '../components/Quiz';
import { EtatQuiz, chargerEtatQuiz, passerQuiz, repondreQuiz } from '../lib/quiz';
import { noter } from '../lib/mesure';
import { t } from '../lib/textes';
import { PADDING_LECTURE } from '../lib/tailleLecture';
import ReglageTaille from '../components/ReglageTaille';
import { alerteReseau, notifierErreurSession, planifierAvisMagasin, signalerSerie } from '../lib/avisMagasin';
import { PhotoEnTete, usePhoto } from '../components/ImageAnecdote';
import { CorpsAnecdote, SourceAnecdote, TitreAnecdote } from '../components/TexteAnecdote';
import { FinDeLecture, JokerEnJeu, LigneSerie } from '../components/Serie';
import { usePlaceClavier } from '../components/usePlaceClavier';
import { chargerAnecdoteVille2 } from '../lib/ville2';
import { ongletsDuJour } from '../lib/ongletsVilles';
import OngletsVilles, { SuiteVille2 } from '../components/OngletsVilles';
import { joursLus, lundi } from '../lib/serie';
import { libelleAnniversaire } from '../lib/anniversaire';
import { nouveautesOuvertes } from '../lib/ouverture';
import ChoixDemain from '../components/ChoixDemain';
import { chargerChoixDemain, type ChoixDemain as Choix, type VilleDuChoix } from '../lib/choixDemain';
import BilanAnnee from '../components/BilanAnnee';
import { bilanDejaVu, chargerBilan, type BilanMontrable } from '../lib/monBilan';

/** Les trois voisines les plus proches, en toutes lettres : « Ciboure, Urrugne et Guéthary ». */
function nommerVoisines(v: Voisinage): string {
  const noms = v.voisines.slice(0, 3).map((x) => x.ville);
  if (noms.length === 0) return 'les villes à moins de 30 km';
  if (noms.length === 1) return noms[0];
  return `${noms.slice(0, -1).join(', ')} et ${noms[noms.length - 1]}`;
}

/**
 * L'accord pour les villes voisines, demandé une fois pour toutes quand le
 * lecteur arrive au bout de sa ville. Sa ville reste prioritaire : une
 * voisine n'est servie que les jours où il n'y a rien de neuf chez lui.
 */
function CarteVoisines({
  voisinage,
  onRepondre,
}: {
  voisinage: Voisinage;
  onRepondre: (accepte: boolean) => void;
}) {
  const reste = voisinage.restantes;
  return (
    <View style={styles.voisinesCarte}>
      <Text style={styles.voisinesTitre}>
        {reste === 0
          ? `Tu as tout lu sur ${voisinage.ville}`
          : `Bientôt au bout de ${voisinage.ville}`}
      </Text>
      <Text style={styles.voisinesTexte}>
        {reste > 0
          ? `Il te reste ${reste} anecdote${reste > 1 ? 's' : ''} à découvrir. `
          : ''}
        Ensuite, veux-tu des anecdotes de {nommerVoisines(voisinage)}, à moins de 30 km ?
        {' '}{voisinage.ville} restera toujours prioritaire.
      </Text>
      <View style={styles.voisinesBoutons}>
        <TouchableOpacity
          style={styles.voisinesOui}
          accessibilityRole="button"
          onPress={() => onRepondre(true)}
        >
          <Text style={styles.voisinesOuiTexte}>Oui, élargir</Text>
        </TouchableOpacity>
        <TouchableOpacity
          style={styles.voisinesNon}
          accessibilityRole="button"
          onPress={() => onRepondre(false)}
        >
          <Text style={styles.voisinesNonTexte}>Non merci</Text>
        </TouchableOpacity>
      </View>
    </View>
  );
}

/** Temps passé sur une anecdote affichée en entier, sans défilement, pour la tenir pour lue. */
const DUREE_LECTURE_SANS_DEFILEMENT_MS = 20_000;

export default function HomeScreen() {
  const navigation = useNavigation<any>();
  const insets = useSafeAreaInsets();
  const [anecdote, setAnecdote] = useState<Anecdote | null>(null);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [profilConfigure, setProfilConfigure] = useState(true);
  const [stats, setStats] = useState<Statistiques | null>(null);
  // Les jours lus de la semaine. Null : pas chargés, les pastilles attendent.
  const [lus, setLus] = useState<string[] | null>(null);
  const [voisinage, setVoisinage] = useState<Voisinage | null>(null);
  const [villePrincipale, setVillePrincipale] = useState('');
  const [anecdoteVille2, setAnecdoteVille2] = useState<Anecdote | null>(null);
  // L'histoire de la deuxième ville connue comme lue. Son identifiant plutôt
  // qu'un oui ou non : un chargement lancé avant la lecture ne l'annule pas.
  const [ville2Lue, setVille2Lue] = useState<string | null>(null);
  const [onglet, setOnglet] = useState<VilleDuChoix>('principale');
  const dernierDuJour = useRef<string | null>(null);
  const [choix, setChoix] = useState<Choix | null>(null);
  const [choixVille2, setChoixVille2] = useState<Choix | null>(null);
  // L'histoire de la deuxième ville à laquelle ce choix fait suite.
  const choixVille2Pour = useRef<string | null>(null);
  const [bilan, setBilan] = useState<BilanMontrable | null>(null);
  const scrollRef = useRef<ScrollView>(null);
  const [enSaisie, setEnSaisie] = useState(false);
  const placeClavier = usePlaceClavier(enSaisie);
  const [userId, setUserId] = useState<string | null>(null);
  const [demandeNotif, setDemandeNotif] = useState(false);
  // Change quand l'heure ou les canaux ont pu changer : la carte de demain les relit.
  const [versionEnvoi, setVersionEnvoi] = useState(0);
  const [quiz, setQuiz] = useState<EtatQuiz>({ phase: 'aucun' });
  // Bas de la source dans le contenu défilant : l'atteindre, c'est avoir lu
  // l'anecdote en entier.
  const finDuTexte = useRef<number | null>(null);
  const luEnEntier = useRef<string | null>(null);
  // Hauteur visible de l'écran défilant : si la source y tient déjà, il n'y
  // aura pas de défilement pour constater la lecture.
  const hauteurVisible = useRef<number | null>(null);
  const minuterieLecture = useRef<ReturnType<typeof setTimeout> | null>(null);

  // Tout l'écran suit la ville affichée. Le quiz et la demande de notification
  // ne concernent que la ville principale.
  const surVille2 = onglet === 'ville2' && !!anecdoteVille2;
  const affichee = surVille2 ? anecdoteVille2 : anecdote;
  const quizAffiche: EtatQuiz = surVille2 ? { phase: 'aucun' } : quiz;
  // Demandée dès le quiz : elle est prête quand l'histoire s'ouvre.
  const etatPhoto = usePhoto(affichee);

  async function lectureComplete() {
    if (surVille2 || !anecdote || !userId || quiz.phase === 'question' || luEnEntier.current === anecdote.id) return;
    luEnEntier.current = anecdote.id;
    // Jamais par-dessus « Comment as-tu connu Anecto ? ».
    await attendreQuestionConnuPar();
    if (await doitProposerNotifications(userId)) setDemandeNotif(true);
  }

  function annulerMinuterieLecture() {
    if (minuterieLecture.current) clearTimeout(minuterieLecture.current);
    minuterieLecture.current = null;
  }

  /**
   * Anecdote entièrement visible sans défilement (grand écran, texte court) :
   * aucun `onScroll` ne viendra. On considère alors l'anecdote lue après un
   * temps de lecture raisonnable passé sur l'écran, et non dès l'affichage,
   * pour ne pas solliciter quelqu'un qui n'a encore rien lu.
   */
  function verifierSourceVisible() {
    if (minuterieLecture.current || !anecdote || luEnEntier.current === anecdote.id) return;
    if (surVille2 || quiz.phase === 'question') return;
    if (finDuTexte.current === null || hauteurVisible.current === null) return;
    if (finDuTexte.current > hauteurVisible.current) return;
    minuterieLecture.current = setTimeout(() => {
      minuterieLecture.current = null;
      lectureComplete();
    }, DUREE_LECTURE_SANS_DEFILEMENT_MS);
  }

  // Changer d'anecdote, passer au quiz ou quitter l'onglet arrête l'attente.
  useEffect(() => annulerMinuterieLecture, [affichee?.id, quiz.phase]);
  useFocusEffect(useCallback(() => annulerMinuterieLecture, []));

  function surDefilement(e: NativeSyntheticEvent<NativeScrollEvent>) {
    const { contentOffset, layoutMeasurement } = e.nativeEvent;
    if (finDuTexte.current !== null && contentOffset.y + layoutMeasurement.height >= finDuTexte.current) {
      lectureComplete();
    }
  }

  // Recharge à chaque retour sur l'onglet : changer de ville dans les Réglages
  // doit se voir immédiatement.
  useFocusEffect(
    useCallback(() => {
      loadTodayAnecdote();
    }, [])
  );

  async function loadTodayAnecdote() {
    // La session du téléphone, pas `getUser` : la base vérifie le jeton à
    // chaque appel, un aller-retour de plus n'apporterait rien.
    const { data: auth } = await supabase.auth.getSession();
    const lecteur = auth.session?.user.id;
    if (!lecteur) {
      setLoading(false);
      return;
    }
    setUserId(lecteur);

    // Toute la logique vit dans une fonction Postgres : rotation, exclusion de
    // ce que l'utilisateur a déjà lu, incrément du compteur et écriture de
    // l'historique, en une transaction. Rouvrir l'onglet dans la journée
    // renvoie la même anecdote plutôt que d'en consommer une de plus.
    const [{ data: profil }, { data, error }] = await Promise.all([
      // Sans ville, l'écran vide doit dire quoi faire plutôt que « rien à lire ».
      supabase.from('profiles').select('city').eq('id', lecteur).maybeSingle(),
      supabase.rpc('get_daily_anecdote'),
    ]);
    setProfilConfigure(!!profil?.city);
    setVillePrincipale(profil?.city ?? '');
    if (error) {
      console.error(error);
      notifierErreurSession();
    }

    const dujour = (data as Anecdote | null) ?? null;

    // Tout ce qui suit attend que l'anecdote du jour soit servie (elle ne
    // compte plus dans ce qu'il reste à lire, ni parmi les choix de demain),
    // mais pas le reste : on le demande d'un coup, et on l'affiche d'un coup,
    // pour ne rien décaler.
    const suite = Promise.all([
      chargerVoisinage(),
      chargerAnecdoteVille2(),
      dujour ? chargerChoixDemain() : null,
      marquerPuisCompter(dujour),
    ]);

    // Le quiz se décide avant d'afficher quoi que ce soit : sans ça, le texte
    // apparaîtrait une fraction de seconde avant la question qui le précède.
    const etatQuiz = dujour ? await chargerEtatQuiz(dujour, lecteur) : { phase: 'aucun' as const };
    if (etatQuiz.phase === 'question') {
      finDuTexte.current = null;
      noter('quiz_affiche', { anecdote_id: dujour!.id });
    }
    setQuiz(etatQuiz);
    setAnecdote(dujour);
    // Une nouvelle histoire du jour : on repart de sa ville.
    if ((dujour?.id ?? null) !== dernierDuJour.current) setOnglet('principale');
    dernierDuJour.current = dujour?.id ?? null;

    const [autour, ville2, demain, { annee, bilanVu }] = await suite;
    setVoisinage(autour);
    setAnecdoteVille2(ville2?.anecdote ?? null);
    if (ville2?.lue) setVille2Lue(ville2.anecdote.id);
    // Deuxième ville retirée ou épuisée : son onglet n'existe plus.
    if (!ville2) setOnglet('principale');
    // Prêt avant qu'on ouvre l'onglet, et sans retarder l'accueil : c'est
    // l'autre onglet, rien ne bouge à l'écran.
    else void preparerChoixVille2(ville2.anecdote.id);
    setChoix(demain);
    setBilan(bilanVu ? null : annee);

    setLoading(false);
    setRefreshing(false);
  }

  async function marquerPuisCompter(dujour: Anecdote | null) {
    // L'anecdote arrive à l'écran : c'est ici, et nulle part ailleurs, qu'une
    // lecture est constatée. Le cron d'envoi ne marque plus rien — c'était
    // tout le problème de l'ancienne série, qui comptait des jours où
    // personne n'avait ouvert l'app.
    if (dujour) {
      const { error } = await supabase.rpc('marquer_anecdote_lue', { p_anecdote_id: dujour.id });
      // Un marquage qui échoue en silence, c'est la série qui se remet à
      // mentir sans que personne ne le voie — la panne qu'on vient de corriger.
      if (error) console.error(error);
    }

    // Après le marquage, jamais avant : c'est lui qui fait passer la série
    // de 2 à 3 le jour même, sans quoi l'écran afficherait le compte d'hier.
    // Le bilan aussi compte la lecture du jour.
    const [mesures, annee] = await Promise.all([chargerStats(), dujour ? chargerBilan() : null]);
    // Seulement au passage de 5, deux secondes plus tard. Pas à chaque
    // ouverture d'une série déjà haute.
    if (mesures) void signalerSerie(mesures.serie);
    return { annee, bilanVu: annee ? await bilanDejaVu(annee.annee) : true };
  }

  async function chargerStats(): Promise<Statistiques | null> {
    const [{ data }, semaine] = await Promise.all([
      supabase.rpc('mes_statistiques'),
      // La sécurité de la base ne rend que ses propres lignes.
      supabase.from('user_anecdote_history').select('sent_on, read_at').gte('sent_on', lundi()),
    ]);
    if (semaine.data) setLus(joursLus(semaine.data));
    const mesures = (data as Statistiques[] | null)?.[0] ?? null;
    setStats(mesures);
    return mesures;
  }

  /** Ne dépend d'aucun autre appel : une lecture mal enregistrée ne cache pas le choix. */
  async function preparerChoixVille2(idHistoire: string) {
    if (choixVille2Pour.current !== idHistoire) {
      choixVille2Pour.current = idHistoire;
      setChoixVille2(null);
    }
    const demain = await chargerChoixDemain('ville2');
    if (demain && choixVille2Pour.current === idHistoire) setChoixVille2(demain);
  }

  // L'histoire de la deuxième ville est lue quand son onglet s'ouvre, pas
  // avant. Son choix de demain est déjà là, sauf échec : on le redemande.
  const idVille2Ouverte = surVille2 ? anecdoteVille2.id : null;
  useEffect(() => {
    if (!idVille2Ouverte) return;
    if (!choixVille2) void preparerChoixVille2(idVille2Ouverte);
    (async () => {
      const { error } = await supabase.rpc('marquer_anecdote_lue', { p_anecdote_id: idVille2Ouverte });
      if (error) console.error(error);
      else setVille2Lue(idVille2Ouverte);
      await chargerStats();
    })();
  }, [idVille2Ouverte]);

  function montrerVille(ville: VilleDuChoix) {
    if (ville === onglet) return;
    finDuTexte.current = null;
    setOnglet(ville);
    scrollRef.current?.scrollTo({ y: 0, animated: false });
  }

  /**
   * Qui clique veut rattraper, pas parcourir : on ouvre l'historique
   * directement filtré. L'onglet « Tout » reste à un geste de là.
   */
  function ouvrirNonLues() {
    // `demandeLe` force la prise en compte : sans lui, un second appui sur la
    // relance passerait le même paramètre et l'écran resterait sur l'onglet
    // que le lecteur avait choisi entre-temps.
    navigation.navigate('Historique', {
      screen: 'Liste',
      params: { filtre: 'non_lues', demandeLe: Date.now() },
    });
  }

  async function repondre(accepte: boolean) {
    try {
      await repondreVoisines(accepte);
    } catch (err) {
      alerteReseau('Erreur', err instanceof Error ? err.message : "La réponse n'a pas été enregistrée.");
      return;
    }
    // Une voisine a peut-être déjà de quoi lire : on recharge tout de suite.
    setLoading(true);
    await loadTodayAnecdote();
  }

  async function repondreAuQuiz(reponse: boolean) {
    if (!anecdote) return;
    const resultat = await repondreQuiz(anecdote, reponse);
    if (!resultat) {
      alerteReseau(t('quiz.erreur'));
      setQuiz({ phase: 'aucun' });
      return;
    }
    setQuiz({ phase: 'resultat', ...resultat });
    scrollRef.current?.scrollTo({ y: 0, animated: false });
    // Après le résultat affiché, et seulement s'il est juste. Le délai est
    // dans `planifierAvisMagasin`, pas dans le bouton Vrai / Faux.
    if (resultat.juste) planifierAvisMagasin();
  }

  function passerLeQuiz() {
    if (!anecdote) return;
    passerQuiz(anecdote);
    setQuiz({ phase: 'aucun' });
  }

  if (loading) {
    return (
      <View style={styles.center}>
        <ActivityIndicator size="large" />
      </View>
    );
  }

  if (!profilConfigure) {
    return (
      <View style={styles.center}>
        <Text style={styles.emptyTitle}>Bienvenue sur Anecto</Text>
        <Text style={styles.emptyText}>
          Choisis ta ville et l'heure à laquelle tu veux recevoir ton anecdote quotidienne.
        </Text>
        <TouchableOpacity style={styles.cta} onPress={() => navigation.navigate('Réglages')}>
          <Text style={styles.ctaText}>Configurer</Text>
        </TouchableOpacity>
      </View>
    );
  }

  // Sans deuxième ville, pas d'onglets : l'écran reste celui d'avant.
  const onglets = anecdoteVille2 && (
    <OngletsVilles
      affichee={surVille2 ? 'ville2' : 'principale'}
      onChoisir={montrerVille}
      onglets={ongletsDuJour({
        affichee: surVille2 ? 'ville2' : 'principale',
        // Une question restée sans réponse cache encore son histoire.
        principale: anecdote && { lue: quiz.phase !== 'question' },
        villePrincipale,
        ville2: { ville: anecdoteVille2.city, lue: ville2Lue === anecdoteVille2.id },
      })}
    />
  );

  if (!affichee) {
    const vide = (
      <>
        {/* Deux situations très différentes derrière un même écran vide : une
            ville épuisée revient demain, une ville non couverte ne reviendra
            jamais. L'ancien « reviens plus tard » promettait la première à
            tout le monde, y compris à ceux pour qui c'était faux. */}
        {proposerVoisines(voisinage) ? (
          <CarteVoisines voisinage={voisinage!} onRepondre={repondre} />
        ) : (
          <>
            <Text style={styles.emptyTitle}>Rien à lire aujourd'hui</Text>
            <Text style={styles.emptyText}>
              {voisinage?.accepte
                ? `Tu as lu toutes les anecdotes de ${voisinage.ville} et de ses voisines. D'autres sont en préparation : reviens demain.`
                : "Tu as lu toutes les anecdotes disponibles pour ta ville. D'autres arrivent — et tu peux dès maintenant suivre une autre ville."}
            </Text>
            <TouchableOpacity style={styles.cta} onPress={() => navigation.navigate('Réglages')}>
              <Text style={styles.ctaText}>Changer de ville</Text>
            </TouchableOpacity>
          </>
        )}
      </>
    );
    return (
      <ScrollView
        style={styles.container}
        contentContainerStyle={onglets ? styles.contenuVide : styles.center}
        refreshControl={
          <RefreshControl refreshing={refreshing} onRefresh={() => { setRefreshing(true); loadTodayAnecdote(); }} />
        }
      >
        {onglets}
        {onglets ? <View style={styles.videSousOnglets}>{vide}</View> : vide}
      </ScrollView>
    );
  }

  const anniversaire = nouveautesOuvertes() ? libelleAnniversaire(affichee) : null;
  const voisine = surVille2 ? null : libelleVoisine(affichee, voisinage);
  const choixAffiche = surVille2 ? choixVille2 : choix;
  const garderChoix = (id: string) =>
    (surVille2 ? setChoixVille2 : setChoix)((c) => c && { ...c, choisie: id });

  const question = quizAffiche.phase === 'question';
  const { photo } = etatPhoto;
  // Clé distincte de celle du texte, son voisin : deux enfants de même clé se doublent.
  const blocPhoto = photo && <PhotoEnTete key={`photo-${affichee.id}`} {...etatPhoto} photo={photo} />;
  // Le jour d'un Vrai ou faux, la photo attend la réponse, puis la suit.
  const photoEnHaut = quizAffiche.phase === 'aucun' ? blocPhoto : null;
  // Sans photo, un bandeau crème ouvre la page à sa place.
  const bandeau = !photo && !question;

  return (
    // La zone de l'heure et de la batterie reste unie : posée sur une photo,
    // elle serait illisible une fois sur deux.
    <View
      style={[styles.container, { paddingTop: insets.top }, bandeau && !onglets && styles.creme]}
    >
      <ScrollView
        ref={scrollRef}
        style={styles.defilement}
        // La place du clavier n'existe que pendant la saisie : voir
        // usePlaceClavier. Ni `automaticallyAdjustKeyboardInsets`, qui laissait
        // un vide sous l'accueil, ni KeyboardAvoidingView, trop court de la
        // hauteur de la barre d'onglets.
        contentContainerStyle={[styles.content, { paddingBottom: MARGE_BAS + placeClavier }]}
        keyboardShouldPersistTaps="handled"
        // Referme le clavier au glissement : sur un texte long, on veut souvent
        // relire l'anecdote pendant qu'on rédige sa correction.
        keyboardDismissMode="interactive"
        onScroll={surDefilement}
        scrollEventThrottle={250}
        onLayout={(e: LayoutChangeEvent) => {
          hauteurVisible.current = e.nativeEvent.layout.height;
          verifierSourceVisible();
        }}
        refreshControl={
          <RefreshControl refreshing={refreshing} onRefresh={() => { setRefreshing(true); loadTodayAnecdote(); }} />
        }
      >
        {/* Tout en haut : on voit d'emblée qu'il y a deux histoires. */}
        {!!onglets && <View style={styles.onglets}>{onglets}</View>}
        {photoEnHaut}

        <View style={bandeau && styles.bandeau}>
          {/* « Aa » reste au-dessus du quiz comme du texte : il ne saute pas
              quand la question se termine. */}
          <ReglageTaille surCreme={bandeau}>
            {!!stats && (stats.serie > 0 || stats.total_lues > 0) && (
              <LigneSerie stats={stats} onRattraper={ouvrirNonLues} />
            )}
          </ReglageTaille>
          {!!stats && <JokerEnJeu stats={stats} />}

          {/* Une fois par an, sous la série : ouvert ou écarté, il s'en va. */}
          {!!bilan && <BilanAnnee bilan={bilan} onFerme={() => setBilan(null)} />}

          {/* L'accord se demande en haut, mais sous la série : il ne doit pas
              passer avant ce qu'on vient chercher en ouvrant l'app. */}
          {proposerVoisines(voisinage) && <CarteVoisines voisinage={voisinage!} onRepondre={repondre} />}

          {!question && (
            // Une histoire par ville : changer d'onglet repart d'un bloc neuf.
            <React.Fragment key={affichee.id}>
              {quizAffiche.phase === 'resultat' && (
                <>
                  <ResultatQuiz
                    anecdote={affichee}
                    juste={quizAffiche.juste}
                    scores={quizAffiche.scores}
                    lecteurs={quizAffiche.lecteurs}
                  />
                  {!!blocPhoto && <View style={styles.photoApresQuiz}>{blocPhoto}</View>}
                </>
              )}
              {/* Une anecdote d'une voisine le dit avant le titre : le lecteur
                  sait toujours où il est. */}
              {!!voisine && <Text style={styles.voisineLibelle}>📍 {voisine}</Text>}
              {!!anniversaire && <Text style={styles.anniversaire}>{anniversaire}</Text>}
              <TitreAnecdote anecdote={affichee} avecPhoto={!!photo} />
            </React.Fragment>
          )}
        </View>

        {/* Le quiz, quand il y en a un, passe avant le texte : l'anecdote donne
            ensuite l'explication. */}
        {question ? (
          <QuestionQuiz anecdote={affichee} onRepondre={repondreAuQuiz} onPasser={passerLeQuiz} />
        ) : (
          <React.Fragment key={affichee.id}>
            <CorpsAnecdote corps={affichee.body} />

            {/* Enfant direct du défilement : `layout.y` se mesure depuis le
                haut du contenu, et dit où finit la lecture. */}
            <View
              onLayout={(e: LayoutChangeEvent) => {
                finDuTexte.current = e.nativeEvent.layout.y + e.nativeEvent.layout.height;
                verifierSourceVisible();
              }}
            >
              <SourceAnecdote anecdote={affichee} photo={photo} />
            </View>

            {!!stats && <FinDeLecture stats={stats} lus={lus} />}

            {quizAffiche.phase === 'resultat' && (
              <PartageResultatQuiz anecdote={affichee} juste={quizAffiche.juste} />
            )}

            {/* L'histoire est finie, et l'onglet de l'autre ville est loin en haut. */}
            {anecdoteVille2 && !surVille2 && ville2Lue !== anecdoteVille2.id && (
              <SuiteVille2 anecdote={anecdoteVille2} onOuvrir={() => montrerVille('ville2')} />
            )}

            {/* C'est aussi le moment de donner envie de demain. */}
            {!!choixAffiche && (
              <ChoixDemain
                choix={choixAffiche}
                pour={surVille2 ? 'ville2' : 'principale'}
                onChoisie={garderChoix}
                versionEnvoi={versionEnvoi}
              />
            )}

            <PartageAnecdote anecdote={affichee} />

            {/* Le vote n'est pas réservé au jour de l'envoi : le même bloc sert à
                la relecture depuis l'historique, et n'apparaît que si rien n'a
                encore été dit sur cette anecdote. */}
            <AvisAnecdote anecdote={affichee} scrollRef={scrollRef} onSaisie={setEnSaisie} />
          </React.Fragment>
        )}

        {demandeNotif && userId && anecdote && (
          <DemandeNotifications
            userId={userId}
            ville={anecdote.city}
            onFerme={() => {
              setDemandeNotif(false);
              setVersionEnvoi((v) => v + 1);
            }}
          />
        )}
      </ScrollView>
    </View>
  );
}

const MARGE_BAS = 40;

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: '#fff' },
  creme: { backgroundColor: '#faf6f1' },
  defilement: { flex: 1 },
  // Le fond blanc couvre l'écran même sous un texte court.
  content: { flexGrow: 1, paddingHorizontal: PADDING_LECTURE, backgroundColor: '#fff' },
  onglets: { paddingTop: 4 },
  bandeau: {
    marginHorizontal: -PADDING_LECTURE,
    paddingHorizontal: PADDING_LECTURE,
    paddingBottom: 6,
    marginBottom: 20,
    backgroundColor: '#faf6f1',
  },
  photoApresQuiz: { marginBottom: 18 },
  center: { flexGrow: 1, justifyContent: 'center', alignItems: 'center', padding: 24 },
  contenuVide: { flexGrow: 1, padding: PADDING_LECTURE, paddingTop: 60 },
  videSousOnglets: { flexGrow: 1, justifyContent: 'center', alignItems: 'center' },
  anniversaire: { fontSize: 14, lineHeight: 20, color: '#b3402f', marginBottom: 8, fontWeight: '700' },
  voisineLibelle: { fontSize: 13, color: '#b3402f', fontWeight: '700', marginBottom: 4 },
  voisinesCarte: {
    alignSelf: 'stretch',
    backgroundColor: '#faf6f2',
    borderLeftWidth: 3,
    borderLeftColor: '#b3402f',
    borderRadius: 8,
    padding: 16,
    marginBottom: 20,
  },
  voisinesTitre: { fontSize: 16, fontWeight: '700', color: '#1a1a1a', marginBottom: 6 },
  voisinesTexte: { fontSize: 14, color: '#444', lineHeight: 20 },
  voisinesBoutons: { flexDirection: 'row', gap: 10, marginTop: 14 },
  voisinesOui: { backgroundColor: '#b3402f', paddingVertical: 10, paddingHorizontal: 16, borderRadius: 8 },
  voisinesOuiTexte: { color: '#fff', fontSize: 14, fontWeight: '600' },
  voisinesNon: { paddingVertical: 10, paddingHorizontal: 12 },
  voisinesNonTexte: { color: '#666', fontSize: 14, fontWeight: '600' },
  emptyTitle: { fontSize: 20, fontWeight: '700', marginBottom: 12, color: '#1a1a1a' },
  emptyText: { fontSize: 16, textAlign: 'center', color: '#666', lineHeight: 22 },
  cta: { backgroundColor: '#b3402f', paddingVertical: 14, paddingHorizontal: 28, borderRadius: 14, marginTop: 24 },
  ctaText: { color: '#fff', fontSize: 16, fontWeight: '600' },
});
