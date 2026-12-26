// Choix d'une image Wikimedia Commons pour une anecdote.
//
// On ne retient que des licences qui autorisent la réutilisation commerciale
// et les modifications : CC0, CC BY, CC BY-SA, domaine public. Pas de
// CC BY-NC, pas de CC BY-ND, pas de GFDL seule.
//
// La vignette visée fait 480 px de large et moins de 150 Ko. Si celle de
// 480 px est trop lourde, on descend à 400 puis 320. On ne demande pas plus
// large : une vignette plus grande dépasse souvent le poids, et l'écran n'en
// a pas besoin.
//
// Sans candidat fiable, pas d'image. Le doute ne se tranche pas au hasard.

/** 150 Ko décimaux. On refuse une vignette qui atteint ce poids. */
export const POIDS_MAX_OCTETS = 150_000;

/** Largeurs demandées à Commons, de la préférée à la plus petite acceptable. */
export const LARGEURS = [480, 400, 320] as const;

/** En dessous, la vignette est trop petite pour le cadre. */
export const HAUTEUR_MIN = 160;

/**
 * Un monument dont les coordonnées sont à plus de 20 km du centre de la
 * ville n'est pas « dans la ville ». Assez large pour une commune, trop
 * court pour la ville d'à côté.
 */
export const RAYON_VILLE_KM = 20;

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

export type StatutProposition = 'proposee' | 'a_verifier';

export type TypeVue = 'epoque' | 'actuel' | 'inconnu';

const LICENCES_OK = new Set<string>(LICENCES);

const QID = /^Q[1-9][0-9]*$/;

/** Mots que le slug omet souvent, et qui ne distinguent pas un monument. */
const MOTS_OUTILS = new Set([
  'de', 'du', 'des', 'd', 'la', 'le', 'les', 'l', 'au', 'aux', 'et', 'a', 'en', 'sur', 'dans',
]);

/**
 * Un titre qui porte un de ces mots, alors que le monument n'est pas cet
 * objet, désigne autre chose : la station de tram de l'hôtel de ville, le
 * cadran de la cathédrale, l'hôtel qui a pris le nom du monument.
 */
const AUTRE_SUJET = [
  'hotel',
  'restaurant',
  'brasserie',
  'station',
  'tram',
  'tramway',
  'arret',
  'gare',
  'cadran',
  'sundial',
  'cathedrale',
  'cathedral',
  'basilique',
  'eglise',
  'church',
  'chapelle',
  'abbaye',
  'beffroi',
  'chateau',
  'palais',
  'pont',
  'musee',
  'horloge',
  'clock',
];

const MARQUES_APPAREIL =
  /\b(casio|canon|nikon|sony|fujifilm|fuji|olympus|panasonic|lumix|leica|gopro|iphone|ipad|samsung|huawei|xiaomi|pixel|kodak|pentax|ricoh|sigma|hasselblad|dji)\b/i;

const HOTES_VIGNETTE = new Set(['upload.wikimedia.org', 'thumb.wikimedia.org']);

export interface ImageProposee {
  url: string;
  largeur: number;
  hauteur: number;
  auteur: string;
  licence: Licence;
  url_source: string;
  texte_alternatif: string;
  /**
   * `proposee` : un humain peut publier. `a_verifier` : le fichier est
   * plausible mais le crédit Commons est inexploitable. Jamais `publiee`.
   */
  statut: StatutProposition;
  /** Toujours vide ici : une légende d'époque ou d'état actuel s'écrit à la main. */
  legende: null;
  /** Toujours `inconnu` : on ne devine pas si la vue est d'époque ou actuelle. */
  type_vue: 'inconnu';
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
  /** Titre du fichier, sans le préfixe File:. */
  titre: string;
  /** Description Commons, HTML retiré. */
  description: string;
}

export interface Coordonnees {
  latitude: number;
  longitude: number;
}

export interface EntiteWikidata {
  id?: string;
  labels?: { fr?: { value?: string } };
  descriptions?: { fr?: { value?: string } };
  claims?: Record<string, unknown[] | undefined>;
  missing?: string;
}

export function simplifier(texte: string): string {
  return texte
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase();
}

export function qidValide(valeur: string | null | undefined): string | null {
  if (!valeur) return null;
  const t = valeur.trim();
  return QID.test(t) ? t : null;
}

/**
 * « Hôtel de ville » + Bordeaux → « Hôtel de ville de Bordeaux ».
 * Si le libellé porte déjà la ville, on ne la répète pas.
 */
export function requeteLieu(libelle: string, ville: string): string {
  const l = libelle.trim().replace(/\s+/g, ' ');
  const v = ville.trim().replace(/\s+/g, ' ');
  const fin = simplifier(l);
  const vs = simplifier(v);
  if (!v) return l;
  if (fin === vs || fin.endsWith(` de ${vs}`) || fin.endsWith(` d'${vs}`)) return l;
  return `${l} de ${v}`;
}

