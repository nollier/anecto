import { supabase } from './supabase';
import { Anecdote, VilleCouverte } from '../types';

/**
 * « Suivre 2 villes » : une deuxième ville facultative, prise dans le
 * catalogue. Son anecdote du jour attend sur l'accueil, sans notification.
 */

/** L'anecdote du jour de la deuxième ville, ou null s'il n'y en a pas. */
export async function chargerAnecdoteVille2(): Promise<Anecdote | null> {
  const { data, error } = await supabase.rpc('get_anecdote_ville2');
  if (error) {
    // Base pas encore migrée ou réseau : l'accueil reste celui d'avant.
    console.warn('Anecdote de la deuxième ville', error.message);
    return null;
  }
  return (data as Anecdote | null) ?? null;
}

/** Champs du profil pour la deuxième ville (null la retire). */
export function champsVille2(ville: VilleCouverte | null, principale: VilleCouverte | null) {
  // La même ville deux fois n'a pas de sens : on la retire plutôt que
  // d'échouer sur la contrainte de la base.
  if (!ville || ville.place_id === principale?.place_id) {
    return { ville2: null, ville2_place_id: null };
  }
  return { ville2: ville.ville, ville2_place_id: ville.place_id };
}
