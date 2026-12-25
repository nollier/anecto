import { supabase } from './supabase';
import { Anecdote, VilleCouverte } from '../types';

/**
 * « Suivre 2 villes » : une deuxième ville facultative, prise dans le
 * catalogue. Son anecdote du jour a son onglet sur l'accueil, sans
 * notification.
 */

/** L'anecdote du jour de la deuxième ville, et si elle est déjà lue. Null s'il n'y en a pas. */
export async function chargerAnecdoteVille2(): Promise<{ anecdote: Anecdote; lue: boolean } | null> {
  const { data, error } = await supabase.rpc('get_anecdote_ville2');
  if (error) {
    // Base pas encore migrée ou réseau : l'accueil reste celui d'avant.
    console.warn('Anecdote de la deuxième ville', error.message);
    return null;
  }
  const anecdote = data as Anecdote | null;
  // Un composite SQL nul peut arriver comme un objet aux champs nuls.
  if (!anecdote?.id) return null;

  // Sans réponse, l'onglet dit « À lire aussi » : au pire, une fois de trop.
  const { data: lecture } = await supabase
    .from('user_anecdote_history')
    .select('read_at')
    .eq('anecdote_id', anecdote.id)
    .not('read_at', 'is', null)
    .limit(1);
  return { anecdote, lue: !!lecture?.length };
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
