import type { PhotoAnecdote } from '../types';

export type { PhotoAnecdote };

/**
 * Affichage de l'image facultative d'une anecdote.
 *
 * L'image ne s'affiche que publiée, créditée, et sous une licence de la
 * liste. Sinon le composant ne rend rien : l'écran reste celui d'aujourd'hui.
 * Le cadre a un ratio fixe (3:2) pour que le chargement ne pousse pas le texte.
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
] as const;

const LICENCES = new Set<string>(LICENCES_AFFICHABLES);

/** Cadre unique : le texte ne saute pas d'une anecdote à l'autre. */
export const RATIO_CADRE = 3 / 2;

export interface RenduImage {
  url: string;
  alt: string;
  credit: string;
  /** Page du fichier sur Commons (`commons.wikimedia.org/wiki/File:…`). */
  urlSource: string;
  /** Légende humaine, ou null. On n'en fabrique pas une à partir de `type_vue`. */
  legende: string | null;
  /** Largeur / hauteur du cadre, pas celles du fichier. */
  ratio: number;
}

const HOTES_VIGNETTE = new Set(['upload.wikimedia.org', 'thumb.wikimedia.org']);

/**
 * Vignette Wikimedia : https, hôte exact. Même règle que
 * `urlVignetteAutorisee` dans la fonction image-anecdote.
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
    return u.hostname === 'commons.wikimedia.org' && u.pathname.startsWith('/wiki/File:');
  } catch {
    return false;
  }
}

export function licenceAffichable(licence: string | null | undefined): boolean {
  return !!licence && LICENCES.has(licence);
}

/** « Photo : Jeanne Dupont, CC BY-SA 4.0, Wikimedia Commons » */
export function formaterCredit(auteur: string, licence: string): string {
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
    credit: formaterCredit(image.auteur.trim(), image.licence),
    urlSource: image.url_source,
    legende,
    ratio: RATIO_CADRE,
  };
}

/**
 * Vrai quand l'historique peut continuer sans image : la migration n'est
 * pas encore appliquée, la table est inconnue du cache PostgREST.
 */
export function tableImagesAbsente(message: string): boolean {
  return /anecdote_images|schema cache/i.test(message);
}
