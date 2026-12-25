// Textes du rappel : l'anecdote du jour n'a pas été ouverte.
//
// Courts, chaleureux, et sans rien dévoiler : le titre n'apparaît pas, pour
// que la curiosité reste entière. Cinq formulations en rotation selon le
// jour. L'envoi n'est plus tous les soirs : `peut_relancer` interdit deux
// jours de suite.

import { OUVERTURE } from './amorce.ts';

const RAPPELS: ((ville: string) => { title: string; body: string })[] = [
  (ville) => ({
    title: `Ton histoire du jour sur ${ville} t'attend encore`,
    body: 'Deux minutes de lecture, rien de plus.',
  }),
  (ville) => ({
    title: `Une petite pause ? ${ville} a une histoire pour toi`,
    body: "Elle est vraie, et elle t'attend dans l'app.",
  }),
  (ville) => ({
    title: `Pas encore lue : l'anecdote du jour sur ${ville}`,
    body: 'Tu vas sûrement apprendre quelque chose.',
  }),
  (ville) => ({
    title: `${ville} garde un secret pour toi aujourd'hui`,
    body: "Ouvre Anecto pour le découvrir.",
  }),
  (ville) => ({
    title: `Ton anecdote sur ${ville} est toujours là`,
    body: 'Une histoire vraie, à lire tranquillement.',
  }),
];

export const NOMBRE_DE_VARIANTES = RAPPELS.length;

/**
 * `jour` au format AAAA-MM-JJ : la variante change chaque jour.
 *
 * `serieASauver` : hier est manqué, le joker garde la série jusqu'à minuit.
 * C'est la seule fois où le rappel parle de la série : les autres jours, elle
 * n'est pas en jeu et la brandir serait une pression inutile.
 */
export function texteRappel(
  ville: string,
  _userId: string,
  jour: string,
  serieASauver?: number | null,
): { title: string; body: string } {
  if (serieASauver && jour >= OUVERTURE) {
    return {
      title: "Hier t'a échappé, mais ta série tient encore",
      body: `Ton joker garde tes ${serieASauver} jours jusqu'à minuit.`,
    };
  }
  const n = Math.floor(Date.parse(`${jour}T00:00:00Z`) / 86_400_000);
  const index = ((Number.isFinite(n) ? n : 0) % RAPPELS.length + RAPPELS.length) % RAPPELS.length;
  return RAPPELS[index](ville);
}
