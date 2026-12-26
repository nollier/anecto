// Recherche d'une vignette Commons à partir du lieu de l'anecdote.
//
// D'abord Wikidata (propriété P18). La recherche se fait en français, avec
// le libellé accentué suivi de « de [ville] », et l'entité retenue doit être
// dans la ville (P131, ou des coordonnées proches). Un `wikidata_qid` déjà
// connu passe avant cette recherche.
//
// Sans P18 utilisable, un fichier Commons n'est accepté que si son titre ou
// sa description contient le monument et la ville, et si le titre ne désigne
// pas autre chose. Sinon : rien. `fetch` est injecté pour les tests.

import {
  LARGEURS,
  coordonnees,
  entiteDansLaVille,
  evaluerCandidat,
  fichierCorrespond,
  idsP131,
  libelleAccentue,
  libelleCorrespond,
  lirePageImage,
  nomsP18,
  normaliserLicence,
  qidValide,
  requeteLieu,
  simplifier,
  texteAlternatif,
  titreHorsSujet,
  type EntiteWikidata,
  type ImageProposee,
} from './commons.ts';
import type { Commune } from './commune.ts';

const WIKIDATA = 'https://www.wikidata.org/w/api.php';
const COMMONS = 'https://commons.wikimedia.org/w/api.php';

// Wikimedia refuse les clients sans User-Agent identifiable.
const USER_AGENT = 'Anecto/1.0 (https://github.com/nollier/anecto)';
const TIMEOUT_MS = 12_000;

/** Au plus tant de fichiers par source : l'appel reste un outil d'admin. */
const MAX_FICHIERS = 4;

const EXT_OK = /\.(jpe?g|png|webp)$/i;

export interface ContexteImage {
  ville: string;
  /** La commune identifiée. Elle écarte les homonymes (voir commune.ts). */
  commune?: Commune | null;
  titre: string;
  monument: string | null;
  /** Libellé français accentué, sans la ville. Sinon on le cherche dans `textes`. */
  libelle?: string | null;
  /** Q… facultatif. Prioritaire sur la recherche. */
  wikidataQid?: string | null;
  /** Titres de sources, accroche, corps : d'où sortir le libellé accentué. */
  textes?: string[];
}

export async function proposerImage(
  ctx: ContexteImage,
  fetchImpl: typeof fetch = fetch,
): Promise<ImageProposee | null> {
  const alt = texteAlternatif(ctx.ville, ctx.titre);
  if (!alt) return null;

  const libelle =
    ctx.libelle?.trim() ||
    libelleAccentue(ctx.monument, [ctx.titre, ...(ctx.textes ?? [])].filter((t) => t?.trim())) ||
    null;
  const qid = qidValide(ctx.wikidataQid);
  const deja = new Set<string>();

  if (qid || libelle) {
    const p18 = await enSilence(() => fichiersP18({ ville: ctx.ville, commune: ctx.commune, libelle, qid }, fetchImpl));
    const retenue = await premiereValable(p18, deja, alt, fetchImpl, {
      controleCommons: false,
      libelle,
      ville: ctx.ville,
    });
    if (retenue) return retenue;
  }

  // Sans libellé accentué, la recherche Commons partait du slug et ramenait
  // un autre lieu. On ne propose rien.
  if (!libelle) return null;
  const territoire = ctx.commune?.homonyme ? ctx.commune.territoire : null;
  const recherche = await enSilence(() => fichiersCommons(libelle, ctx.ville, territoire, fetchImpl));
  return premiereValable(recherche, deja, alt, fetchImpl, {
    controleCommons: true,
    libelle,
    ville: ctx.ville,
    territoire,
  });
}

async function enSilence(lire: () => Promise<string[]>): Promise<string[]> {
  try {
    return await lire();
  } catch (err) {
    console.error('image-anecdote', err instanceof Error ? err.message : err);
    return [];
  }
}

async function premiereValable(
  noms: string[],
  deja: Set<string>,
  alt: string,
  fetchImpl: typeof fetch,
  opts: { controleCommons: boolean; libelle: string | null; ville: string; territoire?: string | null },
): Promise<ImageProposee | null> {
  for (const nom of noms) {
    const cle = nom.toLowerCase();
    if (deja.has(cle)) continue;
    deja.add(cle);
    try {
      const image = await meilleureVignette(nom, alt, fetchImpl, opts);
      if (image) return image;
    } catch (err) {
      console.error('image-anecdote', nom, err instanceof Error ? err.message : err);
    }
  }
  return null;
}

