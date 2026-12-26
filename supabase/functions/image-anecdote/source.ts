// Image de secours : celle de la source citée par l'anecdote.
//
// Ne sert que lorsque la recherche Commons (recherche.ts) n'a rien trouvé.
// On parcourt les sources de l'anecdote dans l'ordre où elles sont citées :
//
// - Notice Mérimée (POP) : première photo de la notice (champ MEMOIRE).
//   Ces photos sont en droits réservés (« (c) Inventaire général », parfois
//   « ADAGP »). Choix assumé du propriétaire de l'app le 15/12/2026 : on les
//   montre avec leur crédit exact et un lien vers la notice.
// - Article Wikipédia : image de tête de l'article (pageimages), un fichier
//   Commons soumis aux mêmes règles de licence que la recherche principale.
//   Un article qui porte le nom de la ville est ignoré : son image montre la
//   ville, pas le sujet de l'anecdote.
//
// Une image trouvée ici est publiée directement (sauf crédit Commons
// illisible : `a_verifier`). `fetch` est injecté pour les tests.

import { HAUTEUR_MIN, simplifier, type Licence } from './commons.ts';
import { vignetteCommons } from './recherche.ts';

export const API_POP = 'https://api.pop.culture.gouv.fr/notices/merimee/';
/** Hôte des photos POP, celui qu'utilise le site pop.culture.gouv.fr. */
export const HOTE_IMAGES_POP = 'popcorn-prd-perf-assets.s3.gra.io.cloud.ovh.net';
export const NOTICE_POP = 'https://www.pop.culture.gouv.fr/notice/merimee/';
export const LICENCE_POP = 'Droits réservés';

const WIKIPEDIA = 'https://fr.wikipedia.org/w/api.php';
const USER_AGENT = 'Anecto/1.0 (https://github.com/nollier/anecto)';
const TIMEOUT_MS = 12_000;

/** Les photos POP sont des originaux, sans vignette : on borne le poids. */
export const POIDS_MAX_POP = 2_000_000;

const REF_MERIMEE = /^[A-Z]{2}[0-9A-Z]{6,12}$/;

export interface SourceCitee {
  url?: string;
  titre?: string;
  editeur?: string;
}

export interface ImageDeSource {
  url: string;
  largeur: number;
  hauteur: number;
  auteur: string;
  licence: Licence | typeof LICENCE_POP;
  url_source: string;
  texte_alternatif: string;
  statut: 'publiee' | 'a_verifier';
  legende: null;
  type_vue: 'inconnu';
  origine: 'merimee' | 'wikipedia';
}

/** « IA35000153 » depuis l'URL d'une notice Mérimée, ou null. */
export function refMerimee(url: string | undefined): string | null {
  if (!url) return null;
  try {
    const u = new URL(url);
    if (!/^(www\.)?pop\.culture\.gouv\.fr$/.test(u.hostname)) return null;
    const m = u.pathname.match(/^\/notice\/merimee\/([^/]+)\/?$/);
    if (!m) return null;
    const ref = decodeURIComponent(m[1]).toUpperCase();
    return REF_MERIMEE.test(ref) ? ref : null;
  } catch {
    return null;
  }
}

/** Titre d'article depuis une URL fr.wikipedia.org/wiki/…, ou null. */
export function titreWikipedia(url: string | undefined): string | null {
  if (!url) return null;
  try {
    const u = new URL(url);
    if (u.hostname !== 'fr.wikipedia.org') return null;
    const m = u.pathname.match(/^\/wiki\/(.+)$/);
    if (!m) return null;
    return decodeURIComponent(m[1]).replace(/_/g, ' ').trim() || null;
  } catch {
    return null;
  }
}

interface PhotoMemoire {
  url: string;
  copy: string;
  marq: number;
}

/**
 * Photos d'une notice Mérimée (POPv2), de la mieux classée à la suivante.
 * Seules les JPEG et PNG hébergées par POP sont gardées.
 */
