// node --experimental-strip-types --test \
//   supabase/functions/generate-anecdote/patrimoine.test.ts

import { test } from 'node:test';
import assert from 'node:assert/strict';
import { departementInsee, fetchNoticesPop, MUSEOFILE, nomsCommune, PALISSY, relireNoticesMerimee, selectionnerNotices } from './patrimoine.ts';
import { sansTitreDouble } from './sources.ts';

const LONG = 'La villa est construite en 1926-28 par Albert Laprade. '.repeat(10);

function notice(ref: string, tico: string, com: string, insee: string, hist = LONG) {
  return {
    REF: ref,
    TICO: tico,
    COM: [com],
    INSEE: `["${insee}"]`,
    HIST: hist,
    DESC: '',
    // Journal des modifications dans la v2 : ne doit jamais sortir.
    HISTORIQUE: '[{"nom": "Agent", "email": "agent@culture.gouv.fr"}]',
  };
}

test('garde les notices de la commune, celles qui portent un récit d’abord', () => {
  const RECIT = LONG.repeat(3); // 1 680 caractères, assez pour un sujet
  const docs = selectionnerNotices(
    [
      notice('PA1', 'Chapelle', 'Bénodet', '29006', LONG),
      notice('PA2', 'Villa le Minaret', 'Bénodet', '29006', RECIT),
      notice('PA3', 'Menhir', 'Bénodet', '29006', 'Trop court.'),
    ],
    'Bénodet'
  );
  assert.deepEqual(
    docs.map((d) => d.title),
    ['Villa le Minaret', 'Chapelle']
  );
  assert.equal(docs[0].url, 'https://www.pop.culture.gouv.fr/notice/merimee/PA2');
  assert.equal(docs[0].origine, 'merimee');
});

test('tire les notices au hasard : le dossier tourne d’un plan à l’autre', () => {
  const sources = Array.from({ length: 20 }, (_, i) => notice(`PA${i}`, `Hôtel ${i}`, 'Lille', '59350'));
  const premier = selectionnerNotices(sources, 'Lille', [], { hasard: () => 0.99 }).map((d) => d.title);
  const second = selectionnerNotices(sources, 'Lille', [], { hasard: () => 0 }).map((d) => d.title);
  assert.equal(premier.length, 8);
  assert.notDeepEqual(premier, second);
});

test('rend toutes les notices quand on les demande toutes', () => {
  const sources = Array.from({ length: 20 }, (_, i) => notice(`PA${i}`, `Hôtel ${i}`, 'Lille', '59350'));
  assert.equal(selectionnerNotices(sources, 'Lille', [], { max: Infinity }).length, 20);
});

test('n’inclut jamais le journal HISTORIQUE', () => {
  const [doc] = selectionnerNotices([notice('PA1', 'Chapelle', 'Bénodet', '29006')], 'Bénodet');
  assert.ok(!doc.extract.includes('culture.gouv.fr'));
});

test('ignore les accents et la casse sur la commune', () => {
  const docs = selectionnerNotices([notice('PA1', 'Chapelle', 'Bénodet', '29006')], 'benodet');
  assert.equal(docs.length, 1);
});

test('écarte une commune homonyme dans plusieurs départements', () => {
  const docs = selectionnerNotices(
    [
      notice('PA1', 'Cimetière marin', 'Saint-Paul', '97415'),
      notice('PA2', 'Église', 'Saint-Paul', '60591'),
    ],
    'Saint-Paul'
  );
  assert.deepEqual(docs, []);
});

test('écarte les notices d’une autre commune', () => {
  const docs = selectionnerNotices(
    [notice('PA1', 'Aqueduc', 'Genilac', '42225'), notice('PA2', 'Église', 'Saint-Chamond', '42207')],
    'Saint-Chamond'
  );
  assert.deepEqual(docs.map((d) => d.title), ['Église']);
});

test('écarte les notices déjà exploitées', () => {
  const docs = selectionnerNotices(
    [notice('PA1', 'Église Saint-Pierre', 'Saint-Chamond', '42207')],
    'Saint-Chamond',
    ['église saint-pierre']
  );
  assert.deepEqual(docs, []);
});

test('le département sépare les communes homonymes', () => {
  const sources = [
    notice('PA1', 'Chapelle de l’Oise', 'Saint-Paul', '60591'),
    notice('PA2', 'Domaine de Villèle', 'Saint-Paul', '97415'),
  ];
  assert.deepEqual(selectionnerNotices(sources, 'Saint-Paul'), []);
  assert.deepEqual(
    selectionnerNotices(sources, 'Saint-Paul', [], { departement: departementInsee('97415') }).map((d) => d.title),
    ['Domaine de Villèle']
  );
});

// ------------------------------------------------------- noms de commune

