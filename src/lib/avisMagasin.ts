import AsyncStorage from '@react-native-async-storage/async-storage';
import * as StoreReview from 'expo-store-review';
import { Alert, type AlertButton } from 'react-native';
import { supabase } from './supabase';
import {
  colonneDemandeAbsente,
  datesDuJournal,
  demandeLaPlusRecente,
  journalRelancesIgnorable,
  peutDemanderAvis,
  premiereActivite,
  serieVientDePasserLeSeuil,
  type ContexteAvis,
} from './decisionAvisMagasin';

const CLE_DEMANDE = 'anecto.avis-magasin.demande-le';
const CLE_SERIE = 'anecto.avis-magasin.serie-connue';

/**
 * Deux secondes après le moment positif, jamais dans le geste qui l'a
 * produit. Apple et Google demandent que `requestReview` ne soit pas
 * l'action d'un bouton.
 */
export const DELAI_APRES_MOMENT_MS = 2_000;

/**
 * Une erreur dans cette exécution de l'app. Remise à zéro au prochain
 * lancement : ce n'est pas une préférence, c'est l'état de la session.
 */
let erreurSession = false;

export function notifierErreurSession(): void {
  erreurSession = true;
}

/** Une alerte qui dit qu'un appel n'est pas passé. La session ne notera pas. */
export function alerteReseau(titre: string, message?: string, boutons?: AlertButton[]): void {
  notifierErreurSession();
  Alert.alert(titre, message, boutons);
}

let minuteur: ReturnType<typeof setTimeout> | null = null;

/**
 * Décale la demande. Un second moment dans la même fenêtre n'en programme
 * pas une autre : la première décision verra les deux, ou la date déjà écrite.
 */
export function planifierAvisMagasin(): void {
  if (minuteur) return;
  minuteur = setTimeout(() => {
    minuteur = null;
    void proposerAvisMagasin();
  }, DELAI_APRES_MOMENT_MS);
}

let suiteSerie: Promise<void> = Promise.resolve();

/**
 * Mémorise la série affichée et, seulement quand elle passe à 5 ou plus,
 * programme une demande. Rouvrir l'accueil avec une série déjà haute ne
 * redemande rien.
 */
export function signalerSerie(serie: number): void {
  suiteSerie = suiteSerie
    .then(() => retenirSerie(serie))
    .catch((erreur) => {
      console.warn("Série non retenue pour la demande d'avis", erreur);
    });
}

async function retenirSerie(serie: number): Promise<void> {
  const brut = await AsyncStorage.getItem(CLE_SERIE);
  const lue = brut === null ? null : Number(brut);
  const precedente = lue !== null && Number.isFinite(lue) ? lue : null;
  await AsyncStorage.setItem(CLE_SERIE, String(serie));
  if (serieVientDePasserLeSeuil(precedente, serie)) planifierAvisMagasin();
}

interface ErreurLecture {
  message?: string;
  code?: string;
}

function dateOuNull(valeur: unknown): Date | null {
  if (typeof valeur !== 'string' && typeof valeur !== 'number') return null;
  const date = new Date(valeur);
  return Number.isNaN(date.getTime()) ? null : date;
}

/**
 * Propose de noter l'app, à un moment où le lecteur vient de montrer qu'il
 * l'aime. Jamais à l'ouverture, jamais au milieu d'une lecture, jamais le
 * jour d'une relance, jamais après une erreur dans la session.
 *
 * La fenêtre est celle du système. Aucune question préalable.
 */
export async function proposerAvisMagasin(): Promise<void> {
  try {
    const ctx = await lireContexte();
    if (!ctx || !peutDemanderAvis(ctx)) return;

    // Les deux mémoires avant l'appel : si la fenêtre échoue, on n'insiste pas.
    await AsyncStorage.setItem(CLE_DEMANDE, String(ctx.maintenant.getTime()));
    if (ctx.userId) await ecrireDemandeProfil(ctx.userId, ctx.maintenant);

    await StoreReview.requestReview();
  } catch (erreur) {
    console.warn('Demande de note impossible', erreur);
  }
}

async function ecrireDemandeProfil(userId: string, quand: Date): Promise<void> {
  // Pas de `updated_at` : ce n'est pas une activité du compte, et ce champ
  // départage déjà les jetons push portés par plusieurs profils.
  const { error } = await supabase
    .from('profiles')
    .update({ derniere_demande_avis: quand.toISOString() })
    .eq('id', userId);
  if (error && !colonneDemandeAbsente(error.message, error.code)) {
    console.warn("Date de demande d'avis non enregistrée", error.message);
  }
}

type ContexteLu = ContexteAvis & { userId: string | null };

/**
 * Null : une lecture nécessaire a échoué, on ne devine pas. L'absence de
 * `journal_relances` ou de la colonne, elle, n'empêche pas de décider.
 */
async function lireContexte(): Promise<ContexteLu | null> {
  const [stockage, disponible, action, session] = await Promise.all([
    AsyncStorage.getItem(CLE_DEMANDE),
    StoreReview.isAvailableAsync(),
    StoreReview.hasAction(),
    supabase.auth.getUser(),
  ]);

  const userId = session.data.user?.id ?? null;
  if (session.error || !userId) return null;

  const [profil, lecture, rappels, demande, journal] = await Promise.all([
    supabase
      .from('profiles')
      .select('timezone, created_at, relance_retard_at')
      .eq('id', userId)
      .maybeSingle(),
    supabase
      .from('user_anecdote_history')
      .select('read_at')
      .eq('user_id', userId)
      .not('read_at', 'is', null)
      .order('read_at', { ascending: true })
      .limit(1)
      .maybeSingle(),
    supabase.from('rappels_push').select('envoye_at').eq('user_id', userId),
    supabase.from('profiles').select('derniere_demande_avis').eq('id', userId).maybeSingle(),
    supabase.from('journal_relances').select('*').eq('user_id', userId),
  ]);

  if (profil.error || !profil.data) return null;
  if (lecture.error || rappels.error) return null;

  let demandeColonne: Date | null = null;
  if (demande.error) {
    if (!colonneDemandeAbsente(demande.error.message, demande.error.code)) return null;
  } else {
    demandeColonne = dateOuNull(demande.data?.derniere_demande_avis);
  }

  const relances: Date[] = [];
  const joursRelance: string[] = [];
  const retard = dateOuNull(profil.data.relance_retard_at);
  if (retard) relances.push(retard);
  for (const ligne of rappels.data ?? []) {
    const envoi = dateOuNull(ligne.envoye_at);
    if (envoi) relances.push(envoi);
  }

  if (journal.error) {
    const erreur = journal.error as ErreurLecture;
    if (!journalRelancesIgnorable(erreur.message ?? '', erreur.code)) return null;
  } else {
    const extrait = datesDuJournal((journal.data ?? []) as Record<string, unknown>[]);
    relances.push(...extrait.instants);
    joursRelance.push(...extrait.jours);
  }

  const locale = dateOuNull(stockage === null ? null : Number(stockage));

  return {
    maintenant: new Date(),
    fuseau: typeof profil.data.timezone === 'string' ? profil.data.timezone : null,
    premiereActivite: premiereActivite(
      dateOuNull(lecture.data?.read_at),
      dateOuNull(profil.data.created_at)
    ),
    derniereDemande: demandeLaPlusRecente(locale, demandeColonne),
    relances,
    joursRelance,
    erreurSession,
    magasinDisponible: disponible && action,
    userId,
  };
}
