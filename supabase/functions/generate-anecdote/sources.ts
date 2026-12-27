/** Un document du dossier soumis au modèle. Tout ce qu'il écrit doit s'y trouver. */
export interface SourceDoc {
  /** D'où vient le document — sert au suivi et à l'attribution en base. */
  origine: 'wikipedia' | 'merimee' | 'palissy' | 'museo';
  title: string;
  url: string;
  editeur: string;
  extract: string;
}

/** Retire le balisage résiduel et resserre les blancs d'un texte de notice. */
export function toPlainText(html: string): string {
  return html
    .replace(/<[^>]+>/g, ' ')
    .replace(/&nbsp;/g, ' ')
    .replace(/&amp;/g, '&')
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/&#39;|&apos;/g, "'")
    .replace(/&quot;/g, '"')
    // Guillemets doublés, restes d'un export CSV dans les notices de POP.
    .replace(/""/g, '"')
    .replace(/[ \t]+/g, ' ')
    .replace(/\n{3,}/g, '\n\n')
    .trim();
}

/**
 * Mélange une liste sur place (Fisher-Yates), puis la rend. Sans mélange, une
 * source rend toujours la même tranche — ordre alphabétique d'une catégorie,
 * notices triées par longueur — et le dossier relit indéfiniment les mêmes
 * documents. `hasard` est injectable pour les tests.
 */
export function melanger<T>(liste: T[], hasard: () => number = Math.random): T[] {
  for (let i = liste.length - 1; i > 0; i--) {
    const j = Math.floor(hasard() * (i + 1));
    [liste[i], liste[j]] = [liste[j], liste[i]];
  }
  return liste;
}

/**
 * Retire les documents dont le titre est déjà pris. Le plan retrouve un
 * document par son titre : à deux « Maison », un sujet partirait en rédaction
 * avec le texte de l'autre.
 */
export function sansTitreDouble(docs: SourceDoc[]): SourceDoc[] {
  const vus = new Set<string>();
  return docs.filter((d) => {
    const cle = d.title.toLowerCase().trim();
    if (vus.has(cle)) return false;
    vus.add(cle);
    return true;
  });
}