async function fichiersP18(
  ctx: { ville: string; commune?: Commune | null; libelle: string | null; qid: string | null },
  fetchImpl: typeof fetch,
): Promise<string[]> {
  if (ctx.qid) {
    const entites = await lireEntites([ctx.qid], fetchImpl);
    const entite = entites.get(ctx.qid);
    const noms: string[] = [];
    if (entite) for (const nom of nomsP18(entite)) ajouterFichier(noms, nom);
    return noms.slice(0, MAX_FICHIERS);
  }
  if (!ctx.libelle) return [];

  const data = await appeler(fetchImpl, WIKIDATA, {
    action: 'wbsearchentities',
    search: requeteLieu(ctx.libelle, ctx.ville),
    language: 'fr',
    uselang: 'fr',
    type: 'item',
    limit: '8',
  });
  const trouvailles = (data?.search ?? []) as { id?: string; label?: string; description?: string }[];
  const candidats = trouvailles.filter(
    (e): e is { id: string; label?: string; description?: string } =>
      !!e.id && libelleCorrespond(e.label ?? '', ctx.libelle!),
  );
  if (candidats.length === 0) return [];

  const ville = await resoudreVille(ctx.ville, ctx.commune ?? null, fetchImpl);
  const ids = candidats.map((c) => c.id).slice(0, 4);
  const entites = await lireEntites(ids, fetchImpl);
  if (ville.qid && ville.entite) entites.set(ville.qid, ville.entite);
  await completerParents(entites, fetchImpl);

  const noms: string[] = [];
  for (const id of ids) {
    const entite = entites.get(id);
    if (!entite) continue;
    if (!entiteDansLaVille(entite, ville, entites)) continue;
    for (const nom of nomsP18(entite)) ajouterFichier(noms, nom);
    // Un seul monument : on ne mélange pas son P18 avec celui du suivant.
    if (noms.length > 0) break;
  }
  return noms.slice(0, MAX_FICHIERS);
}

async function fichiersCommons(
  libelle: string,
  ville: string,
  territoire: string | null,
  fetchImpl: typeof fetch,
): Promise<string[]> {
  const data = await appeler(fetchImpl, COMMONS, {
    action: 'query',
    list: 'search',
    srsearch: [requeteLieu(libelle, ville), territoire].filter(Boolean).join(' '),
    srnamespace: '6',
    srlimit: '8',
  });
  const pages = (data?.query?.search ?? []) as { title?: string }[];
  const noms: string[] = [];
  for (const page of pages) {
    const titre = page.title ?? '';
    if (titreHorsSujet(titre, libelle)) continue;
    ajouterFichier(noms, titre);
  }
  return noms.slice(0, MAX_FICHIERS);
}

function ajouterFichier(noms: string[], brut: string) {
  const nom = brut.replace(/^File:/i, '').trim();
  if (!nom || !EXT_OK.test(nom)) return;
  if (noms.some((n) => n.toLowerCase() === nom.toLowerCase())) return;
  noms.push(nom);
}

/**
 * Vignette d'un fichier Commons nommé par une source (l'image de tête d'un
 * article Wikipédia cité). Le fichier vient de la source : pas de contrôle
 * de correspondance par le titre, mais les mêmes règles de licence et de poids.
 */
export function vignetteCommons(
  nom: string,
  alt: string,
  ville: string,
  fetchImpl: typeof fetch = fetch,
): Promise<ImageProposee | null> {
  return meilleureVignette(nom.replace(/^(File|Fichier):/i, '').trim(), alt, fetchImpl, {
    controleCommons: false,
    libelle: null,
    ville,
  });
}

/**
 * 480 px d'abord. Trop lourd : 400, puis 320. Licence refusée, ou fichier
 * qui ne correspond pas au lieu : on ne réessaie pas plus petit.
 */
async function meilleureVignette(
  nom: string,
  alt: string,
  fetchImpl: typeof fetch,
  opts: { controleCommons: boolean; libelle: string | null; ville: string; territoire?: string | null },
): Promise<ImageProposee | null> {
  for (const largeur of LARGEURS) {
    const data = await appeler(fetchImpl, COMMONS, {
      action: 'query',
      titles: `File:${nom}`,
      prop: 'imageinfo',
      iiprop: 'url|mime|extmetadata',
      iiurlwidth: String(largeur),
      redirects: '1',
    });
    const page = lirePageImage(data);
    if (!page) continue;
    const titre = page.titre || nom;
    if (opts.controleCommons) {
      if (!opts.libelle || !fichierCorrespond(titre, page.description, opts.libelle, opts.ville, opts.territoire)) {
        return null;
      }
    }
    if (!normaliserLicence(page.licenseShortName)) return null;
    const octets = await poids(page.thumburl, fetchImpl);
    const candidat = evaluerCandidat({ ...page, contentLength: octets }, alt);
    if (candidat) return candidat;
  }
  return null;
}

