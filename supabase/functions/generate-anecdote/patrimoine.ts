// Trois bases de la Plateforme ouverte du patrimoine (POP, ministère de la
// Culture), gratuites et sans clé :
//
//   - Mérimée    : les bâtiments. Dates de construction, commanditaires,
//                  architectes, remaniements, usages successifs ;
//   - Palissy    : les objets. Bannières, bateaux, vitraux, machines, œuvres
//                  du 1 % artistique ;
//   - Muséofile  : les musées de France, avec l'histoire de chacun.
//
// API POPv2, en service depuis l'été 2026. L'ancienne route
// `/search/merimee/_msearch` répond 404 depuis au moins le 17/08 : pendant
// ces semaines, ce fichier rendait un dossier vide et Wikipédia faisait tout.
// Les routes de la v2 ne sont pas documentées ; celle-ci vient du contrat
// ts-rest embarqué dans le site www.pop.culture.gouv.fr :
//
//   GET /search/simple?bases[]=merimee&facets[COM][]=<commune>&text=<mot>&size=<n>
//
// Les tableaux passent en notation crochets : `bases=merimee` est refusé
// (« Expected array »). Plusieurs valeurs d'une même facette se combinent en
// « ou », vingt au plus : au-delà, l'API rejette la requête. La recherche rend
// directement HIST et DESC, sans appel par notice.
//
// Attention au champ HISTORIQUE : dans la v2, c'est le journal des
// modifications de la notice (noms et courriels des agents), pas un texte
// d'histoire. Il ne doit jamais entrer dans un dossier.

import { MIN_CHARS_ARTICLE_SUJET } from './plan.ts';
import { melanger, type SourceDoc, toPlainText } from './sources.ts';

const ENDPOINT = 'https://api.pop.culture.gouv.fr/search/simple';
const NOTICE_URL = 'https://www.pop.culture.gouv.fr/notice/';

const MIN_CHARS = 300;
const MAX_CHARS_PER_DOC = 4000;
const TIMEOUT_MS = 20000;

// Une page de notices sans filtre, qui suffit aux petites communes, puis deux
// pages cherchées par un mot du récit. Mesuré le 26 décembre : Rennes a 5 311
// notices et La Rochelle 2 653, la plupart sans texte. On en lisait 300,
// toujours les mêmes. Prises au hasard, une sur dix au plus raconte quelque
// chose ; cherchées par « vendu » ou « guerre », une sur trois.
const TAILLE_PAGE = 100;
const TAILLE_PAGE_MOT = 50;
const MOTS_PAR_DOSSIER = 2;
const MOTS_RECIT = [
  'architecte',
  'construction',
  'détruit',
  'fondation',
  'guerre',
  'incendie',
  'propriétaire',
  'reconstruction',
  'révolution',
  'vendu',
];
/** Au-delà de vingt valeurs, l'API ne lit plus un tableau et répond en erreur. */
const MAX_NOMS = 20;

/** Une base de POP, et ce qui la distingue des autres. */
export interface BasePop {
  origine: 'merimee' | 'palissy' | 'museo';
  editeur: string;
  /** Champ qui porte la commune. */
  champVille: string;
  champsTexte: string[];
  champsTitre: string[];
  /**
   * Champ ajouté au titre entre parenthèses. « Vierge à l'Enfant » ou « musée
   * des beaux-arts » ne désignent rien seuls, et c'est par leur titre qu'on
   * reconnaît les documents déjà exploités.
   */
  champPrecision?: string;
  filtres?: Record<string, string>;
  /** Notices rendues par dossier. */
  max: number;
  /** Faux quand une page suffit à toutes les villes. */
  parMots: boolean;
}

export const MERIMEE: BasePop = {
  origine: 'merimee',
  editeur: 'Base Mérimée — ministère de la Culture',
  champVille: 'COM',
  champsTexte: ['HIST', 'DESC'],
  champsTitre: ['TICO', 'TITR', 'DENO', 'APPL'],
  max: 8,
  parMots: true,
};