export function photosNotice(notice: unknown): PhotoMemoire[] {
  // deno-lint-ignore no-explicit-any
  const n = notice as any;
  const memoire = Array.isArray(n?.MEMOIRE) ? n.MEMOIRE : [];
  const copyNotice = Array.isArray(n?.COPY) ? n.COPY.find((c: unknown) => typeof c === 'string') : null;
  const photos: PhotoMemoire[] = [];
  for (const m of memoire) {
    const chemin = typeof m?.url === 'string' ? m.url.trim().replace(/^\/+/, '') : '';
    if (!chemin || !/\.(jpe?g|png)$/i.test(chemin) || /\.\.|\s/.test(chemin)) continue;
    const copy = typeof m?.copy === 'string' && m.copy.trim() ? m.copy : copyNotice ?? '';
    const marq = Number.parseInt(String(m?.marq ?? ''), 10);
    photos.push({
      url: `https://${HOTE_IMAGES_POP}/${chemin}`,
      copy,
      marq: Number.isFinite(marq) ? marq : Number.MAX_SAFE_INTEGER,
    });
  }
  // Tri stable : à rang égal, l'ordre de la notice.
  return photos.map((p, i) => ({ p, i })).sort((a, b) => a.p.marq - b.p.marq || a.i - b.i).map((x) => x.p);
}

/** « (c) Inventaire général, ADAGP » → « © Inventaire général, ADAGP ». */
export function creditPop(copy: string): string | null {
  const t = copy.replace(/\(c\)/gi, '©').replace(/\s+/g, ' ').trim();
  if (!t) return null;
  return t.slice(0, 200);
}

/** Largeur et hauteur lues dans l'en-tête JPEG ou PNG, ou null. */
export function dimensionsImage(octets: Uint8Array): { largeur: number; hauteur: number; mime: string } | null {
  // PNG : signature puis IHDR.
  if (
    octets.length >= 24 &&
    octets[0] === 0x89 && octets[1] === 0x50 && octets[2] === 0x4e && octets[3] === 0x47
  ) {
    const v = new DataView(octets.buffer, octets.byteOffset, octets.byteLength);
    return { largeur: v.getUint32(16), hauteur: v.getUint32(20), mime: 'image/png' };
  }
  // JPEG : on saute les segments jusqu'à un marqueur SOF.
  if (octets.length < 4 || octets[0] !== 0xff || octets[1] !== 0xd8) return null;
  let i = 2;
  while (i + 9 < octets.length) {
    if (octets[i] !== 0xff) return null;
    const marqueur = octets[i + 1];
    if (marqueur === 0xff) {
      i++;
      continue;
    }
    if (marqueur === 0xd8 || (marqueur >= 0xd0 && marqueur <= 0xd7) || marqueur === 0x01) {
      i += 2;
      continue;
    }
    const longueur = (octets[i + 2] << 8) | octets[i + 3];
    const sof =
      marqueur >= 0xc0 && marqueur <= 0xcf && marqueur !== 0xc4 && marqueur !== 0xc8 && marqueur !== 0xcc;
    if (sof) {
      const hauteur = (octets[i + 5] << 8) | octets[i + 6];
      const largeur = (octets[i + 7] << 8) | octets[i + 8];
      return { largeur, hauteur, mime: 'image/jpeg' };
    }
    if (longueur < 2) return null;
    i += 2 + longueur;
  }
  return null;
}

export async function imageDeLaSource(
  sources: unknown,
  ctx: { ville: string; alt: string },
  fetchImpl: typeof fetch = fetch,
): Promise<ImageDeSource | null> {
  const alt = ctx.alt.trim().slice(0, 200);
  if (!alt || !Array.isArray(sources)) return null;
  for (const brute of sources) {
    if (!brute || typeof brute !== 'object') continue;
    const source = brute as SourceCitee;
    try {
      const ref = refMerimee(source.url);
      if (ref) {
        const image = await photoMerimee(ref, alt, fetchImpl);
        if (image) return image;
        continue;
      }
      const titre = titreWikipedia(source.url);
      // « Saint-Paul (La Réunion) » est l'article de la ville, comme « Colmar ».
      if (titre && simplifier(titre.replace(/\s*\(.*\)$/, '')) !== simplifier(ctx.ville)) {
        const image = await imageWikipedia(titre, alt, ctx.ville, fetchImpl);
        if (image) return image;
      }
    } catch (err) {
      console.error('image-anecdote source', source.url, err instanceof Error ? err.message : err);
    }
  }
  return null;
}