test('l’article passe derrière le nom, comme dans Mérimée', () => {
  assert.deepEqual(nomsCommune('La Rochelle'), ['La Rochelle', 'Rochelle (La)']);
  assert.deepEqual(nomsCommune('Le Mont-Saint-Michel'), ['Le Mont-Saint-Michel', 'Mont-Saint-Michel (Le)']);
  assert.deepEqual(nomsCommune('Les Sables-d’Olonne'), ["Les Sables-d'Olonne", "Sables-d'Olonne (Les)"]);
  assert.deepEqual(nomsCommune("L'Isle-Adam"), ["L'Isle-Adam", "Isle-Adam (L')"]);
});

test('un nom qui commence comme un article n’est pas coupé', () => {
  assert.deepEqual(nomsCommune('Lens'), ['Lens']);
  assert.deepEqual(nomsCommune('Laval'), ['Laval']);
  assert.deepEqual(nomsCommune('Lesparre'), ['Lesparre']);
});

test('Paris, Lyon et Marseille se cherchent aussi par arrondissement', () => {
  const lyon = nomsCommune('Lyon');
  assert.equal(lyon.length, 19);
  assert.ok(lyon.includes('Lyon 1er arrondissement') && lyon.includes('Lyon 9e Arrondissement'));
  assert.ok(nomsCommune('Paris').includes('Paris 20e Arrondissement'));
});

test('garde une notice rangée sous l’autre nom de la commune', () => {
  const docs = selectionnerNotices([notice('PA1', 'Porte Dauphine', 'Rochelle (La)', '17300')], 'La Rochelle');
  assert.deepEqual(docs.map((d) => d.title), ['Porte Dauphine']);
});

// ---------------------------------------------------- Palissy, Muséofile

const RECIT_LONG = LONG.repeat(3);

test('un objet Palissy porte son édifice, un musée sa ville', () => {
  const objet = {
    REF: 'IM1', TICO: 'tableau : Vierge à l’Enfant', EDIF: 'cathédrale Saint-André',
    COM: ['Bordeaux'], INSEE: ['33063'], HIST: RECIT_LONG,
  };
  const [o] = selectionnerNotices([objet], 'Bordeaux', [], { base: PALISSY });
  assert.equal(o.title, 'tableau : Vierge à l’Enfant (cathédrale Saint-André)');
  assert.equal(o.url, 'https://www.pop.culture.gouv.fr/notice/palissy/IM1');
  assert.equal(o.origine, 'palissy');

  const musee = { REF: 'M0207', NOMOFF: 'musée des beaux-arts', VILLE_M: 'Quimper', DPT: 'Finistère', HIST: RECIT_LONG };
  const [m] = selectionnerNotices([musee], 'Quimper', [], { base: MUSEOFILE });
  assert.equal(m.title, 'musée des beaux-arts (Quimper)');
  assert.equal(m.url, 'https://www.pop.culture.gouv.fr/notice/museo/M0207');
});

test('sans code INSEE, le département tranche l’homonymie', () => {
  const musee = (ref: string, dpt: string) => ({ REF: ref, NOMOFF: `musée ${ref}`, VILLE_M: 'Saint-Denis', DPT: dpt, HIST: RECIT_LONG });
  const deux = [musee('M1', 'La Réunion'), musee('M2', 'Seine-Saint-Denis')];
  assert.deepEqual(selectionnerNotices(deux, 'Saint-Denis', [], { base: MUSEOFILE }), []);
});

test('les guillemets doublés des exports CSV disparaissent', () => {
  const [doc] = selectionnerNotices(
    [notice('PA1', 'Lycée', 'Saint-Malo', '35288', `Des toiles ""solidaires"" de l’architecture. ${LONG}`)],
    'Saint-Malo'
  );
  assert.ok(doc.extract.startsWith('Des toiles "solidaires"'));
});

test('deux documents de même titre : seul le premier reste', () => {
  const doc = (title: string, url: string) => ({ origine: 'merimee' as const, title, url, editeur: '', extract: '' });
  const docs = sansTitreDouble([doc('Maison', 'a'), doc('maison', 'b'), doc('Hôtel', 'c')]);
  assert.deepEqual(docs.map((d) => d.url), ['a', 'c']);
});

// ------------------------------------------------------ appels à l’API

/** Remplace `fetch` le temps d’un test. `repondre` rend les notices d’une page, ou null pour une panne. */
async function avecApi<T>(repondre: (p: URLSearchParams) => object[] | null, corps: () => Promise<T>) {
  const requetes: URLSearchParams[] = [];
  const { fetch: vrai } = globalThis;
  const { error } = console;
  console.error = () => {};
  globalThis.fetch = (async (url: string) => {
    const p = new URL(url).searchParams;
    requetes.push(p);
    const notices = repondre(p);
    if (!notices) return new Response('panne', { status: 500 });
    return Response.json({ hits: notices.map((n) => ({ _source: n })) });
  }) as typeof fetch;
  try {
    return { resultat: await corps(), requetes };
  } finally {
    globalThis.fetch = vrai;
    console.error = error;
  }
}

const MUSEE_SAINT_PAUL = { REF: 'M1', NOMOFF: 'musée', VILLE_M: 'Saint-Paul', DPT: 'Oise', HIST: RECIT_LONG };

