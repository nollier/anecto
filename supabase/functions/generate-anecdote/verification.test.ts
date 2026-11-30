// node --experimental-strip-types --test \
//   supabase/functions/generate-anecdote/verification.test.ts
//
// Ce fichier, et pas le dossier : viser le dossier ferait charger index.ts,
// dont les imports `npm:` et `Deno.env` n'existent pas sous Node.
//
// Ces cas décrivent ce que le garde-fou doit laisser passer et ce qu'il doit
// arrêter. Ceux sur les millésimes sont les plus importants : c'est l'erreur
// qui coûte le plus cher au produit — un récit vrai avec une date fabriquée.

import { test } from 'node:test';
import assert from 'node:assert/strict';
import { controler, normalize, MAX_CITATIONS } from './verification.ts';

const SOURCE = `Saint-Malo est une commune française située dans le département d'Ille-et-Vilaine.
Du XIIe au XVIIIe siècle, une meute de mâtins était lâchée chaque soir sur la grève afin de garder
les navires échoués à marée basse. Cette coutume, dite des chiens du guet, fut abolie en 1770 après
la mort d'un jeune officier de marine. Les remparts furent élevés à partir de 1155 par l'évêque
Jean de Châtillon.`;

/** Citations exactes, toutes retrouvées dans la source. */
const CITATIONS_VALIDES = [
  'une meute de mâtins était lâchée chaque soir sur la grève',
  'Cette coutume, dite des chiens du guet, fut abolie en 1770',
  'Les remparts furent élevés à partir de 1155',
];

const SOURCE_LIEN = {
  sources: [
    {
      url: 'https://fr.wikipedia.org/wiki/Saint-Malo',
      titre: 'Saint-Malo',
      editeur: 'Wikipédia',
    },
  ],
  source_url: 'https://fr.wikipedia.org/wiki/Saint-Malo',
};

test('accepte des citations exactes et des millésimes présents dans la source', () => {
  const res = controler(
    {
      corps: 'Chaque soir, une meute est lâchée sur la grève. La coutume est abolie en 1770.',
      citations: CITATIONS_VALIDES,
      ...SOURCE_LIEN,
    },
    SOURCE
  );
  assert.equal(res.ok, true);
  assert.equal(res.citationsValides.length, 3);
});

test('tolère les accents perdus et les apostrophes typographiques', () => {
  const res = controler(
    {
      corps: 'La coutume est abolie en 1770.',
      citations: [
        'une meute de matins etait lachee chaque soir sur la greve',
        "Cette coutume, dite des chiens du guet, fut abolie en 1770",
        'Les remparts furent eleves a partir de 1155',
      ],
      ...SOURCE_LIEN,
    },
    SOURCE
  );
  assert.equal(res.ok, true);
});

test('rejette des citations introuvables dans la source', () => {
  const res = controler(
    {
      corps: 'Les marchands ne pouvaient vendre le sel le dimanche.',
      citations: [
        'le conseil municipal interdit aux marchands de vendre du sel',
        'une ordonnance royale confirma cette interdiction',
        'les contrevenants étaient bannis de la ville pour un an',
      ],
    },
    SOURCE
  );
  assert.equal(res.ok, false);
  assert.match(res.reason!, /0\/3 citation/);
});

test('rejette un millésime fabriqué, même avec des citations valides', () => {
  const res = controler(
    {
      corps: 'La coutume, née au XIIe siècle, disparaît en 1789 après un drame.',
      citations: CITATIONS_VALIDES,
      ...SOURCE_LIEN,
    },
    SOURCE
  );
  assert.equal(res.ok, false);
  assert.match(res.reason!, /1789/);
});

test("contrôle aussi les millésimes de l'accroche, pas seulement ceux du corps", () => {
  const res = controler(
    {
      accroche: 'Sur la grève de Saint-Malo, une meute de chiens montait la garde jusqu’en 1789',
      corps: 'La coutume est abolie après la mort d’un officier.',
      citations: CITATIONS_VALIDES,
      ...SOURCE_LIEN,
    },
    SOURCE
  );
  assert.equal(res.ok, false);
  assert.match(res.reason!, /1789/);
});