async function photoMerimee(ref: string, alt: string, fetchImpl: typeof fetch): Promise<ImageDeSource | null> {
  const res = await fetchImpl(`${API_POP}${encodeURIComponent(ref)}`, {
    headers: { Accept: 'application/json', 'User-Agent': USER_AGENT },
    signal: AbortSignal.timeout(TIMEOUT_MS),
  });
  if (!res.ok) throw new Error(`HTTP ${res.status} POP ${ref}`);
  const notice = await res.json();
  for (const photo of photosNotice(notice).slice(0, 3)) {
    const auteur = creditPop(photo.copy);
    // Pas de crédit dans la notice : on n'en invente pas, on ne montre rien.
    if (!auteur) continue;
    const mesure = await mesurer(photo.url, fetchImpl);
    if (!mesure) continue;
    return {
      url: photo.url,
      largeur: mesure.largeur,
      hauteur: mesure.hauteur,
      auteur,
      licence: LICENCE_POP,
      url_source: `${NOTICE_POP}${ref}`,
      texte_alternatif: alt,
      statut: 'publiee',
      legende: null,
      type_vue: 'inconnu',
      origine: 'merimee',
    };
  }
  return null;
}

/** Télécharge la photo (bornée en poids) et lit ses dimensions. */
async function mesurer(
  url: string,
  fetchImpl: typeof fetch,
): Promise<{ largeur: number; hauteur: number } | null> {
  const res = await fetchImpl(url, {
    headers: { 'User-Agent': USER_AGENT },
    signal: AbortSignal.timeout(TIMEOUT_MS),
  });
  if (!res.ok) return null;
  const annonce = Number(res.headers.get('content-length') ?? '');
  if (Number.isFinite(annonce) && annonce > POIDS_MAX_POP) return null;
  const octets = new Uint8Array(await res.arrayBuffer());
  if (octets.length === 0 || octets.length > POIDS_MAX_POP) return null;
  const dims = dimensionsImage(octets);
  if (!dims || dims.largeur <= 0 || dims.hauteur < HAUTEUR_MIN) return null;
  return { largeur: dims.largeur, hauteur: dims.hauteur };
}

async function imageWikipedia(
  titre: string,
  alt: string,
  ville: string,
  fetchImpl: typeof fetch,
): Promise<ImageDeSource | null> {
  const url = new URL(WIKIPEDIA);
  for (const [k, v] of Object.entries({
    action: 'query',
    format: 'json',
    prop: 'pageimages',
    piprop: 'name',
    redirects: '1',
    titles: titre,
  })) {
    url.searchParams.set(k, v);
  }
  const res = await fetchImpl(url, {
    headers: { Accept: 'application/json', 'User-Agent': USER_AGENT },
    signal: AbortSignal.timeout(TIMEOUT_MS),
  });
  if (!res.ok) throw new Error(`HTTP ${res.status} Wikipédia`);
  // deno-lint-ignore no-explicit-any
  const data = (await res.json()) as any;
  const pages = Object.values(data?.query?.pages ?? {}) as { pageimage?: string }[];
  const nom = pages.find((p) => typeof p?.pageimage === 'string')?.pageimage;
  if (!nom) return null;
  const image = await vignetteCommons(nom, alt, ville, fetchImpl);
  if (!image) return null;
  return {
    ...image,
    statut: image.statut === 'a_verifier' ? 'a_verifier' : 'publiee',
    origine: 'wikipedia',
  };
}
