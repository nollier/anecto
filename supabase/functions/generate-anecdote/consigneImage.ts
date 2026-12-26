// Consigne d'image : ce que GrokBot doit chercher pour illustrer une anecdote.
//
// L'image doit montrer le SUJET de l'anecdote, pas seulement le lieu. Pour
// « Les momies de Saint-Michel », on attend les momies, pas le clocher.
// DeepSeek a le texte final sous les yeux : il décrit l'image attendue.
// Il ne voit pas Commons, donc il ne cite jamais de nom de fichier : il
// décrit, GrokBot cherche et vérifie en regardant l'image.
//
// La consigne n'est jamais envoyée à l'app : elle vit dans
// `consignes_image`, lisible par le seul rôle service.
//
// Module pur (pas de Deno, pas de réseau) : testé sous Node.

export const TYPES_IMAGE = [
  'photo_actuelle',
  'photo_ancienne',
  'carte_postale',
  'gravure',
  'peinture',
  'plan',
  'document',
] as const;

export type TypeImage = (typeof TYPES_IMAGE)[number];

/** Ce que DeepSeek renvoie. */
export interface ReponseConsigne {
  sujet_visuel: string;
  types_acceptes: string[];
  a_eviter: string[];
  recherches: string[];
}

/** Ce qu'on enregistre, une fois la réponse contrôlée. */
export interface ConsigneImage {
  sujet_visuel: string;
  types_acceptes: TypeImage[];
  a_eviter: string[];
  recherches: string[];
  /** Texte complet, prêt à transmettre à GrokBot. */
  consigne: string;
}

export interface AnecdotePourConsigne {
  city: string;
  title: string;
  hook: string | null;
  body: string;
  period: string | null;
  monument: string | null;
}

export const CONSIGNE_SYSTEM = `Tu prépares la recherche d'une image pour illustrer une anecdote d'histoire locale. Un autre assistant cherchera l'image sur Wikimedia Commons à partir de ta consigne, puis la vérifiera en la regardant.

L'image doit montrer ce dont parle l'anecdote, ce que le lecteur s'attend à voir en lisant le titre. Pas le bâtiment le plus proche par défaut.
Exemple : pour « Les momies de Saint-Michel », le sujet visuel est « les momies exposées dans la crypte de l'église Saint-Michel de Bordeaux », pas « la basilique Saint-Michel » ni « le clocher ».
Si l'anecdote parle d'un objet, d'une personne, d'un événement ou d'un document, c'est lui qu'il faut montrer. Le lieu ne compte que s'il est lui-même le sujet.

Règles :
- sujet_visuel : une phrase concrète qui décrit ce que l'image doit montrer, avec le nom exact du lieu, de la ville et de son département ou de son île.
- types_acceptes : les types d'image qui conviennent, parmi photo_actuelle, photo_ancienne, carte_postale, gravure, peinture, plan, document. Pour un sujet disparu ou ancien, privilégie les documents d'époque.
- a_eviter : deux à quatre images trompeuses qu'on risque de trouver à la place (le clocher seul, un homonyme dans une autre ville, un hôtel ou une station qui porte le même nom…).
- recherches : deux à quatre requêtes courtes pour Wikimedia Commons, au moins une en français et une en anglais, avec le nom de la ville. Si la ville a pu être confondue avec une autre du même nom, ajoute le département ou l'île (« Saint-Paul La Réunion »). Jamais le code postal : Commons ne le connaît pas.
- N'invente jamais de nom de fichier ni d'URL : tu ne vois pas Commons.

Réponds uniquement par un objet json de cette forme :
{
  "sujet_visuel": "Les momies exposées debout dans la crypte de l'église Saint-Michel de Bordeaux",
  "types_acceptes": ["carte_postale", "photo_ancienne", "photo_actuelle"],
  "a_eviter": ["le clocher ou la flèche Saint-Michel seuls", "la façade de la basilique", "des momies d'un autre lieu"],
  "recherches": ["momies Saint-Michel Bordeaux", "mummies Saint-Michel Bordeaux", "caveau des momies Bordeaux"]
}`;

