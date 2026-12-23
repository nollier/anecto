import { test } from 'node:test';
import assert from 'node:assert/strict';
import { dateLocale, libelleJoker } from './serie.ts';

// Jeudi 5 mars 2026.
const JEUDI = new Date(2026, 2, 5, 9, 30);
const base = { serie: 6, joker_disponible: true, joker_jour: null, joker_retour: null, joker_en_jeu: false };

test('joker en réserve : annoncé dès deux jours de série', () => {
  assert.match(libelleJoker(base, JEUDI)!, /^1 joker en réserve/);
  assert.equal(libelleJoker({ ...base, serie: 1 }, JEUDI), null);
});

test('joker utilisé hier, puis plus tôt dans la semaine', () => {
  const pris = { ...base, joker_disponible: false };
  assert.equal(
    libelleJoker({ ...pris, joker_jour: '2026-03-04', joker_retour: '2026-03-11' }, JEUDI),
    'Hier manqué : ton joker a sauvé ta série. Il revient mercredi.',
  );
  assert.equal(
    libelleJoker({ ...pris, joker_jour: '2026-02-27', joker_retour: '2026-03-06' }, JEUDI),
    'Joker utilisé vendredi. Il revient demain.',
  );
});

test('un joker pris par une série précédente n’est pas crédité à celle-ci', () => {
  assert.equal(
    libelleJoker({ ...base, joker_disponible: false, joker_retour: '2026-03-07' }, JEUDI),
    'Joker déjà utilisé. Il revient samedi.',
  );
});

test('hier manqué, pas encore lu', () => {
  assert.match(libelleJoker({ ...base, joker_en_jeu: true }, JEUDI)!, /^Hier manqué\. Lis/);
});

test('série à zéro, ou base sans le joker : rien', () => {
  assert.equal(libelleJoker({ ...base, serie: 0 }, JEUDI), null);
  assert.equal(libelleJoker({ serie: 6 }, JEUDI), null);
});

test('dateLocale passe les mois', () => {
  assert.equal(dateLocale(new Date(2026, 2, 1), -1), '2026-02-28');
});
