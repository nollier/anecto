// De quelle commune parle-t-on ? Le nom seul ne le dit pas : 1 441 noms sont
// portés par plusieurs communes françaises. Sept « Saint-Paul » en métropole,
// une à La Réunion ; « Le Port » existe en Ariège et à La Réunion, et le
// 20 novembre son lot a raconté les ports de Boulogne, de Calais et d'Anvers.
//
// Le place_id Google désigne une seule ville. On en tire un point, du point
// la commune (table `communes`, code INSEE), et du code INSEE la fiche
// Wikidata : codes postaux, titre exact de l'article Wikipédia, identifiant Q.
//
// Fichier recopié à l'identique dans `generate-anecdote` et `image-anecdote`
// (chaque fonction se déploie seule) ; un test vérifie que les copies le restent.

const WIKIDATA = 'https://www.wikidata.org/w/api.php';
const USER_AGENT = 'Anecto/1.0 (https://github.com/nollier/anecto)';
const TIMEOUT_MS = 12_000;
/** Attente avant le second essai, quand Wikidata n'en demande pas une autre. */
const ATTENTE_MS = 2_000;
const ATTENTE_MAX_MS = 5_000;

/** Au-delà, le lieu Google n'est pas cette commune (Saint-Paul : 8 km du centre officiel). */
const ECART_MAX_KM = 20;

export interface Point {
  lat: number;
  lng: number;
}

export interface LigneCommune extends Point {
  insee: string;
  nom: string;
  departement: string | null;
}

export interface Commune {
  insee: string;
  nom: string;
  /** « Gard », « La Réunion ». */
  territoire: string;
  /** Vrai si une autre commune française porte le même nom. */
  homonyme: boolean;
  codesPostaux: string[];
  titreWikipedia: string | null;
  qid: string | null;
  /** « Saint-Paul (97460, La Réunion) » : ce qu'on écrit dans les prompts. */
  etiquette: string;
}

/** Plusieurs communes portent ce nom et rien ne dit laquelle : on s'arrête. */
export class CommuneAmbigue extends Error {}

const DEPARTEMENTS: Record<string, string> = {
  '01': 'Ain', '02': 'Aisne', '03': 'Allier', '04': 'Alpes-de-Haute-Provence', '05': 'Hautes-Alpes',
  '06': 'Alpes-Maritimes', '07': 'Ardèche', '08': 'Ardennes', '09': 'Ariège', '10': 'Aube',
  '11': 'Aude', '12': 'Aveyron', '13': 'Bouches-du-Rhône', '14': 'Calvados', '15': 'Cantal',
  '16': 'Charente', '17': 'Charente-Maritime', '18': 'Cher', '19': 'Corrèze', '2A': 'Corse-du-Sud',
  '2B': 'Haute-Corse', '21': "Côte-d'Or", '22': "Côtes-d'Armor", '23': 'Creuse', '24': 'Dordogne',
  '25': 'Doubs', '26': 'Drôme', '27': 'Eure', '28': 'Eure-et-Loir', '29': 'Finistère',
  '30': 'Gard', '31': 'Haute-Garonne', '32': 'Gers', '33': 'Gironde', '34': 'Hérault',
  '35': 'Ille-et-Vilaine', '36': 'Indre', '37': 'Indre-et-Loire', '38': 'Isère', '39': 'Jura',
  '40': 'Landes', '41': 'Loir-et-Cher', '42': 'Loire', '43': 'Haute-Loire', '44': 'Loire-Atlantique',
  '45': 'Loiret', '46': 'Lot', '47': 'Lot-et-Garonne', '48': 'Lozère', '49': 'Maine-et-Loire',
  '50': 'Manche', '51': 'Marne', '52': 'Haute-Marne', '53': 'Mayenne', '54': 'Meurthe-et-Moselle',
  '55': 'Meuse', '56': 'Morbihan', '57': 'Moselle', '58': 'Nièvre', '59': 'Nord',
  '60': 'Oise', '61': 'Orne', '62': 'Pas-de-Calais', '63': 'Puy-de-Dôme', '64': 'Pyrénées-Atlantiques',
  '65': 'Hautes-Pyrénées', '66': 'Pyrénées-Orientales', '67': 'Bas-Rhin', '68': 'Haut-Rhin', '69': 'Rhône',
  '70': 'Haute-Saône', '71': 'Saône-et-Loire', '72': 'Sarthe', '73': 'Savoie', '74': 'Haute-Savoie',
  '75': 'Paris', '76': 'Seine-Maritime', '77': 'Seine-et-Marne', '78': 'Yvelines', '79': 'Deux-Sèvres',
  '80': 'Somme', '81': 'Tarn', '82': 'Tarn-et-Garonne', '83': 'Var', '84': 'Vaucluse',
  '85': 'Vendée', '86': 'Vienne', '87': 'Haute-Vienne', '88': 'Vosges', '89': 'Yonne',
  '90': 'Territoire de Belfort', '91': 'Essonne', '92': 'Hauts-de-Seine', '93': 'Seine-Saint-Denis',
  '94': 'Val-de-Marne', '95': "Val-d'Oise",
  '971': 'Guadeloupe', '972': 'Martinique', '973': 'Guyane', '974': 'La Réunion', '976': 'Mayotte',
};