export function consignePrompt(a: AnecdotePourConsigne): string {
  return `VILLE : ${a.city}
TITRE : ${a.title}
ACCROCHE : ${a.hook ?? ''}
PÉRIODE : ${a.period ?? 'inconnue'}
LIEU ASSOCIÉ : ${a.monument ?? 'aucun'}

TEXTE :
${a.body}

Prépare la consigne de recherche d'image pour cette anecdote. Réponds en json.`;
}

const LONGUEUR_MAX = 200;

function texte(v: unknown): string {
  return typeof v === 'string' ? v.replace(/\s+/g, ' ').trim().slice(0, LONGUEUR_MAX) : '';
}

function liste(v: unknown, max: number): string[] {
  if (!Array.isArray(v)) return [];
  const vus = new Set<string>();
  const out: string[] = [];
  for (const e of v) {
    const t = texte(e);
    if (!t || /https?:\/\/|\bFile:|\.(jpe?g|png|tiff?|svg)\b/i.test(t)) continue;
    const cle = t.toLowerCase();
    if (vus.has(cle)) continue;
    vus.add(cle);
    out.push(t);
    if (out.length === max) break;
  }
  return out;
}

const LIBELLES: Record<TypeImage, string> = {
  photo_actuelle: 'photo actuelle',
  photo_ancienne: 'photo ancienne',
  carte_postale: 'carte postale ancienne',
  gravure: 'gravure',
  peinture: 'peinture',
  plan: 'plan',
  document: "document d'époque",
};

/** Le texte remis à GrokBot. La règle « rien plutôt qu'une image hors sujet » y est toujours. */
export function redigerConsigne(c: Omit<ConsigneImage, 'consigne'>, city: string, title: string): string {
  const lignes = [
    `Anecdote : « ${title} » (${city}).`,
    `Image à trouver : ${c.sujet_visuel}.`,
    `Types acceptés : ${c.types_acceptes.map((t) => LIBELLES[t]).join(', ')}.`,
  ];
  if (c.a_eviter.length) lignes.push(`À éviter : ${c.a_eviter.join(' ; ')}.`);
  lignes.push(`Recherches suggérées : ${c.recherches.map((r) => `« ${r} »`).join(', ')}.`);
  lignes.push(
    "Vérifie en regardant l'image qu'elle montre bien ce sujet, et que sa licence est CC0, CC BY, CC BY-SA ou domaine public.",
    "Si aucune image ne montre ce sujet, ne propose rien. Pas d'image de repli, pas de vue générale du lieu.",
  );
  return lignes.join('\n');
}

/**
 * Contrôle la réponse de DeepSeek. Null si elle est inexploitable : pas de
 * sujet, ou pas de recherche utilisable.
 */
export function normaliserConsigne(
  r: Partial<ReponseConsigne> | null | undefined,
  a: Pick<AnecdotePourConsigne, 'city' | 'title'>,
): ConsigneImage | null {
  if (!r) return null;
  const sujet_visuel = texte(r.sujet_visuel).replace(/[.\s]+$/, '');
  if (sujet_visuel.length < 10) return null;

  const types = new Set(TYPES_IMAGE as readonly string[]);
  const types_acceptes = liste(r.types_acceptes, TYPES_IMAGE.length)
    .map((t) => t.toLowerCase().replace(/[\s-]+/g, '_'))
    .filter((t): t is TypeImage => types.has(t));
  const recherches = liste(r.recherches, 4);
  if (recherches.length === 0) return null;
  const a_eviter = liste(r.a_eviter, 4);

  const base = {
    sujet_visuel,
    types_acceptes: types_acceptes.length ? types_acceptes : [...TYPES_IMAGE],
    a_eviter,
    recherches,
  };
  return { ...base, consigne: redigerConsigne(base, a.city, a.title) };
}
