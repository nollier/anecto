import type { Anecdote } from '../types';

const MOIS = [
  'janvier', 'février', 'mars', 'avril', 'mai', 'juin',
  'juillet', 'août', 'septembre', 'octobre', 'novembre', 'décembre',
];

/** « 24 décembre », « 1er janvier » : le jour d'une date AAAA-MM-JJ. Null si illisible. */
export function jourEtMois(date: string | null | undefined): string | null {
  const m = /^\d{4}-(\d{2})-(\d{2})/.exec(date ?? '');
  const mois = m && MOIS[Number(m[1]) - 1];
  if (!m || !mois) return null;
  const jour = Number(m[2]);
  return `${jour === 1 ? '1er' : jour} ${mois}`;
}

/**
 * « C'était un 24 décembre, il y a 636 ans », le jour anniversaire. Null les
 * autres jours : c'est la base qui décide, dans le fuseau du lecteur.
 *
 * Ton neutre, sans « joyeux » : beaucoup de ces histoires finissent mal.
 */
export function libelleAnniversaire(
  a: Pick<Anecdote, 'anniversaire' | 'date_evenement'>
): string | null {
  const jour = a.anniversaire ? jourEtMois(a.date_evenement) : null;
  return jour ? `C'était un ${jour}, il y a ${a.anniversaire} ans` : null;
}
