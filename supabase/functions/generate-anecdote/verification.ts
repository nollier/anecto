// Le garde-fou du produit : c'est ici qu'on décide si une anecdote est
// soutenue par la source ou inventée. Aucun modèle n'intervient — que de la
// comparaison de chaînes, donc du déterministe et du testable.
//
// Ce fichier n'utilise aucune API Deno, exprès : les tests tournent aussi bien
// sous `deno test` que sous `node --experimental-strip-types --test`.

// Jusqu'à trois citations, et aucune n'est obligatoire : une citation douteuse
// est rejetée, zéro citation ne l'est pas. Le récit fait 180 à 250 mots.
export const MAX_CITATIONS = 3;
export const MIN_CITATION_CHARS = 30;

export interface Controle {
  ok: boolean;
  reason?: string;
  citationsValides: string[];
}

export interface ARelire {
  corps: string;
  /** L'accroche affichée en titre. Elle avance des faits, donc elle se contrôle. */
  accroche?: string;
  citations: unknown;
  /** Crédits enregistrés avec l'anecdote. Vide : pas de source vérifiable. */
  sources?: unknown;
  /** Lien affiché sous l'anecdote. Absent ou invalide : pas de source vérifiable. */
  source_url?: unknown;
}

/** Une URL http(s) avec un nom d'hôte, ou null. */
export function urlHttp(valeur: unknown): string | null {
  if (typeof valeur !== 'string') return null;
  const texte = valeur.trim();
  if (!texte) return null;
  let url: URL;
  try {
    url = new URL(texte);
  } catch {
    return null;
  }
  if (url.protocol !== 'http:' && url.protocol !== 'https:') return null;
  if (!url.hostname) return null;
  return url.href;
}

/**
 * Rien à publier sans source vérifiable : `sources` vide, ou `source_url`
 * absente ou invalide. Le message est le rejet, null si la source tient.
 */
export function sourceVerifiable(sources: unknown, sourceUrl: unknown): string | null {
  if (!Array.isArray(sources) || sources.length === 0) {
    return 'Source vérifiable absente : sources vide.';
  }
  const urls = sources
    .map((s) => (s && typeof s === 'object' ? urlHttp((s as { url?: unknown }).url) : null))
    .filter((u): u is string => u !== null);
  if (urls.length === 0) {
    return 'Source vérifiable absente : sources sans url valide.';
  }
  if (!urlHttp(sourceUrl)) {
    return 'Source vérifiable absente : source_url absente ou invalide.';
  }
  return null;
}

/**
 * Rend deux textes comparables : minuscules, accents retirés, apostrophes et
 * tirets typographiques uniformisés, espaces réduits. Le modèle recopie
 * rarement au caractère près, mais il ne peut pas inventer une phrase entière
 * qui survive à cette normalisation.
 */
export function normalize(text: string): string {
  return text
    .toLowerCase()
    .normalize('NFD')
    .replace(/[̀-ͯ]/g, '')
    .replace(/[’‘`´]/g, "'")
    .replace(/[“”«»]/g, '"')
    .replace(/[–—]/g, '-')
    .replace(/\s+/g, ' ')
    .trim();
}

export function controler(redaction: ARelire, sourceText: string): Controle {
  const source = normalize(sourceText);

  const citations = Array.isArray(redaction.citations)
    ? (redaction.citations as unknown[]).filter(
        (c): c is string => typeof c === 'string' && c.trim().length >= MIN_CITATION_CHARS
      )
    : [];

  const valides = citations.filter((c) => source.includes(normalize(c)));

  if (citations.length > MAX_CITATIONS) {
    return {
      ok: false,
      citationsValides: valides,
      reason: `${citations.length} citations, maximum ${MAX_CITATIONS}.`,
    };
  }
  // Une citation donnée doit être dans la source. Zéro citation n'est pas un rejet.
  if (valides.length < citations.length) {
    return {
      ok: false,
      citationsValides: valides,
      reason: `${valides.length}/${citations.length} citation(s) retrouvée(s) dans la source. Une citation absente de la source est rejetée.`,
    };
  }

  // Un millésime absent de la source est le symptôme le plus fréquent de
  // l'hallucination : le récit est plausible, la date est fabriquée.
  // L'accroche est contrôlée avec le corps — c'est la phrase la plus lue de
  // l'écran, une date inventée y ferait le plus de dégâts.
  const aControler = `${redaction.accroche ?? ''} ${redaction.corps}`;
  const millesimes = aControler.match(/\b(?:1\d{3}|20\d{2})\b/g) ?? [];
  const inconnus = [...new Set(millesimes)].filter((annee) => !source.includes(annee));

  if (inconnus.length > 0) {
    return {
      ok: false,
      citationsValides: valides,
      reason: `Millésime(s) absent(s) de la source : ${inconnus.join(', ')}.`,
    };
  }

  const motifSource = sourceVerifiable(redaction.sources, redaction.source_url);
  if (motifSource) {
    return { ok: false, citationsValides: valides, reason: motifSource };
  }

  return { ok: true, citationsValides: valides };
}
