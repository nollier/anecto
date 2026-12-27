import type { PhotoAnecdote } from '../types';

export type { PhotoAnecdote };

/**
 * Affichage de l'image facultative d'une anecdote.
 *
 * L'image ne s'affiche que publiée, créditée, et sous une licence de la
 * liste. Sinon le composant ne rend rien : l'écran reste celui d'aujourd'hui.
 * La hauteur du cadre est connue avant le chargement : le texte ne bouge pas.
 *
 * `expo-image` n'est pas dans le binaire 1.2.1. On reste sur `Image` de
 * React Native, déjà lié, pour qu'un EAS Update suffise.
 */

/** Même liste que la contrainte SQL `anecdote_images_licence`. */
export const LICENCES_AFFICHABLES = [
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
  // Photo d'une notice Mérimée (POP), montrée avec son crédit exact.
  'Droits réservés',
] as const;

const LICENCES = new Set<string>(LICENCES_AFFICHABLES);

/** Largeur / hauteur du cadre : 4:3, ou carré pour une photo verticale. */
export const RATIO_CADRE = 4 / 3;
export const RATIO_CADRE_VERTICAL = 1;

/** Part de l'écran que la photo ne dépasse pas : le titre doit rester visible. */
const PART_ECRAN = 0.36;
const PART_ECRAN_VERTICAL = 0.46;

/** Où cadrer une photo plus haute que son cadre : 0 en haut, 1 en bas. */
const CADRAGE = 0.4;
/** Une façade ou une tour photographiée debout a son sujet en haut. */
const CADRAGE_VERTICAL = 0.22;

export interface CadrePhoto {
  hauteur: number;
  /** Taille et position de l'image dans le cadre, qui coupe ce qui dépasse. */
  image: { hauteur: number; haut: number };
}

/** Le cadre de la photo en tête, pour un écran donné. */
export function cadrePhoto(
  photo: { largeur: number; hauteur: number },
  ecran: { width: number; height: number },
): CadrePhoto {
  const verticale = photo.hauteur > photo.largeur;
  const hauteur = Math.round(
    Math.min(
      ecran.width / (verticale ? RATIO_CADRE_VERTICAL : RATIO_CADRE),
      ecran.height * (verticale ? PART_ECRAN_VERTICAL : PART_ECRAN),
    ),
  );
  const pleine = Math.round((ecran.width * photo.hauteur) / photo.largeur);
  // Panorama : l'image remplit le cadre et déborde sur les côtés.
  if (pleine <= hauteur) return { hauteur, image: { hauteur, haut: 0 } };
  const haut = Math.round((hauteur - pleine) * (verticale ? CADRAGE_VERTICAL : CADRAGE));
  return { hauteur, image: { hauteur: pleine, haut } };
}

export interface RenduImage {
  url: string;
  alt: string;
  credit: string;
  /** Page du fichier sur Commons, ou notice Mérimée sur pop.culture.gouv.fr. */
  urlSource: string;
  /** Légende humaine, ou null. On n'en fabrique pas une à partir de `type_vue`. */
  legende: string | null;
  /** Dimensions du fichier : elles donnent le cadre (`cadrePhoto`). */
  largeur: number;
  hauteur: number;
}

export const HOTE_IMAGES_POP = 'popcorn-prd-perf-assets.s3.gra.io.cloud.ovh.net';

const HOTES_VIGNETTE = new Set(['upload.wikimedia.org', 'thumb.wikimedia.org', HOTE_IMAGES_POP]);

/**
 * Vignette Wikimedia ou photo POP : https, hôte exact. Même règle que la
 * contrainte SQL `anecdote_images_url_https`.
 */
export function urlVignetteAutorisee(url: string): boolean {
  try {
    const u = new URL(url);
    if (u.protocol !== 'https:') return false;
    if (u.username || u.password) return false;
    if (u.port && u.port !== '443') return false;
    return HOTES_VIGNETTE.has(u.hostname);
  } catch {
    return false;
  }
}

function pageFichier(url: string): boolean {
  try {
    const u = new URL(url);
    if (u.protocol !== 'https:') return false;
    if (u.username || u.password) return false;
    if (u.hostname === 'commons.wikimedia.org') return u.pathname.startsWith('/wiki/File:');
    return noticePop(url);
  } catch {
    return false;
  }
}

function noticePop(url: string): boolean {
  try {
    const u = new URL(url);
    return (
      u.protocol === 'https:' &&
      !u.username &&
      !u.password &&
      u.hostname === 'www.pop.culture.gouv.fr' &&
      /^\/notice\/merimee\/[A-Z0-9]+$/.test(u.pathname)
    );
  } catch {
    return false;
  }
}

export function licenceAffichable(licence: string | null | undefined): boolean {
  return !!licence && LICENCES.has(licence);
}

/**
 * « Photo : Jeanne Dupont, CC BY-SA 4.0, Wikimedia Commons »
 * « Photo : © Inventaire général, ADAGP, base Mérimée (POP) »
 */
export function formaterCredit(auteur: string, licence: string, urlSource = ''): string {
  if (noticePop(urlSource)) return `Photo : ${auteur}, base Mérimée (POP)`;
  return `Photo : ${auteur}, ${licence}, Wikimedia Commons`;
}

/**
 * L'image publiée, ou null. Accepte l'objet renvoyé par `get_daily_anecdote`
 * comme le tableau (ou l'objet) d'une jointure PostgREST.
 */
export function imagePubliee(
  image: PhotoAnecdote | PhotoAnecdote[] | null | undefined,
): PhotoAnecdote | null {
  const ligne = Array.isArray(image) ? image.find((i) => i.statut === 'publiee') : image;
  if (!ligne || ligne.statut !== 'publiee') return null;
  if (!licenceAffichable(ligne.licence)) return null;
  if (!ligne.auteur.trim() || !ligne.texte_alternatif.trim()) return null;
  if (!urlVignetteAutorisee(ligne.url) || !pageFichier(ligne.url_source)) return null;
  if (!(ligne.largeur > 0) || !(ligne.hauteur > 0)) return null;
  return ligne;
}

/**
 * Ce que l'écran doit montrer. Null : pas d'image, le reste de la page
 * ne change pas et aucun cadre vide n'est réservé.
 */
export function renduImage(anecdote: {
  image?: PhotoAnecdote | PhotoAnecdote[] | null;
}): RenduImage | null {
  const image = imagePubliee(anecdote.image);
  if (!image) return null;
  const legende = image.legende?.trim() || null;
  return {
    url: image.url,
    alt: image.texte_alternatif.trim(),
    credit: formaterCredit(image.auteur.trim(), image.licence, image.url_source),
    urlSource: image.url_source,
    legende,
    largeur: image.largeur,
    hauteur: image.hauteur,
  };
}

/**
 * Vrai quand l'historique peut continuer sans image : la migration n'est
 * pas encore appliquée, la table est inconnue du cache PostgREST.
 */
export function tableImagesAbsente(message: string): boolean {
  return /anecdote_images|schema cache/i.test(message);
}