export const PALISSY: BasePop = {
  origine: 'palissy',
  editeur: 'Base Palissy — ministère de la Culture',
  champVille: 'COM',
  champsTexte: ['HIST', 'DESC'],
  champsTitre: ['TICO', 'TITR', 'DENO'],
  champPrecision: 'EDIF',
  // Les notices des Monuments historiques tiennent en une ligne ; celles de
  // l'Inventaire racontent.
  filtres: { ANCIEN_PRODUCTEUR_LABEL: 'Inventaire' },
  max: 4,
  parMots: true,
};

export const MUSEOFILE: BasePop = {
  origine: 'museo',
  editeur: 'Base Muséofile — ministère de la Culture',
  champVille: 'VILLE_M',
  champsTexte: ['HIST'],
  champsTitre: ['NOMOFF', 'NOMUSAGE'],
  champPrecision: 'VILLE_M',
  max: 3,
  // Paris, la ville la mieux dotée, compte 49 musées.
  parMots: false,
};

// deno-lint-ignore no-explicit-any
type Source = Record<string, any>;

function firstString(source: Source, keys: string[]): string {
  for (const key of keys) {
    const value = source[key];
    if (typeof value === 'string' && value.trim()) return value.trim();
    if (Array.isArray(value) && typeof value[0] === 'string' && value[0].trim()) {
      return value[0].trim();
    }
  }
  return '';
}

function simplifier(texte: string): string {
  return texte
    .normalize('NFD')
    .replace(/[̀-ͯ]/g, '')
    .toLowerCase()
    .trim();
}

const ARRONDISSEMENTS: Record<string, number> = { paris: 20, marseille: 16, lyon: 9 };

/**
 * Les noms sous lesquels POP range une commune.
 *
 * L'article passe derrière : « Rochelle (La) » porte 2 651 notices, « La
 * Rochelle » deux. Paris, Lyon et Marseille sont éclatées par arrondissement,
 * avec ou sans majuscule selon la notice.
 */
