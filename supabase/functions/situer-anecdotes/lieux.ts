// Où se passe une anecdote ? On ne devine rien : le point est celui que porte
// la source citée, article Wikipédia du lieu ou notice du ministère de la
// Culture. Un point douteux est refusé, avec son motif ; l'anecdote reste
// lisible partout ailleurs, elle n'apparaît seulement pas « Autour de moi ».

export interface Point {
  lat: number;
  lng: number;
}

export interface Lieu extends Point {
  nom: string;
  origine: 'wikipedia' | 'merimee';
  url: string;
}

export type Verdict = { lieu: Lieu } | { motif: string };

export interface ASituer {
  id: string;
  ville: string;
  monument: string | null;
  source_url: string | null;
  sources: { url?: string | null }[] | null;
  /** Centre de la ville, quand il est connu. */
  lat: number | null;
  lng: number | null;
}

/** Une page de l'API Wikipédia, `prop=coordinates|pageprops`, formatversion 2. */
export interface PageWiki {
  title: string;
  missing?: boolean;
  coordinates?: { lat: number; lon: number; globe?: string; type?: string; dim?: number | string }[];
  pageprops?: { disambiguation?: string };
}

/** Une notice de l'API POP. */
export interface Notice {
  REF?: string;
  TICO?: string | string[];
  POP_COORDONNEES?: { lat?: number; lon?: number } | null;
}

/**
 * Au-delà, ce n'est plus la ville de l'anecdote : un homonyme, ou une notice
 * mal saisie. La maison de Victor Hugo, place des Vosges, est située dans
 * l'Aveyron par la base Mérimée.
 */
export const ECART_VILLE_MAX_KM = 20;

/** Un article dont le sujet est plus étendu n'a pas de point où aller à pied. */
const ETENDUE_MAX_M = 3000;
const TYPES_ETENDUS = new Set([
  'city', 'country', 'state', 'river', 'forest', 'mountain', 'waterbody', 'satellite', 'isle', 'glacier',
]);
/** Le point d'un quartier ou d'une bataille est posé au jugé. */
const SUJET_SANS_POINT =
  /^(bataille|siège|attaque|bombardements?|combats?|raid|libération|quartier|canton|arrondissement|communauté|agglomération|histoire|braderie|festival|foire|fête|liste|tramway|métro|ligne)\b/i;

export function distanceKm(a: Point, b: Point): number {
  const r = (x: number) => (x * Math.PI) / 180;
  const h =
    Math.sin(r(b.lat - a.lat) / 2) ** 2 +
    Math.cos(r(a.lat)) * Math.cos(r(b.lat)) * Math.sin(r(b.lng - a.lng) / 2) ** 2;
  return 2 * 6371 * Math.asin(Math.min(1, Math.sqrt(h)));
}

