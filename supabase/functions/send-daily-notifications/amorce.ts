// Le texte de la notification quotidienne.
//
// Une seule raison d'ouvrir par jour, la plus forte d'abord : la série à
// sauver, puis l'histoire choisie la veille, puis l'anniversaire, puis la
// question, et sinon l'annonce habituelle.

// Quatre ouvertures en rotation : la même phrase tous les soirs finirait par
// ne plus être lue. L'index vient du quantième, donc tout le monde reçoit la
// même formulation le même jour.
const OUVERTURES = [
  (ville: string) => `C'est l'heure de ton anecdote sur ${ville}`,
  (ville: string) => `Ton anecdote du jour sur ${ville}`,
  (ville: string) => `${ville} comme tu ne la connais pas`,
  (ville: string) => `Une histoire de ${ville} t'attend`,
];

/**
 * Les textes liés aux nouveautés de l'app partent à partir de ce jour, celui
 * où l'app les montre (`src/lib/ouverture.ts`).
 */
export const OUVERTURE = '2026-12-24';

const MOIS = [
  'janvier', 'février', 'mars', 'avril', 'mai', 'juin',
  'juillet', 'août', 'septembre', 'octobre', 'novembre', 'décembre',
];

/**
 * « 24 décembre » si l'événement a eu lieu ce jour-là, sinon null. Même règle
 * qu'`anniversaire_ans` en base : au moins 50 ans. Dates au format AAAA-MM-JJ.
 */
export function anniversaire(date: string | null | undefined, jour: string): string | null {
  if (!date || date.slice(5) !== jour.slice(5)) return null;
  if (Number(jour.slice(0, 4)) - Number(date.slice(0, 4)) < 50) return null;
  const quantieme = Number(date.slice(8));
  const mois = MOIS[Number(date.slice(5, 7)) - 1];
  return mois ? `${quantieme === 1 ? '1er' : quantieme} ${mois}` : null;
}

export interface Amorce {
  ville: string;
  titre: string;
  quiz: boolean;
  /** Jour local du lecteur, AAAA-MM-JJ. */
  jour: string;
  dateEvenement?: string | null;
  /** Le lecteur a choisi cette histoire la veille. */
  choisie?: boolean;
  /** Longueur de la série que le joker garde jusqu'à ce soir. */
  serieASauver?: number | null;
}

export function amorce(a: Amorce): { title: string; body: string } {
  const ouvert = a.jour >= OUVERTURE;

  if (ouvert && a.serieASauver) {
    return {
      title: `Ton joker garde ta série de ${a.serieASauver} jours`,
      body: `Lis l'histoire du jour sur ${a.ville} avant minuit pour la sauver.`,
    };
  }

  // Jour de quiz : on annonce la question, jamais le titre, qui pourrait
  // trahir la réponse.
  const question = "Vrai ou faux ? Réponds, puis découvre l'histoire du jour.";

  if (ouvert && a.choisie) {
    return a.quiz
      ? { title: `Ta question sur ${a.ville} est prête`, body: question }
      : { title: "L'histoire que tu as choisie est prête", body: `« ${a.titre} »` };
  }

  const date = ouvert ? anniversaire(a.dateEvenement, a.jour) : null;
  if (date) {
    return {
      title: `${a.ville} : c'était un ${date}`,
      body: a.quiz ? question : `Aujourd'hui, on découvre « ${a.titre} ».`,
    };
  }

  if (a.quiz) {
    return {
      title: `Vrai ou faux : une question sur ${a.ville} t'attend`,
      body: "Réponds, puis découvre l'histoire du jour.",
    };
  }

  const n = Math.floor(Date.parse(`${a.jour}T00:00:00Z`) / 86_400_000);
  const index = Number.isFinite(n) ? n % OUVERTURES.length : 0;
  return {
    title: OUVERTURES[index](a.ville),
    body: `Aujourd'hui, on découvre « ${a.titre} ».`,
  };
}