const PAGE_PLEINE = Array.from({ length: 100 }, (_, i) => notice(`PA1${i}`, `Maison ${i}`, 'Rennes', '35238', ''));

test('une grande ville se cherche aussi par mots du récit', async () => {
  const { resultat, requetes } = await avecApi(
    (p) => {
      if (p.get('bases[]') !== 'merimee') return [];
      return p.get('text') ? [notice('PA1', 'Hôtel vendu', 'Rennes', '35238', RECIT_LONG)] : PAGE_PLEINE;
    },
    () => fetchNoticesPop('Rennes', null)
  );
  // Rapportée par les deux recherches par mot, la notice ne sort qu’une fois.
  assert.deepEqual(resultat.map((d) => d.title), ['Hôtel vendu']);
  assert.equal(requetes.filter((p) => p.get('text')).length, 2);
});

test('une petite commune tient en une requête par base', async () => {
  const { requetes } = await avecApi(() => [], () => fetchNoticesPop('Lagord', null));
  assert.deepEqual(requetes.map((p) => p.get('bases[]')).sort(), ['merimee', 'museo', 'palissy']);
  const palissy = requetes.find((p) => p.get('bases[]') === 'palissy');
  assert.equal(palissy?.get('facets[ANCIEN_PRODUCTEUR_LABEL][]'), 'Inventaire');
});

test('jamais plus de vingt noms de commune par requête', async () => {
  const { requetes } = await avecApi(() => [], () => fetchNoticesPop('Marseille', null));
  assert.ok(requetes.every((p) => p.getAll('facets[COM][]').length <= 20));
});

test('une commune ambiguë dans Mérimée l’est pour les trois bases', async () => {
  const { resultat } = await avecApi(
    (p) =>
      p.get('bases[]') === 'merimee'
        ? [notice('PA1', 'Cimetière', 'Saint-Paul', '97415'), notice('PA2', 'Église', 'Saint-Paul', '60591')]
        : p.get('bases[]') === 'museo' ? [MUSEE_SAINT_PAUL] : [],
    () => fetchNoticesPop('Saint-Paul', null)
  );
  assert.deepEqual(resultat, []);
});

test('le département connu garde les notices de la ville et écarte les homonymes', async () => {
  const { resultat } = await avecApi(
    (p) =>
      p.get('bases[]') === 'merimee'
        ? [
            notice('PA1', 'Domaine', 'Saint-Paul', '97415', RECIT_LONG),
            notice('PA2', 'Église', 'Saint-Paul', '60591', RECIT_LONG),
          ]
        : p.get('bases[]') === 'museo'
          ? [
              { ...MUSEE_SAINT_PAUL, CP_M: '60650' },
              { ...MUSEE_SAINT_PAUL, REF: 'M2', NOMOFF: 'musée de Villèle', DPT: 'La Réunion', CP_M: '97435' },
            ]
          : [],
    () => fetchNoticesPop('Saint-Paul', '974')
  );
  assert.deepEqual(resultat.map((d) => d.title), ['Domaine', 'musée de Villèle (Saint-Paul)']);
});

test('la Corse se lit dans le code postal d’un musée', () => {
  const musee = (CP_M: string) => ({ REF: CP_M, NOMOFF: `musée ${CP_M}`, VILLE_M: 'Corte', CP_M, HIST: RECIT_LONG });
  const docs = selectionnerNotices([musee('20250'), musee('20000')], 'Corte', [], { base: MUSEOFILE, departement: '2B' });
  assert.deepEqual(docs.map((d) => d.title), ['musée 20250 (Corte)']);
});

test('Mérimée muette : rien, faute de pouvoir écarter un homonyme', async () => {
  const { resultat } = await avecApi(
    (p) => (p.get('bases[]') === 'museo' ? [MUSEE_SAINT_PAUL] : null),
    () => fetchNoticesPop('Saint-Paul', null)
  );
  assert.deepEqual(resultat, []);
});

test('une page en panne n’emporte pas les autres', async () => {
  const page = [...PAGE_PLEINE.slice(1), notice('PA1', 'Tour', 'Rennes', '35238', RECIT_LONG)];
  const { resultat } = await avecApi(
    (p) => (p.get('bases[]') === 'merimee' && !p.get('text') ? page : null),
    () => fetchNoticesPop('Rennes', null)
  );
  assert.deepEqual(resultat.map((d) => d.title), ['Tour']);
});

test('la relecture d’une source retrouve la notice d’une commune homonyme', async () => {
  const { resultat } = await avecApi(
    () => [
      notice('PA1', 'Domaine', 'Saint-Paul', '97415', RECIT_LONG),
      notice('PA2', 'Église', 'Saint-Paul', '60591', RECIT_LONG),
    ],
    () => relireNoticesMerimee('Saint-Paul', '974')
  );
  assert.deepEqual(resultat.map((d) => d.title), ['Domaine']);
});
