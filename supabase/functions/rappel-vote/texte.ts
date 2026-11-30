// Push unique du vote n°1. Court, clairement automatique, signé du robot.
//
// La clôture du rappel est le 4 décembre 2026 à 23 h 59, heure de Paris
// (UTC+1). L'instant exclusif est donc le 5 décembre à 00:00 +01, le même
// que dans `destinataires_rappel_vote`.

/** Exclusive : plus personne à partir de cet instant. */
export const CLOTURE_VOTE_1 = '2026-12-05T00:00:00+01:00';

export function texteRappelVote(): { title: string; body: string } {
  return {
    title: "Message automatique d'Anecto",
    body: "Le vote n°1 se termine le 4 décembre à 23 h 59. Tu n'as pas encore voté. Le robot d'Anecto.",
  };
}