export function nomTerritoire(departement: string | null): string {
  return (departement && DEPARTEMENTS[departement]) || 'France';
}

function distanceKm(a: Point, b: Point): number {
  const r = (x: number) => (x * Math.PI) / 180;
  const h =
    Math.sin(r(b.lat - a.lat) / 2) ** 2 +
    Math.cos(r(a.lat)) * Math.cos(r(b.lat)) * Math.sin(r(b.lng - a.lng) / 2) ** 2;
  return 2 * 6371 * Math.asin(Math.min(1, Math.sqrt(h)));
}

/**
 * Parmi les communes qui portent ce nom, celle où se trouve le point. Null :
 * aucune n'est là (une ville étrangère). Sans point, un nom unique suffit ;
 * un nom partagé lève `CommuneAmbigue`.
 */
export function choisirCommune(memeNom: LigneCommune[], point: Point | null): LigneCommune | null {
  if (memeNom.length === 0) return null;
  if (!point) {
    if (memeNom.length === 1) return memeNom[0];
    throw new CommuneAmbigue(
      `« ${memeNom[0].nom} » désigne ${memeNom.length} communes (${memeNom.map((c) => nomTerritoire(c.departement)).join(', ')}) et sa position est inconnue.`
    );
  }
  const [proche] = [...memeNom].sort((a, b) => distanceKm(a, point) - distanceKm(b, point));
  return distanceKm(proche, point) <= ECART_MAX_KM ? proche : null;
}

/** « 97460 », « 97411, 97460 », ou « 75000 à 75116 » au-delà de six codes. */
export function ecrireCodes(codes: string[]): string {
  const tries = [...new Set(codes)].sort();
  return tries.length > 6 ? `${tries[0]} à ${tries[tries.length - 1]}` : tries.join(', ');
}

export function ecrireEtiquette(nom: string, codes: string[], territoire: string): string {
  return `${nom} (${[ecrireCodes(codes), territoire].filter(Boolean).join(', ')})`;
}

interface FicheWikidata {
  qid: string;
  titreWikipedia: string | null;
  codesPostaux: string[];
}

/** L'attente demandée par `Retry-After` (en secondes), bornée : un lot dispose de 150 s. */
function attenteMs(res: Response | null): number {
  const demande = res?.headers.get('retry-after');
  return demande && /^\d+$/.test(demande) ? Math.min(Number(demande) * 1000, ATTENTE_MAX_MS) : ATTENTE_MS;
}

/**
 * Un appel à Wikidata, avec un second essai si le premier échoue pour une
 * raison passagère : débit limité (429), panne (5xx), réseau, délai dépassé.
 * Le 26 décembre, un seul refus a fait perdre un plan à Saint-Grégoire.
 */
// deno-lint-ignore no-explicit-any
async function wikidata(params: Record<string, string>, fetchImpl: typeof fetch): Promise<any> {
  const url = new URL(WIKIDATA);
  for (const [cle, valeur] of Object.entries({ format: 'json', ...params })) url.searchParams.set(cle, valeur);
  const essayer = () =>
    fetchImpl(url, {
      headers: { 'User-Agent': USER_AGENT, Accept: 'application/json' },
      signal: AbortSignal.timeout(TIMEOUT_MS),
    });

  let res = await essayer().catch(() => null);
  if (!res || res.status === 429 || res.status >= 500) {
    const attente = attenteMs(res);
    await res?.body?.cancel();
    await new Promise((suite) => setTimeout(suite, attente));
    res = await essayer();
  }
  if (!res.ok) throw new Error(`Wikidata ${res.status}`);
  return await res.json();
}

/** La fiche Wikidata de la commune qui porte ce code INSEE (P374). */
export async function ficheParInsee(
  insee: string,
  fetchImpl: typeof fetch = fetch
): Promise<FicheWikidata | null> {
  const recherche = await wikidata(
    { action: 'query', list: 'search', srsearch: `haswbstatement:P374=${insee}`, srlimit: '5' },
    fetchImpl
  );
  // deno-lint-ignore no-explicit-any
  const ids: string[] = (recherche?.query?.search ?? []).map((h: any) => h.title as string);
  if (ids.length === 0) return null;

  const data = await wikidata(
    { action: 'wbgetentities', ids: ids.join('|'), props: 'claims|sitelinks', sitefilter: 'frwiki' },
    fetchImpl
  );
  const valeurs = (qid: string, propriete: string): string[] =>
    (data?.entities?.[qid]?.claims?.[propriete] ?? [])
      // deno-lint-ignore no-explicit-any
      .filter((s: any) => s.rank !== 'deprecated')
      // deno-lint-ignore no-explicit-any
      .map((s: any) => s.mainsnak?.datavalue?.value)
      .filter((v: unknown): v is string => typeof v === 'string');

  const fiches = ids
    .filter((qid) => valeurs(qid, 'P374').includes(insee))
    .map((qid) => ({
      qid,
      titreWikipedia: (data.entities[qid].sitelinks?.frwiki?.title as string | undefined) ?? null,
      codesPostaux: valeurs(qid, 'P281').filter((c) => /^\d{5}$/.test(c)),
    }));
  return fiches.find((f) => f.titreWikipedia) ?? fiches[0] ?? null;
}