async function resoudreVille(
  nom: string,
  commune: Commune | null,
  fetchImpl: typeof fetch,
): Promise<{
  nom: string;
  qid: string | null;
  coords: ReturnType<typeof coordonnees>;
  entite: EntiteWikidata | null;
  homonyme?: boolean;
}> {
  // Trouvée par son code INSEE : pas de recherche par nom, qui rend au hasard
  // l'une des communes homonymes.
  if (commune?.qid) {
    const entite = (await lireEntites([commune.qid], fetchImpl)).get(commune.qid) ?? null;
    return { nom, qid: commune.qid, coords: entite ? coordonnees(entite) : null, entite, homonyme: commune.homonyme };
  }
  const data = await appeler(fetchImpl, WIKIDATA, {
    action: 'wbsearchentities',
    search: nom,
    language: 'fr',
    uselang: 'fr',
    type: 'item',
    limit: '6',
  });
  const hits = (data?.search ?? []) as { id?: string; label?: string; description?: string }[];
  const nomSimple = simplifier(nom.trim());
  const exacts = hits.filter((h) => h.id && simplifier(h.label ?? '') === nomSimple);
  exacts.sort((a, b) => rangVille(a.description) - rangVille(b.description));
  const choisi = exacts[0];
  if (!choisi?.id) return { nom, qid: null, coords: null, entite: null };
  const entites = await lireEntites([choisi.id], fetchImpl);
  const entite = entites.get(choisi.id) ?? null;
  return { nom, qid: choisi.id, coords: entite ? coordonnees(entite) : null, entite };
}

function rangVille(description: string | undefined): number {
  const d = simplifier(description ?? '');
  if (/commune|ville|municipalite/.test(d)) return 0;
  if (/france/.test(d)) return 1;
  return 2;
}

async function completerParents(entites: Map<string, EntiteWikidata>, fetchImpl: typeof fetch) {
  for (let profondeur = 0; profondeur < 4; profondeur++) {
    const manquants: string[] = [];
    for (const entite of entites.values()) {
      for (const id of idsP131(entite)) {
        if (!entites.has(id) && !manquants.includes(id)) manquants.push(id);
      }
    }
    if (manquants.length === 0) return;
    const suite = await lireEntites(manquants.slice(0, 40), fetchImpl);
    for (const [id, entite] of suite) entites.set(id, entite);
  }
}

async function lireEntites(ids: string[], fetchImpl: typeof fetch): Promise<Map<string, EntiteWikidata>> {
  const map = new Map<string, EntiteWikidata>();
  if (ids.length === 0) return map;
  const data = await appeler(fetchImpl, WIKIDATA, {
    action: 'wbgetentities',
    ids: ids.join('|'),
    props: 'claims|labels|descriptions',
    languages: 'fr',
  });
  const entities = (data?.entities ?? {}) as Record<string, EntiteWikidata>;
  for (const [id, entite] of Object.entries(entities)) {
    if (!entite || entite.missing != null) continue;
    map.set(id, { ...entite, id });
  }
  return map;
}

async function poids(url: string, fetchImpl: typeof fetch): Promise<number | null> {
  const init = {
    headers: { 'User-Agent': USER_AGENT },
    signal: AbortSignal.timeout(TIMEOUT_MS),
  };
  const tete = await fetchImpl(url, { ...init, method: 'HEAD' });
  const direct = octets(tete.headers);
  if (direct != null) return direct;
  const tranche = await fetchImpl(url, {
    ...init,
    method: 'GET',
    headers: { ...init.headers, Range: 'bytes=0-0' },
  });
  return octets(tranche.headers);
}

function octets(headers: Headers): number | null {
  const direct = headers.get('content-length');
  if (direct && /^\d+$/.test(direct)) {
    const n = Number(direct);
    // Un GET borné à un octet annonce 1 : ce n'est pas le poids du fichier.
    if (n > 1) return n;
  }
  const total = headers.get('content-range')?.match(/\/(\d+)\s*$/);
  if (!total) return null;
  const n = Number(total[1]);
  return n > 0 ? n : null;
}

async function appeler(
  fetchImpl: typeof fetch,
  base: string,
  params: Record<string, string>,
): Promise<Record<string, any>> {
  const url = new URL(base);
  url.searchParams.set('format', 'json');
  for (const [cle, valeur] of Object.entries(params)) url.searchParams.set(cle, valeur);
  const res = await fetchImpl(url, {
    headers: { 'User-Agent': USER_AGENT, Accept: 'application/json' },
    signal: AbortSignal.timeout(TIMEOUT_MS),
  });
  if (!res.ok) throw new Error(`HTTP ${res.status} ${url.hostname}`);
  return (await res.json()) as Record<string, any>;
}