/** Le titre d'un article de Wikipédia en français, ou null. Une ancre (#…) désigne une partie : elle est ignorée. */
export function titreArticle(url: string | null | undefined): string | null {
  const m = /^https?:\/\/fr\.(?:m\.)?wikipedia\.org\/wiki\/([^#?]+)/.exec(url ?? '');
  if (!m) return null;
  try {
    return decodeURIComponent(m[1]).replace(/_/g, ' ').trim() || null;
  } catch {
    return null;
  }
}

/** La référence d'une notice Mérimée, ou null. */
export function referenceMerimee(url: string | null | undefined): string | null {
  return /^https?:\/\/(?:www\.)?pop\.culture\.gouv\.fr\/notice\/merimee\/([A-Z0-9]+)/i.exec(url ?? '')?.[1] ?? null;
}

const MOTS_VIDES = new Set(['de', 'du', 'des', 'la', 'le', 'les', 'et', 'en', 'au', 'aux', 'saint', 'sainte']);

function mots(texte: string): string[] {
  return texte
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .split(/[^a-z0-9]+/)
    .filter((m) => m.length > 1 && !MOTS_VIDES.has(m));
}

/**
 * L'article parle-t-il du monument de l'anecdote ? Tous les mots de
 * l'étiquette doivent s'y trouver, nom de la ville mis à part.
 */
export function memeMonument(monument: string | null, titre: string, ville: string): boolean {
  const deLaVille = new Set(mots(ville));
  const cherches = mots(monument ?? '').filter((m) => !deLaVille.has(m));
  const presents = new Set(mots(titre));
  // Un seul mot (« gare », « pont ») ne désigne personne.
  return cherches.length >= 2 && cherches.every((m) => presents.has(m));
}

/**
 * Les adresses où chercher, dans l'ordre. La source principale d'abord, c'est
 * d'elle que l'histoire est tirée. Les autres ne comptent que si leur article
 * porte le nom du monument : une source d'appoint peut parler d'un autre lieu.
 */
export function pistes(a: ASituer): string[] {
  const urls = [a.source_url].filter((u): u is string => !!u);
  for (const { url } of a.sources ?? []) {
    if (!url || urls.includes(url)) continue;
    const titre = titreArticle(url);
    if (titre && memeMonument(a.monument, titre, a.ville)) urls.push(url);
  }
  return urls.filter((u) => titreArticle(u) || referenceMerimee(u));
}

function valide(lat: unknown, lng: unknown): boolean {
  // Les notices sans position portent 0,0 ou un degré rond (44,0).
  return (
    typeof lat === 'number' && typeof lng === 'number' &&
    Number.isFinite(lat) && Number.isFinite(lng) &&
    Math.abs(lat) <= 90 && Math.abs(lng) <= 180 &&
    !(Number.isInteger(lat) && Number.isInteger(lng))
  );
}

/** Le nom à montrer : sans la précision entre parenthèses qui sert à Wikipédia. */
function nomArticle(titre: string): string {
  return titre.replace(/\s*\([^)]*\)$/, '');
}

const majuscule = (s: string) => s.charAt(0).toUpperCase() + s.slice(1);

export function lieuDeLaPage(page: PageWiki | undefined, ville: string): Verdict {
  if (!page || page.missing) return { motif: 'Article introuvable' };
  if (page.pageprops?.disambiguation !== undefined) return { motif: "Page d'homonymie" };
  const c = page.coordinates?.[0];
  if (!c || (c.globe && c.globe !== 'earth') || !valide(c.lat, c.lon)) return { motif: 'Article sans position' };
  if (mots(page.title).join() === mots(ville).join()) return { motif: 'Article de la ville entière' };
  if (SUJET_SANS_POINT.test(page.title) || TYPES_ETENDUS.has(c.type ?? '') || Number(c.dim ?? 0) > ETENDUE_MAX_M) {
    return { motif: 'Sujet trop étendu' };
  }
  return {
    lieu: {
      lat: c.lat,
      lng: c.lon,
      nom: nomArticle(page.title),
      origine: 'wikipedia',
      url: `https://fr.wikipedia.org/wiki/${encodeURIComponent(page.title.replace(/ /g, '_'))}`,
    },
  };
}

export function lieuDeLaNotice(notice: Notice | undefined): Verdict {
  if (!notice?.REF) return { motif: 'Notice introuvable' };
  const { lat, lon } = notice.POP_COORDONNEES ?? {};
  if (!valide(lat, lon)) return { motif: 'Notice sans position' };
  const nom = [notice.TICO].flat()[0]?.trim();
  if (!nom) return { motif: 'Notice sans nom' };
  return {
    lieu: {
      lat: lat!,
      lng: lon!,
      nom: majuscule(nom),
      origine: 'merimee',
      url: `https://www.pop.culture.gouv.fr/notice/merimee/${notice.REF}`,
    },
  };
}

/** Le point est-il bien dans la ville ? `centres` : la ville, ou ses homonymes quand son centre est inconnu. */
export function dansLaVille(point: Point, centres: Point[]): boolean {
  return centres.some((c) => distanceKm(point, c) <= ECART_VILLE_MAX_KM);
}

/** Le premier lieu sûr parmi les pistes, sinon le motif de la première. */
export function situer(
  a: ASituer,
  pages: Map<string, PageWiki>,
  notices: Map<string, Notice>,
  centres: Point[],
): Verdict {
  if (centres.length === 0) return { motif: 'Ville non située' };
  let motif: string | null = null;
  for (const url of pistes(a)) {
    const titre = titreArticle(url);
    const v = titre ? lieuDeLaPage(pages.get(titre), a.ville) : lieuDeLaNotice(notices.get(referenceMerimee(url)!));
    if ('lieu' in v && dansLaVille(v.lieu, centres)) return v;
    motif ??= 'lieu' in v ? 'Loin de la ville' : v.motif;
  }
  return { motif: motif ?? 'Source sans position' };
}

/** Réponse de Wikipédia : le titre demandé, après normalisation et redirections. */
export function pagesParTitre(
  titres: string[],
  query: {
    normalized?: { from: string; to: string }[];
    redirects?: { from: string; to: string; tofragment?: string }[];
    pages?: PageWiki[];
  },
): Map<string, PageWiki> {
  const normalise = new Map((query.normalized ?? []).map((n) => [n.from, n.to]));
  const redirige = new Map((query.redirects ?? []).map((r) => [r.from, r]));
  const pages = new Map((query.pages ?? []).map((p) => [p.title, p]));
  const parTitre = new Map<string, PageWiki>();
  for (const titre of titres) {
    let cible = normalise.get(titre) ?? titre;
    let partie = false;
    for (let i = 0; i < 3 && redirige.has(cible); i++) {
      const r = redirige.get(cible)!;
      partie ||= !!r.tofragment;
      cible = r.to;
    }
    // Redirigé vers la section d'un autre article : ses coordonnées ne sont pas les siennes.
    const page = partie ? { title: titre, missing: true } : pages.get(cible);
    if (page) parTitre.set(titre, page);
  }
  return parTitre;
}