export function nomsCommune(city: string): string[] {
  const nom = city.trim().replace(/’/g, "'");
  const noms = [nom];

  const article = nom.match(/^(?:(les?|la)\s+|(l'))(.+)$/i);
  if (article) noms.push(`${article[3]} (${article[1] ?? article[2]})`);

  const n = ARRONDISSEMENTS[simplifier(nom)] ?? 0;
  for (let i = 1; i <= n; i++) {
    const rang = i === 1 ? '1er' : `${i}e`;
    noms.push(`${nom} ${rang} Arrondissement`, `${nom} ${rang} arrondissement`);
  }
  return noms;
}

/** La notice porte-t-elle sur cette commune, sous l'un de ses noms ? */
function estDeLaVille(source: Source, base: BasePop, noms: Set<string>): boolean {
  const valeur = source[base.champVille];
  return (Array.isArray(valeur) ? valeur : [valeur]).some(
    (c) => typeof c === 'string' && noms.has(simplifier(c))
  );
}

/** Département d'un code INSEE : trois caractères outre-mer (974, 987), deux ailleurs, Corse comprise (2A, 2B). */
export function departementInsee(insee: string): string {
  return /^9[78]/.test(insee) ? insee.slice(0, 3) : insee.slice(0, 2);
}

/** Département d'un code postal. La Corse partage le 20 : 2A jusqu'à 20199, 2B ensuite. */
function departementPostal(cp: string): string {
  if (cp.startsWith('20')) return cp < '20200' ? '2A' : '2B';
  return departementInsee(cp);
}

/**
 * Département d'une notice, lu dans le code INSEE (« 42207 » → « 42 »). À
 * défaut, le champ DPT : les bateaux de Palissy n'ont que lui. Muséofile y
 * écrit le nom du département : c'est son code postal qui parle.
 */
function departements(source: Source): string[] {
  const cp = firstString(source, ['CP_M']);
  if (cp) return [departementPostal(cp)];

  let insee: unknown = source.INSEE;
  if (typeof insee === 'string' && insee.trim().startsWith('[')) {
    try {
      insee = JSON.parse(insee);
    } catch {
      // Laissé tel quel : le code est alors lu comme une chaîne simple.
    }
  }
  const codes = (Array.isArray(insee) ? insee : [insee]).filter(
    (c): c is string => typeof c === 'string' && c.length >= 2
  );
  if (codes.length === 0) {
    // Plusieurs départements sur une seule notice (un pont, un canal) ne
    // disent pas que le nom de la commune est ambigu.
    const dpt = Array.isArray(source.DPT) ? source.DPT : [source.DPT];
    return dpt.length === 1 && typeof dpt[0] === 'string' && dpt[0].trim() ? [dpt[0].trim()] : [];
  }
  return codes.map(departementInsee);
}

/**
 * Les notices exploitables pour cette commune. Fonction pure : elle se teste
 * sous Node.
 *
 * Jusqu'au 9 octobre, on gardait les huit plus longues : toujours les mêmes.
 * À Lille, la notice du CHR revenait à chaque plan, et à chaque plan son
 * sujet était écarté comme doublon de « La cité hospitalière en étoile »,
 * sourcée sur une autre notice du même hôpital. Désormais on tire au hasard,
 * d'abord parmi les notices assez longues pour porter un récit (le plan
 * écarte les autres), puis parmi le reste.
 *
 * `facets[COM]` filtre sur le nom seul, et Saint-Paul existe dans une dizaine
 * de départements. Quand celui de la ville est connu, seules ses notices sont
 * gardées. Sinon, une commune ambiguë rend une liste vide : mieux vaut pas de
 * notice qu'une chapelle de Saint-Paul (Oise) dans une anecdote sur Saint-Paul
 * de La Réunion.
 */
export function selectionnerNotices(
  sources: Source[],
  city: string,
  exclure: string[] = [],
  {
    base = MERIMEE,
    max = base.max,
    departement = null,
    hasard = Math.random,
  }: { base?: BasePop; max?: number; departement?: string | null; hasard?: () => number } = {}
): SourceDoc[] {
  let deLaVille = noticesDeLaVille(sources, city, base);
  if (departement) deLaVille = deLaVille.filter((s) => departements(s).includes(departement));
  else if (estAmbigue(deLaVille, city, base)) return [];

  const dejaVus = new Set(exclure.map(simplifier));
  const docs: SourceDoc[] = [];

  for (const source of deLaVille) {
    const texte = toPlainText(
      base.champsTexte
        .map((champ) => firstString(source, [champ]))
        .filter(Boolean)
        .join('\n\n')
    );
    if (texte.length < MIN_CHARS) continue;

    const ref = firstString(source, ['REF']);
    const titre = titreNotice(source, base) || `Notice ${ref}`;
    if (dejaVus.has(simplifier(titre))) continue;

    docs.push({
      origine: base.origine,
      title: titre,
      url: `${NOTICE_URL}${base.origine}/${encodeURIComponent(ref)}`,
      editeur: base.editeur,
      extract: texte.slice(0, MAX_CHARS_PER_DOC),
    });
  }

  const portent = (d: SourceDoc) => d.extract.length >= MIN_CHARS_ARTICLE_SUJET;
  return [...melanger(docs.filter(portent), hasard), ...melanger(docs.filter((d) => !portent(d)), hasard)].slice(
    0,
    max
  );
}

function noticesDeLaVille(sources: Source[], city: string, base: BasePop): Source[] {
  const noms = new Set(nomsCommune(city).map(simplifier));
  return sources.filter((s) => estDeLaVille(s, base, noms));
}

function estAmbigue(deLaVille: Source[], city: string, base: BasePop): boolean {
  const dpts = new Set(deLaVille.flatMap(departements));
  if (dpts.size <= 1) return false;
  console.error(
    `${base.editeur} : « ${city} » existe dans plusieurs départements (${[...dpts].join(', ')}), notices écartées.`
  );
  return true;
}

function titreNotice(source: Source, base: BasePop): string {
  const titre = firstString(source, base.champsTitre);
  const precision = base.champPrecision ? firstString(source, [base.champPrecision]) : '';
  if (!titre || !precision || simplifier(titre).includes(simplifier(precision))) return titre;
  return `${titre} (${precision})`;
}

/** Une page de notices, ou null si l'API ne répond pas. */
async function lirePage(
  base: BasePop,
  noms: string[],
  taille: number,
  signal: AbortSignal,
  mot?: string
): Promise<Source[] | null> {
  const params = new URLSearchParams();
  params.append('bases[]', base.origine);
  for (const nom of noms) params.append(`facets[${base.champVille}][]`, nom);
  for (const [champ, valeur] of Object.entries(base.filtres ?? {})) params.append(`facets[${champ}][]`, valeur);
  if (mot) params.append('text', mot);
  params.append('size', String(taille));

  try {
    const res = await fetch(`${ENDPOINT}?${params}`, {
      headers: { Accept: 'application/json' },
      signal,
    });
    if (!res.ok) {
      console.error(base.editeur, res.status, (await res.text()).slice(0, 300));
      return null;
    }
    // deno-lint-ignore no-explicit-any
    const hits: any = ((await res.json()) as any)?.hits;
    return (Array.isArray(hits) ? hits : [])
      .map((hit) => hit?._source)
      .filter((s): s is Source => !!s && typeof s === 'object');
  } catch (err) {
    console.error(`${base.editeur} injoignable`, err);
    return null;
  }
}

/**
 * Les notices d'une base pour cette commune, ou null si elle ne répond pas.
 *
 * Une page après l'autre : une rafale de requêtes vaut un refus du pare-feu
 * du ministère (403 « Requête bloquée »). Une page de mot qui échoue n'emporte
 * pas ce qui est déjà lu.
 */
async function interroger(base: BasePop, city: string, hasard: () => number): Promise<Source[] | null> {
  // Mélangés, pour que les trente-trois noms de Marseille passent tous à leur tour.
  const noms = melanger(nomsCommune(city), hasard).slice(0, MAX_NOMS);
  const signal = AbortSignal.timeout(TIMEOUT_MS);

  const notices = await lirePage(base, noms, TAILLE_PAGE, signal);
  if (!notices) return null;

  // Page incomplète : la commune y tient tout entière.
  if (base.parMots && notices.length >= TAILLE_PAGE) {
    for (const mot of melanger([...MOTS_RECIT], hasard).slice(0, MOTS_PAR_DOSSIER)) {
      notices.push(...((await lirePage(base, noms, TAILLE_PAGE_MOT, signal, mot)) ?? []));
    }
  }
  // Une notice peut revenir dans plusieurs pages.
  return [...new Map(notices.map((s) => [firstString(s, ['REF']), s])).values()];
}

/**
 * Les notices des trois bases pour cette commune.
 *
 * Sans département, Mérimée tranche l'homonymie pour les deux autres : elle
 * couvre presque toutes les communes, alors qu'un seul des Saint-Paul de
 * France a un musée, et ce n'est pas forcément le bon. Si elle ne répond pas,
 * on ne sait pas : rien plutôt qu'un objet d'une autre ville.
 *
 * @param departement code du département de la ville, ou null s'il est inconnu ;
 * @param exclure titres de notices déjà exploitées : comme pour Wikipédia,
 *                c'est ce qui fait tourner le dossier d'un lot à l'autre.
 */
export async function fetchNoticesPop(
  city: string,
  departement: string | null,
  exclure: string[] = [],
  hasard: () => number = Math.random
): Promise<SourceDoc[]> {
  const bases = [MERIMEE, PALISSY, MUSEOFILE];
  const reponses = await Promise.all(bases.map((base) => interroger(base, city, hasard)));

  const merimee = reponses[0];
  if (!departement && (!merimee || estAmbigue(noticesDeLaVille(merimee, city, MERIMEE), city, MERIMEE))) return [];

  return bases.flatMap((base, i) =>
    selectionnerNotices(reponses[i] ?? [], city, exclure, { base, departement, hasard })
  );
}

// Assez pour retrouver une notice citée avant que son texte ne soit gardé
// avec le sujet (`sujets_anecdote`, 7 octobre).
const TAILLE_RELECTURE = 300;

/** Toutes les notices Mérimée lisibles d'une commune, pour relire une source citée. */
export async function relireNoticesMerimee(city: string, departement: string | null): Promise<SourceDoc[]> {
  const noms = nomsCommune(city).slice(0, MAX_NOMS);
  const sources = await lirePage(MERIMEE, noms, TAILLE_RELECTURE, AbortSignal.timeout(TIMEOUT_MS));
  return selectionnerNotices(sources ?? [], city, [], { max: Infinity, departement });
}
