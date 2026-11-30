// Choix d'une image Wikimedia Commons pour une anecdote.
//
// On ne retient que des licences qui autorisent la réutilisation commerciale
// et les modifications : CC0, CC BY, CC BY-SA, domaine public. Pas de
// CC BY-NC, pas de CC BY-ND, pas de GFDL seule. L'auteur est obligatoire
// dès que la licence l'exige (CC BY, CC BY-SA).
//
// La vignette visée fait 800 px de large et moins de 150 Ko. Si celle de
// 800 px est trop lourde, on descend à 640 puis 480. En dessous, on passe.

/** 150 Ko décimaux. On refuse une vignette qui atteint ce poids. */
export const POIDS_MAX_OCTETS = 150_000;

/** Largeurs demandées à Commons, de la préférée à la plus petite acceptable. */
export const LARGEURS = [800, 640, 480] as const;

export const MIME_OK = new Set(['image/jpeg', 'image/png', 'image/webp']);

/**
 * Licences stockées telles quelles. La contrainte SQL `anecdote_images_licence`
 * et l'affichage dans l'app reconnaissent exactement ces libellés.
 */
export const LICENCES = [
  'CC0',
  'CC0 1.0',
  'CC BY',
  'CC BY 1.0',
  'CC BY 2.0',
  'CC BY 2.5',
  'CC BY 3.0',
  'CC BY 4.0',
  'CC BY-SA',
  'CC BY-SA 1.0',
  'CC BY-SA 2.0',
  'CC BY-SA 2.5',
  'CC BY-SA 3.0',
  'CC BY-SA 4.0',
  'Domaine public',
] as const;

export type Licence = (typeof LICENCES)[number];

const LICENCES_OK = new Set<string>(LICENCES);

export interface ImageProposee {
  url: string;
  largeur: number;
  hauteur: number;
  auteur: string;
  licence: Licence;
  url_source: string;
  texte_alternatif: string;
  statut: 'proposee';
}

export interface InfosVignette {
  thumburl: string;
  thumbwidth: number;
  thumbheight: number;
  descriptionurl: string;
  mime: string;
  artist: string | null;
  licenseShortName: string | null;
  /** Poids de la vignette. Null si le serveur ne l'a pas dit. */
  contentLength: number | null;
}

/**
 * « basilique-saint-michel » + Bordeaux → recherches, monument d'abord.
 * Sans monument, on ne cherche pas la ville seule : ça ramènerait ses
 * armoiries plutôt que le sujet de l'anecdote.
 */
export function requetesLieu(ctx: {
  ville: string;
  monument: string | null;
  titre: string;
}): string[] {
  const ville = ctx.ville.trim();
  const titre = ctx.titre.trim();
  const lieu = ctx.monument?.replace(/-/g, ' ').trim();
  const requetes: string[] = [];
  if (lieu) requetes.push([lieu, ville].filter(Boolean).join(' '));
  const avecTitre = [titre, ville].filter(Boolean).join(' ');
  if (avecTitre && !requetes.includes(avecTitre)) requetes.push(avecTitre);
  return requetes;
}

export function simplifier(texte: string): string {
  return texte
    .normalize('NFD')
    .replace(/[̀-ͯ]/g, '')
    .toLowerCase();
}

/** Les entités dont le libellé ou la description cite la ville passent devant. */
export function trierEntites(
  entites: { id: string; label?: string; description?: string }[],
  ville: string,
): string[] {
  const v = simplifier(ville.trim());
  return [...entites]
    .sort((a, b) => {
      const score = (e: { label?: string; description?: string }) =>
        v && simplifier(`${e.label ?? ''} ${e.description ?? ''}`).includes(v) ? 0 : 1;
      return score(a) - score(b);
    })
    .map((e) => e.id);
}

/** Noms de fichiers de la propriété Wikidata P18 (sans le préfixe File:). */
export function nomsP18(entite: unknown): string[] {
  const claims = (entite as { claims?: { P18?: unknown[] } } | null)?.claims?.P18;
  if (!Array.isArray(claims)) return [];
  const noms: string[] = [];
  for (const claim of claims) {
    const valeur = (claim as { mainsnak?: { datavalue?: { value?: unknown } } })?.mainsnak
      ?.datavalue?.value;
    if (typeof valeur === 'string' && valeur.trim()) noms.push(valeur.trim());
  }
  return noms;
}

/** Première page `imageinfo` d'une réponse MediaWiki, ou null. */
export function lirePageImage(data: unknown): Omit<InfosVignette, 'contentLength'> | null {
  const pages = (data as { query?: { pages?: Record<string, unknown> } } | null)?.query?.pages;
  if (!pages) return null;
  const page = Object.values(pages)[0] as {
    imageinfo?: {
      thumburl?: string;
      thumbwidth?: number;
      thumbheight?: number;
      descriptionurl?: string;
      mime?: string;
      extmetadata?: {
        Artist?: { value?: string };
        LicenseShortName?: { value?: string };
      };
    }[];
  };
  const info = page?.imageinfo?.[0];
  if (!info?.thumburl || !info.descriptionurl) return null;
  const largeur = Number(info.thumbwidth);
  const hauteur = Number(info.thumbheight);
  if (!Number.isFinite(largeur) || !Number.isFinite(hauteur)) return null;
  return {
    thumburl: info.thumburl,
    thumbwidth: largeur,
    thumbheight: hauteur,
    descriptionurl: info.descriptionurl,
    mime: info.mime ?? '',
    artist: info.extmetadata?.Artist?.value ?? null,
    licenseShortName: info.extmetadata?.LicenseShortName?.value ?? null,
  };
}

