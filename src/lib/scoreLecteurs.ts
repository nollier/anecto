/** Toutes les réponses à une question, celle du lecteur comprise. */
export interface ScoreLecteurs {
  reponses: number;
  justes: number;
}

/** En dessous, la base ne renvoie rien. Vérifié ici aussi. */
export const REPONSES_MIN = 10;

/**
 * « 6 lecteurs sur 10 se sont trompés. Pas toi ! »
 *
 * On ne souligne que ce qui fait plaisir : avoir vu juste contre la majorité,
 * ou s'être trompé avec elle. Se tromper là où presque tout le monde a trouvé
 * se dit sans commentaire.
 */
export function phraseScore(score: ScoreLecteurs | null | undefined, juste: boolean): string | null {
  if (!score || score.reponses < REPONSES_MIN) return null;
  const { reponses, justes } = score;
  if (justes >= reponses) return 'Tout le monde a trouvé.';
  if (justes <= 0) return "Tout le monde s'est trompé.";

  const surDix = Math.round(((reponses - justes) / reponses) * 10);
  const fin = surDix < 5 ? '' : juste ? ' Pas\u00a0toi\u00a0!' : ' Toi\u00a0aussi.';
  if (surDix === 0) return 'Presque tout le monde a trouvé.';
  if (surDix === 10) return `Presque tout le monde s'est trompé.${fin}`;
  if (surDix === 5) return `Un lecteur sur deux s'est trompé.${fin}`;
  if (surDix === 1) return '1 lecteur sur 10 s\'est trompé.';
  return `${surDix} lecteurs sur 10 se sont trompés.${fin}`;
}
