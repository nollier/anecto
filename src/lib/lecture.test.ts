// node --experimental-strip-types --test src/lib/lecture.test.ts

import { test } from 'node:test';
import assert from 'node:assert/strict';
import { espacesInsecables, ligneDuLieu, minutesDeLecture, paragraphes } from './lecture.ts';

const N = '\u00a0';

test('la ponctuation française ne passe pas seule à la ligne', () => {
  assert.equal(
    espacesInsecables('Il dit : « Vraiment ? » Oui !'),
    `Il dit${N}: «${N}Vraiment${N}?${N}» Oui${N}!`,
  );
  assert.equal(espacesInsecables('200 000 mètres et 1 250 000 francs'), `200${N}000 mètres et 1${N}250${N}000 francs`);
  // Ni les dates, ni les mots ordinaires ne changent.
  assert.equal(espacesInsecables('Le 14 mai 1610, à Paris'), 'Le 14 mai 1610, à Paris');
  assert.equal(espacesInsecables('Le 5 1234 habitants'), 'Le 5 1234 habitants');
});

test('les paragraphes gardent tout le texte', () => {
  assert.deepEqual(paragraphes('Un.\n\nDeux.\nSuite.\n \nTrois.\n'), ['Un.', 'Deux.\nSuite.', 'Trois.']);
  assert.deepEqual(paragraphes(''), []);
});

test('la durée de lecture', () => {
  assert.equal(minutesDeLecture(''), 1);
  assert.equal(minutesDeLecture('mot '.repeat(60)), 1);
  assert.equal(minutesDeLecture('mot '.repeat(400)), 2);
  assert.equal(minutesDeLecture('mot '.repeat(290)), 2);
  assert.equal(ligneDuLieu({ city: 'Lyon', period: null, body: 'Un.' }), `Lyon · 1${N}min`);
  assert.equal(ligneDuLieu({ city: 'Lyon', period: '1711', body: 'Un.' }), `Lyon · 1711 · 1${N}min`);
});
