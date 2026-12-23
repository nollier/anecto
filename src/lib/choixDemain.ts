import { supabase } from './supabase';
import { nouveautesOuvertes } from './ouverture';

export interface Proposition {
  id: string;
  /** Le titre, ou la question quand l'histoire commence par un Vrai ou faux. */
  texte: string;
  quiz: boolean;
  /** Années écoulées si demain est le jour anniversaire. */
  anniversaire: number | null;
}

export interface ChoixDemain {
  /** Le jour où l'histoire sera servie (AAAA-MM-JJ). */
  jour: string;
  choisie: string | null;
  propositions: Proposition[];
}

/** Chaque ville suivie a son histoire du jour, donc son choix de demain. */
export type VilleDuChoix = 'principale' | 'ville2';

const FONCTIONS = {
  principale: { proposer: 'proposer_demain', choisir: 'choisir_demain' },
  ville2: { proposer: 'proposer_demain_ville2', choisir: 'choisir_demain_ville2' },
} as const;

/** Deux histoires au choix pour demain. Null s'il n'en reste pas assez, ou base pas migrée. */
export async function chargerChoixDemain(pour: VilleDuChoix = 'principale'): Promise<ChoixDemain | null> {
  if (!nouveautesOuvertes()) return null;
  const { data, error } = await supabase.rpc(FONCTIONS[pour].proposer);
  if (error) {
    console.warn('Choix de demain indisponible', error.message);
    return null;
  }
  const choix = data as ChoixDemain | null;
  return choix?.propositions?.length === 2 ? choix : null;
}

/** Vrai si le choix est enregistré. */
export async function choisirDemain(
  jour: string,
  anecdoteId: string,
  pour: VilleDuChoix = 'principale',
): Promise<boolean> {
  const { data, error } = await supabase.rpc(FONCTIONS[pour].choisir, {
    p_jour: jour,
    p_anecdote_id: anecdoteId,
  });
  if (error) console.warn('Choix de demain non enregistré', error.message);
  return !error && data === true;
}