test('accepte une accroche dont les millésimes figurent dans la source', () => {
  const res = controler(
    {
      accroche: 'Sur la grève de Saint-Malo, une meute de chiens montait la garde jusqu’en 1770',
      corps: 'La coutume est abolie après la mort d’un officier.',
      citations: CITATIONS_VALIDES,
      ...SOURCE_LIEN,
    },
    SOURCE
  );
  assert.equal(res.ok, true);
});

test('accepte zéro, une ou deux citations exactes', () => {
  const corps = 'La coutume est abolie en 1770.';
  for (const citations of [[], CITATIONS_VALIDES.slice(0, 1), CITATIONS_VALIDES.slice(0, 2)]) {
    const res = controler({ corps, citations, ...SOURCE_LIEN }, SOURCE);
    assert.equal(res.ok, true, `${citations.length} citation(s)`);
  }
  assert.equal(MAX_CITATIONS, 3);
});

test('rejette une citation absente de la source, même si les autres sont exactes', () => {
  const res = controler(
    {
      corps: 'Les remparts sont élevés à partir de 1155.',
      citations: [
        'Les remparts furent élevés à partir de 1155',
        'une meute de mâtins était lâchée chaque soir sur la grève',
        'construits par les marchands corsaires de la ville',
      ],
      ...SOURCE_LIEN,
    },
    SOURCE
  );
  assert.equal(res.ok, false);
  assert.match(res.reason!, /2\/3 citation/);
});

test('rejette plus de trois citations', () => {
  const res = controler(
    {
      corps: 'La coutume est abolie en 1770.',
      citations: [
        ...CITATIONS_VALIDES,
        'Cette coutume, dite des chiens du guet, fut abolie en 1770 après la mort',
      ],
      ...SOURCE_LIEN,
    },
    SOURCE
  );
  assert.equal(res.ok, false);
  assert.match(res.reason!, /maximum 3/);
});

test('rejette une anecdote sans source vérifiable', () => {
  const base = { corps: 'La coutume est abolie en 1770.', citations: CITATIONS_VALIDES };
  const vide = controler({ ...base, sources: [], source_url: SOURCE_LIEN.source_url }, SOURCE);
  assert.equal(vide.ok, false);
  assert.match(vide.reason!, /sources vide/);

  const sansUrl = controler({ ...base, sources: SOURCE_LIEN.sources }, SOURCE);
  assert.equal(sansUrl.ok, false);
  assert.match(sansUrl.reason!, /source_url absente ou invalide/);

  const invalide = controler(
    { ...base, sources: SOURCE_LIEN.sources, source_url: 'pas une url' },
    SOURCE
  );
  assert.equal(invalide.ok, false);
  assert.match(invalide.reason!, /source_url absente ou invalide/);

  const sansHttp = controler(
    { ...base, sources: [{ url: 'javascript:alert(1)', titre: 'x', editeur: 'x' }], source_url: 'javascript:alert(1)' },
    SOURCE
  );
  assert.equal(sansHttp.ok, false);
  assert.match(sansHttp.reason!, /sans url valide|source_url/);
});

test('ignore les citations trop courtes pour prouver quoi que ce soit', () => {
  const res = controler(
    {
      corps: 'Une coutume ancienne.',
      citations: ['la grève', 'les chiens', 'le guet'],
      ...SOURCE_LIEN,
    },
    SOURCE
  );
  assert.equal(res.ok, true);
  assert.equal(res.citationsValides.length, 0);
});

test('accepte un champ citations absent ou du mauvais type si la source est vérifiable', () => {
  const corps = 'Une coutume ancienne.';
  assert.equal(controler({ corps, citations: undefined, ...SOURCE_LIEN }, SOURCE).ok, true);
  assert.equal(controler({ corps, citations: 'une chaîne', ...SOURCE_LIEN }, SOURCE).ok, true);
  assert.equal(controler({ corps, citations: [42, null], ...SOURCE_LIEN }, SOURCE).ok, true);
});

test('normalize uniformise la casse, les accents et les blancs', () => {
  assert.equal(normalize('  Été   PLUVIEUX\n'), 'ete pluvieux');
  assert.equal(normalize('l’écluse'), "l'ecluse");
  assert.equal(normalize('1770–1789'), '1770-1789');
});