/**
 * Retrouve le libellé accentué dans les textes de l'anecdote.
 * Le slug `hotel-de-ville` redevient « Hôtel de ville », pas « hotel de ville ».
 * Les mots outils que le slug a omis (« de », « la ») sont repris s'ils sont
 * dans le texte, entre les mots du slug.
 */
export function libelleAccentue(slug: string | null | undefined, textes: string[]): string | null {
  if (!slug?.trim()) return null;
  const voulu = slugifier(slug).split('-').filter(Boolean);
  if (voulu.length === 0) return null;
  for (const texte of textes) {
    const trouve = fenetre(texte, voulu);
    if (trouve) return trouve;
  }
  return null;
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

export function labelFr(entite: EntiteWikidata | null | undefined): string {
  return entite?.labels?.fr?.value?.trim() ?? '';
}

/** Le libellé Wikidata est bien ce monument, pas la station ou l'hôtel homonyme. */
export function libelleCorrespond(label: string, libelle: string): boolean {
  const mots = motsDistinctifs(libelle);
  if (!contientDansLOrdre(label, mots)) return false;
  if (titreHorsSujet(label, libelle)) return false;
  return true;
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

/** Entités « situé dans » (P131). */
export function idsP131(entite: unknown): string[] {
  const claims = (entite as { claims?: { P131?: unknown[] } } | null)?.claims?.P131;
  if (!Array.isArray(claims)) return [];
  const ids: string[] = [];
  for (const claim of claims) {
    const id = (claim as { mainsnak?: { datavalue?: { value?: { id?: unknown } } } })?.mainsnak
      ?.datavalue?.value?.id;
    if (typeof id === 'string' && QID.test(id)) ids.push(id);
  }
  return ids;
}

/** Coordonnées P625, ou null. */
export function coordonnees(entite: unknown): Coordonnees | null {
  const claims = (entite as { claims?: { P625?: unknown[] } } | null)?.claims?.P625;
  if (!Array.isArray(claims)) return null;
  for (const claim of claims) {
    const valeur = (claim as {
      mainsnak?: { datavalue?: { value?: { latitude?: unknown; longitude?: unknown } } };
    })?.mainsnak?.datavalue?.value;
    const latitude = valeur?.latitude;
    const longitude = valeur?.longitude;
    if (typeof latitude === 'number' && typeof longitude === 'number') {
      if (Number.isFinite(latitude) && Number.isFinite(longitude)) return { latitude, longitude };
    }
  }
  return null;
}

export function distanceKm(a: Coordonnees, b: Coordonnees): number {
  const R = 6371;
  const dLat = ((b.latitude - a.latitude) * Math.PI) / 180;
  const dLon = ((b.longitude - a.longitude) * Math.PI) / 180;
  const lat1 = (a.latitude * Math.PI) / 180;
  const lat2 = (b.latitude * Math.PI) / 180;
  const h =
    Math.sin(dLat / 2) ** 2 + Math.cos(lat1) * Math.cos(lat2) * Math.sin(dLon / 2) ** 2;
  return 2 * R * Math.asin(Math.min(1, Math.sqrt(h)));
}

/**
 * Vrai si l'entité est dans la ville : un maillon P131 est la ville (ou porte
 * son nom), ou les coordonnées sont à moins de 20 km. Ni l'un ni l'autre :
 * on ne retient pas l'entité.
 */
export function entiteDansLaVille(
  entite: EntiteWikidata,
  ville: { nom: string; qid: string | null; coords: Coordonnees | null; homonyme?: boolean },
  parents: Map<string, EntiteWikidata>,
): boolean {
  // Une commune homonyme ne se reconnaît pas à son nom, seulement à son
  // identifiant ou à sa position.
  const nomVille = ville.homonyme ? '' : simplifier(ville.nom.trim());
  const vus = new Set<string>();
  const pile = [...idsP131(entite)];
  let garde = 0;
  while (pile.length > 0 && garde < 16) {
    const id = pile.shift()!;
    if (vus.has(id)) continue;
    vus.add(id);
    garde++;
    if (ville.qid && id === ville.qid) return true;
    const parent = parents.get(id);
    if (!parent) continue;
    if (nomVille && simplifier(labelFr(parent)) === nomVille) return true;
    for (const suivant of idsP131(parent)) pile.push(suivant);
  }
  const ici = coordonnees(entite);
  if (ici && ville.coords && distanceKm(ici, ville.coords) <= RAYON_VILLE_KM) return true;
  return false;
}

/** Première page `imageinfo` d'une réponse MediaWiki, ou null. */
export function lirePageImage(data: unknown): Omit<InfosVignette, 'contentLength'> | null {
  const pages = (data as { query?: { pages?: Record<string, unknown> } } | null)?.query?.pages;
  if (!pages) return null;
  const page = Object.values(pages)[0] as {
    title?: string;
    imageinfo?: {
      thumburl?: string;
      thumbwidth?: number;
      thumbheight?: number;
      descriptionurl?: string;
      mime?: string;
      extmetadata?: {
        Artist?: { value?: string };
        LicenseShortName?: { value?: string };
        ImageDescription?: { value?: string };
        ObjectName?: { value?: string };
      };
    }[];
  };
  const info = page?.imageinfo?.[0];
  if (!info?.thumburl || !info.descriptionurl) return null;
  const largeur = Number(info.thumbwidth);
  const hauteur = Number(info.thumbheight);
  if (!Number.isFinite(largeur) || !Number.isFinite(hauteur)) return null;
  const description = [info.extmetadata?.ObjectName?.value, info.extmetadata?.ImageDescription?.value]
    .map((v) => auteurLisible(v) ?? '')
    .filter(Boolean)
    .join(' ');
  return {
    thumburl: info.thumburl,
    thumbwidth: largeur,
    thumbheight: hauteur,
    descriptionurl: info.descriptionurl,
    mime: info.mime ?? '',
    artist: info.extmetadata?.Artist?.value ?? null,
    licenseShortName: info.extmetadata?.LicenseShortName?.value ?? null,
    titre: titreFichier(page.title ?? ''),
    description,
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

/**
 * Faux quand le champ Artist, une fois le HTML retiré, n'est pas un auteur :
 * marque d'appareil, licence mélangée, métadonnées Exif. On n'en extrait pas
 * un nom.
 */
export function auteurExploitable(brut: string | null | undefined): boolean {
  const texte = auteurLisible(brut);
  if (!texte) return false;
  if (/image details/i.test(texte)) return false;
  if (MARQUES_APPAREIL.test(texte)) return false;
  if (/\bcc[\s-]*by\b/i.test(texte) || /\bcc[\s-]*0\b/i.test(texte)) return false;
  if (/domaine public|public domain/i.test(texte)) return false;
  if (/\bexif\b/i.test(texte)) return false;
  return true;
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
 * 480 px si le fichier pèse moins de 150 Ko, sinon 400, sinon 320.
 * Une largeur hors de cette liste, ou un poids inconnu, ne passe pas.
 */
export function largeurRetenue(mesures: { largeur: number; octets: number | null }[]): number | null {
  for (const souhaitee of LARGEURS) {
    const m = mesures.find((x) => x.largeur === souhaitee);
    if (!m || m.octets == null || m.octets <= 0 || m.octets >= POIDS_MAX_OCTETS) continue;
    return m.largeur;
  }
  return null;
}

/** https, et l'hôte est exactement upload.wikimedia.org ou thumb.wikimedia.org. */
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

/** Page du fichier sur Commons, pas la vignette. */
export function pageFichierCommons(url: string): boolean {
  try {
    const u = new URL(url);
    if (u.protocol !== 'https:') return false;
    if (u.username || u.password) return false;
    if (u.hostname !== 'commons.wikimedia.org') return false;
    return u.pathname.startsWith('/wiki/File:');
  } catch {
    return false;
  }
}

/**
 * Le titre désigne un autre objet que le monument (station, tram, hôtel,
 * restaurant, cadran, « vue depuis »…). Si le monument est lui-même cet
 * objet, le mot ne l'exclut pas.
 */
export function titreHorsSujet(titre: string, libelle: string): boolean {
  const t = pourMotifs(titre);
  if (/\bvue depuis\b/.test(t) || /\bvu depuis\b/.test(t) || /\bview from\b/.test(t)) return true;
  const connus = new Set(motsDistinctifs(libelle));
  for (const mot of AUTRE_SUJET) {
    if (connus.has(mot)) continue;
    const re = new RegExp(`\\b${mot}s?\\b`);
    if (re.test(t)) return true;
  }
  return false;
}

/**
 * Fichier Commons hors P18 : le titre ou la description contient le monument
 * et la ville, et le titre ne désigne pas autre chose. Sinon, on passe.
 * `territoire` : pour une ville homonyme, le département ou l'île doit aussi
 * figurer dans le titre ou la description.
 */
export function fichierCorrespond(
  titre: string,
  description: string | null | undefined,
  libelle: string,
  ville: string,
  territoire?: string | null,
): boolean {
  if (!libelle.trim() || !ville.trim()) return false;
  if (titreHorsSujet(titre, libelle)) return false;
  const mots = motsDistinctifs(libelle);
  if (mots.length === 0) return false;
  if (territoire) {
    // « La Réunion » s'écrit « Réunion Island » dans une description anglaise.
    const nom = tokensSimples(territoire.replace(/^La /, ''));
    if (!contientDansLOrdre(`${titre} ${description ?? ''}`, nom)) return false;
  }
  return [titre, description ?? ''].some(
    (champ) => contientDansLOrdre(champ, mots) && contientDansLOrdre(champ, tokensSimples(ville)),
  );
}

/**
 * La publication reste manuelle. Même si un appelant passait `publiee`,
 * on n'enregistre que `proposee` ou `a_verifier`.
 */
export function statutAEnregistrer(statut: string): StatutProposition {
  return statut === 'a_verifier' ? 'a_verifier' : 'proposee';
}

/** La proposition stockable, ou null si la vignette ne peut pas être montrée. */
export function evaluerCandidat(info: InfosVignette, alt: string): ImageProposee | null {
  if (!MIME_OK.has(info.mime)) return null;
  if (!urlVignetteAutorisee(info.thumburl)) return null;
  if (!pageFichierCommons(info.descriptionurl)) return null;
  const largeurMin = LARGEURS[LARGEURS.length - 1];
  const largeurMax = LARGEURS[0];
  if (info.thumbwidth < largeurMin || info.thumbwidth > largeurMax || info.thumbheight < HAUTEUR_MIN) {
    return null;
  }
  if (info.contentLength == null || info.contentLength <= 0 || info.contentLength >= POIDS_MAX_OCTETS) {
    return null;
  }
  const licence = normaliserLicence(info.licenseShortName);
  if (!licence) return null;
  const lu = auteurLisible(info.artist);
  let auteur: string;
  let statut: StatutProposition;
  if (lu && auteurExploitable(lu)) {
    auteur = lu;
    statut = 'proposee';
  } else if (lu) {
    // On garde le texte Commons, sans en tirer un nom. Un humain relit.
    auteur = lu;
    statut = 'a_verifier';
  } else if (!attributionObligatoire(licence)) {
    auteur = 'auteur inconnu';
    statut = 'proposee';
  } else {
    return null;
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
    statut,
    legende: null,
    type_vue: 'inconnu',
  };
}

export function motsDistinctifs(libelle: string): string[] {
  return tokensSimples(libelle).filter((m) => !MOTS_OUTILS.has(m));
}

export function contientDansLOrdre(texte: string, mots: string[]): boolean {
  if (mots.length === 0) return false;
  const tokens = tokensSimples(texte);
  let i = 0;
  for (const mot of mots) {
    while (i < tokens.length && tokens[i] !== mot) i++;
    if (i >= tokens.length) return false;
    i++;
  }
  return true;
}

function tokensSimples(texte: string): string[] {
  return pourMotifs(texte).split(' ').filter(Boolean);
}

function pourMotifs(texte: string): string {
  return simplifier(texte).replace(/[^a-z0-9]+/g, ' ').trim();
}

function slugifier(texte: string): string {
  return pourMotifs(texte).replace(/ /g, '-');
}

function titreFichier(titre: string): string {
  return titre.replace(/^File:/i, '').replace(/_/g, ' ').replace(/\.[a-z0-9]+$/i, '').trim();
}

interface Token {
  affiche: string;
  slug: string;
  index: number;
}

function tokeniser(texte: string): Token[] {
  const out: Token[] = [];
  const re = /[0-9A-Za-zÀ-ÖØ-öø-ÿ]+/g;
  let m: RegExpExecArray | null;
  while ((m = re.exec(texte))) {
    out.push({ affiche: m[0], slug: slugifier(m[0]), index: m.index });
  }
  return out;
}

function fenetre(texte: string, voulu: string[]): string | null {
  const toks = tokeniser(texte);
  const slugOmetOutils = !voulu.some((mot) => MOTS_OUTILS.has(mot));
  for (let i = 0; i < toks.length; i++) {
    if (toks[i].slug !== voulu[0]) continue;
    const pris = [toks[i]];
    let k = 1;
    let j = i + 1;
    while (k < voulu.length && j < toks.length) {
      if (toks[j].slug === voulu[k]) {
        pris.push(toks[j]);
        k++;
        j++;
        continue;
      }
      if (slugOmetOutils && MOTS_OUTILS.has(toks[j].slug)) {
        pris.push(toks[j]);
        j++;
        continue;
      }
      break;
    }
    if (k === voulu.length) {
      const debut = pris[0].index;
      const fin = pris[pris.length - 1];
      const brut = texte.slice(debut, fin.index + fin.affiche.length).replace(/\s+/g, ' ').trim();
      return formaterLibelle(brut);
    }
  }
  return null;
}

function formaterLibelle(phrase: string): string {
  const mots = phrase.split(' ');
  return mots
    .map((m, i) => {
      if (i === 0) return m.charAt(0).toLocaleUpperCase('fr-FR') + m.slice(1);
      if (MOTS_OUTILS.has(slugifier(m))) return m.toLowerCase();
      return m;
    })
    .join(' ');
}
