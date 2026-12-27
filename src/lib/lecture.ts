/**
 * Ce que l'écran de lecture calcule à partir du texte, sans jamais modifier
 * l'anecdote en base. Sans import : testé sous Node.
 */

const INSECABLE = '\u00a0';

/**
 * Les espaces que le français ne coupe pas : guillemets, ponctuation double,
 * milliers. Sans elles, un « ? » ou un « » » se retrouve seul en début de ligne.
 */
export function espacesInsecables(texte: string): string {
  return texte
    .replace(/« /g, `«${INSECABLE}`)
    .replace(/ (?=[»:;?!])/g, INSECABLE)
    .replace(/(?<=\d) (?=\d{3}(?!\d))/g, INSECABLE);
}

/** Les paragraphes du corps, séparés en base par une ligne vide. */
export function paragraphes(corps: string): string[] {
  return corps
    .split(/\n\s*\n/)
    .map((p) => p.trim())
    .filter(Boolean);
}

const MOTS_PAR_MINUTE = 200;

/** Durée de lecture en minutes entamées, une au moins. */
export function minutesDeLecture(corps: string): number {
  const mots = corps.trim().split(/\s+/).filter(Boolean).length;
  return Math.max(1, Math.ceil(mots / MOTS_PAR_MINUTE));
}

/** « Bordeaux · 1791-1990 · 2 min ». */
export function ligneDuLieu(anecdote: { city: string; period: string | null; body: string }): string {
  return [anecdote.city, anecdote.period, `${minutesDeLecture(anecdote.body)}${INSECABLE}min`]
    .filter(Boolean)
    .join(' · ');
}