export interface Lectures {
  /** Les communes françaises qui portent exactement ce nom. */
  memeNom: (nom: string) => Promise<LigneCommune[]>;
  /** Le centre de la ville, ou null si on ne le connaît pas. */
  centre: (placeId: string) => Promise<Point | null>;
}

/**
 * La commune d'une ville d'Anecto. Null pour une ville absente de la liste
 * française : l'appelant garde alors le nom seul. Une commune dont le nom est
 * partagé et qu'on n'a pas pu situer, ou dont l'article reste inconnu, lève
 * une erreur : mieux vaut pas d'anecdote qu'une anecdote sur une autre ville.
 */
export async function identifierCommune(
  ville: string,
  placeId: string | null,
  lectures: Lectures,
  fetchImpl: typeof fetch = fetch
): Promise<Commune | null> {
  const memeNom = await lectures.memeNom(ville);
  if (memeNom.length === 0) return null;
  const choisie = choisirCommune(memeNom, placeId ? await lectures.centre(placeId) : null);
  if (!choisie) return null;

  const homonyme = memeNom.length > 1;
  let fiche: FicheWikidata | null = null;
  try {
    fiche = await ficheParInsee(choisie.insee, fetchImpl);
  } catch (err) {
    console.error(`Commune ${choisie.insee}`, err instanceof Error ? err.message : err);
  }
  const territoire = nomTerritoire(choisie.departement);
  if (homonyme && !fiche?.titreWikipedia) {
    throw new CommuneAmbigue(`« ${ville} » (${territoire}) a des homonymes et sa fiche Wikidata n'a pas pu être lue.`);
  }
  return {
    insee: choisie.insee,
    nom: ville,
    territoire,
    homonyme,
    codesPostaux: fiche?.codesPostaux ?? [],
    titreWikipedia: fiche?.titreWikipedia ?? null,
    qid: fiche?.qid ?? null,
    etiquette: ecrireEtiquette(ville, fiche?.codesPostaux ?? [], territoire),
  };
}

/** Les lectures réelles : la base, puis Google quand la base ne sait pas. */
export function lecturesBase(
  // deno-lint-ignore no-explicit-any
  supabase: any,
  cleGoogle: string | undefined,
  fetchImpl: typeof fetch = fetch
): Lectures {
  return {
    async memeNom(nom) {
      const { data, error } = await supabase
        .from('communes')
        .select('insee, nom, departement, lat, lng')
        .eq('nom', nom);
      if (error) throw new Error(`Communes illisibles : ${error.message}`);
      return (data ?? []) as LigneCommune[];
    },
    async centre(placeId) {
      const { data } = await supabase.from('villes_geo').select('lat, lng').eq('place_id', placeId).maybeSingle();
      if (typeof data?.lat === 'number' && typeof data?.lng === 'number') return { lat: data.lat, lng: data.lng };
      if (!cleGoogle) return null;
      try {
        const res = await fetchImpl(
          `https://places.googleapis.com/v1/places/${encodeURIComponent(placeId)}?languageCode=fr`,
          {
            headers: { 'X-Goog-Api-Key': cleGoogle, 'X-Goog-FieldMask': 'location' },
            signal: AbortSignal.timeout(TIMEOUT_MS),
          }
        );
        if (!res.ok) {
          console.error('Google détails', res.status);
          return null;
        }
        const p = (await res.json())?.location;
        return typeof p?.latitude === 'number' ? { lat: p.latitude, lng: p.longitude } : null;
      } catch (err) {
        console.error('Google détails', err instanceof Error ? err.message : err);
        return null;
      }
    },
  };
}

const memoire = new Map<string, Promise<Commune | null>>();

/** `identifierCommune`, une seule fois par ville et par instance. Un échec ne se garde pas. */
export function communeDe(ville: string, placeId: string | null, lectures: Lectures): Promise<Commune | null> {
  const cle = `${placeId ?? ''}|${ville}`;
  const connue = memoire.get(cle);
  if (connue) return connue;
  const promesse = identifierCommune(ville, placeId, lectures).then((c) => {
    // Sans fiche, on redemandera : Wikidata limite le débit par moments.
    if (c && !c.qid) memoire.delete(cle);
    return c;
  });
  memoire.set(cle, promesse);
  promesse.catch(() => memoire.delete(cle));
  return promesse;
}
