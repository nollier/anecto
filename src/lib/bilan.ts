/** Ce que renvoie `mon_bilan` : l'année du lecteur, calculée à la volée. */
export interface Bilan {
  annee: number;
  lues: number;
  /** Jours différents où une histoire a été lue. */
  jours: number;
  /** La ville la plus lue dans l'année. */
  ville: string | null;
  villes: number;
  record: number;
  quiz_repondus: number;
  quiz_bonnes: number;
  adorees: number;
}

/** En dessous, un bilan ferait plutôt ressortir l'absence. */
export const LECTURES_MIN = 5;

/**
 * L'année à résumer, du 20 décembre au 10 janvier. Null hors de cette période.
 * En janvier, c'est l'année qui vient de finir.
 */
export function anneeDuBilan(maintenant: Date): number | null {
  const mois = maintenant.getMonth();
  const jour = maintenant.getDate();
  if (mois === 11 && jour >= 20) return maintenant.getFullYear();
  if (mois === 0 && jour <= 10) return maintenant.getFullYear() - 1;
  return null;
}

export function bilanMontrable(b: Bilan | null | undefined): b is Bilan & { ville: string } {
  return !!b && b.lues >= LECTURES_MIN && !!b.ville;
}

export interface Chiffre {
  valeur: string;
  libelle: string;
}

/**
 * Les chiffres sous le nombre d'histoires, trois au plus : l'image doit se
 * lire d'un coup d'œil. Ce qui vaut zéro ou presque n'apparaît pas.
 */
export function chiffresBilan(b: Bilan): Chiffre[] {
  const tous: (Chiffre | false)[] = [
    b.record >= 2 && { valeur: `${b.record}`, libelle: "jours d'affilée, ma plus longue série" },
    b.quiz_repondus >= 3 &&
      b.quiz_bonnes > 0 && {
        valeur: `${b.quiz_bonnes}/${b.quiz_repondus}`,
        libelle: `bonne${b.quiz_bonnes > 1 ? 's' : ''} réponse${b.quiz_bonnes > 1 ? 's' : ''} au Vrai ou faux`,
      },
    b.adorees > 0 && {
      valeur: `${b.adorees}`,
      libelle: b.adorees > 1 ? 'histoires adorées' : 'histoire adorée',
    },
    b.jours >= 2 && { valeur: `${b.jours}`, libelle: 'jours de lecture' },
  ];
  return tous.filter((c): c is Chiffre => !!c).slice(0, 3);
}

/** « histoires lues », ou « histoires lues dans 3 villes ». */
export function libelleLues(b: Bilan): string {
  return b.villes > 1 ? `histoires lues dans ${b.villes} villes` : 'histoires lues';
}

/** La phrase à envoyer dans une messagerie, avant les liens. */
export function phraseBilan(b: Bilan & { ville: string }): string {
  const serie = b.record >= 2 ? `, ${b.record} jours d'affilée` : '';
  return `Mon année ${b.annee} sur ${b.ville} : ${b.lues} ${libelleLues(b)}${serie}. Et toi, tu connais les histoires de ta ville ?`;
}