/**
 * Ramène le libellé Commons à une licence de la liste, ou null.
 * Une double licence ne gêne pas : on garde la première qui convient.
 * NC et ND sont refusés, même collés au reste (« CC-BY-NC-SA-4.0 »).
 */
export function normaliserLicence(brut: string | null | undefined): Licence | null {
  if (!brut || !brut.trim()) return null;
  const morceaux = brut.split(/\s*(?:,|;|\bet\b|\band\b|\bor\b|\bou\b|\+)\s*/i);
  for (const morceau of morceaux) {
    const licence = uneLicence(morceau);
    if (licence) return licence;
  }
  return null;
}

function uneLicence(morceau: string): Licence | null {
  const t = morceau.trim().replace(/\s+/g, ' ');
  if (!t) return null;
  if (/^(public domain|domaine public|pdm)$/i.test(t)) return 'Domaine public';
  if (/^cc[\s-]*0(?:[\s-]*(1\.0))?$/i.test(t)) return /1\.0/.test(t) ? 'CC0 1.0' : 'CC0';
  if (/by[\s-]*nc|by[\s-]*nd|non[\s-]*commercial|no[\s-]*deriv/i.test(t)) return null;
  const m = t.match(/^cc[\s-]*by([\s-]*sa)?(?:[\s-]*((?:[1234]\.0)|2\.5))?$/i);
  if (!m) return null;
  const base = m[1] ? 'CC BY-SA' : 'CC BY';
  const libelle = m[2] ? `${base} ${m[2]}` : base;
  return LICENCES_OK.has(libelle) ? (libelle as Licence) : null;
}

export function licenceReutilisable(brut: string | null | undefined): boolean {
  return normaliserLicence(brut) !== null;
}

/** Retire le HTML que Commons met dans le champ artiste. */
export function auteurLisible(brut: string | null | undefined): string | null {
  if (!brut) return null;
  const texte = brut
    .replace(/<[^>]*>/g, ' ')
    .replace(/&nbsp;/gi, ' ')
    .replace(/&amp;/gi, '&')
    .replace(/&quot;/gi, '"')
    .replace(/&#0*39;|&apos;/gi, "'")
    .replace(/&lt;/gi, '<')
    .replace(/&gt;/gi, '>')
    .replace(/&#(\d+);/g, (_tout, n: string) => {
      const code = Number(n);
      return code > 0 && code < 0x110000 ? String.fromCodePoint(code) : '';
    })
    .replace(/\s+/g, ' ')
    .trim();
  if (!texte) return null;
  if (/^(unknown|unknown author|inconnu|anonymous|anonyme|not specified)$/i.test(texte)) return null;
  return texte.slice(0, 200).trim() || null;
}

export function attributionObligatoire(licence: Licence): boolean {
  return licence.startsWith('CC BY');
}

/** « La flèche tronquée, Bordeaux », tronqué pour tenir dans la colonne. */
export function texteAlternatif(ville: string, titre: string): string {
  const t = titre.trim();
  const v = ville.trim();
  const phrase = v && !simplifier(t).includes(simplifier(v)) ? `${t}, ${v}` : t;
  return phrase.slice(0, 200).trim();
}

/**
 * La plus grande largeur dont le fichier pèse moins de 150 Ko.
 * Un poids inconnu ne passe pas : on ne propose pas une image non pesée.
 */
export function largeurRetenue(mesures: { largeur: number; octets: number | null }[]): number | null {
  let retenue: number | null = null;
  for (const m of mesures) {
    if (m.largeur < 480 || m.largeur > 800) continue;
    if (m.octets == null || m.octets <= 0 || m.octets >= POIDS_MAX_OCTETS) continue;
    if (retenue == null || m.largeur > retenue) retenue = m.largeur;
  }
  return retenue;
}

/** La proposition stockable, ou null si la vignette ne peut pas être montrée. */
export function evaluerCandidat(info: InfosVignette, alt: string): ImageProposee | null {
  if (!MIME_OK.has(info.mime)) return null;
  if (!info.thumburl.startsWith('https://upload.wikimedia.org/wikipedia/commons/')) return null;
  if (!info.descriptionurl.startsWith('https://commons.wikimedia.org/wiki/File:')) return null;
  if (info.thumbwidth < 480 || info.thumbwidth > 800 || info.thumbheight < 200) return null;
  if (info.contentLength == null || info.contentLength <= 0 || info.contentLength >= POIDS_MAX_OCTETS) {
    return null;
  }
  const licence = normaliserLicence(info.licenseShortName);
  if (!licence) return null;
  let auteur = auteurLisible(info.artist);
  if (!auteur) {
    if (attributionObligatoire(licence)) return null;
    auteur = 'auteur inconnu';
  }
  const texte = alt.trim().slice(0, 200);
  if (!texte) return null;
  return {
    url: info.thumburl,
    largeur: info.thumbwidth,
    hauteur: info.thumbheight,
    auteur,
    licence,
    url_source: info.descriptionurl,
    texte_alternatif: texte,
    statut: 'proposee',
  };
}
