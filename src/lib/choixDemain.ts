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

/** Deux histoires au choix pour demain. Null s'il n'en reste pas assez, ou base pas migrée. */
export async function chargerChoixDemain(): Promise<ChoixDemain | null> {
  if (!nouveautesOuvertes()) return null;
  const { data, error } = await supabase.rpc('proposer_demain');
  if (error) {
    console.warn('Choix de demain indisponible', error.message);
    return null;
  }
  const choix = data as ChoixDemain | null;
  return choix?.propositions?.length === 2 ? choix : null;
}

/** Vrai si le choix est enregistré. */
export async function choisirDemain(jour: string, anecdoteId: string): Promise<boolean> {
  const { data, error } = await supabase.rpc('choisir_demain', {
    p_jour: jour,
    p_anecdote_id: anecdoteId,
  });
  if (error) console.warn('Choix de demain non enregistré', error.message);
  return !error && data === true;
}
