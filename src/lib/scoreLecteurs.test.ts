import { test } from 'node:test';
import assert from 'node:assert/strict';
import { phraseScore as brute } from './scoreLecteurs.ts';

// Espaces insécables ramenées à des espaces, pour lire les attendus.
const phraseScore = (...a: Parameters<typeof brute>) => brute(...a)?.replace(/\u00a0/g, ' ') ?? null;

test('arrondi à dix, et félicité seulement contre la majorité', () => {
  assert.equal(phraseScore({ reponses: 20, justes: 8 }, true), '6 lecteurs sur 10 se sont trompés. Pas toi !');
  assert.equal(phraseScore({ reponses: 20, justes: 8 }, false), '6 lecteurs sur 10 se sont trompés. Toi aussi.');
  assert.equal(phraseScore({ reponses: 10, justes: 7 }, true), '3 lecteurs sur 10 se sont trompés.');
  assert.equal(phraseScore({ reponses: 10, justes: 7 }, false), '3 lecteurs sur 10 se sont trompés.');
});

test('les bords se disent en mots, jamais « 0 sur 10 » ni « 10 sur 10 »', () => {
  assert.equal(phraseScore({ reponses: 12, justes: 12 }, true), 'Tout le monde a trouvé.');
  assert.equal(phraseScore({ reponses: 12, justes: 0 }, false), "Tout le monde s'est trompé.");
  assert.equal(phraseScore({ reponses: 100, justes: 98 }, false), 'Presque tout le monde a trouvé.');
  assert.equal(phraseScore({ reponses: 100, justes: 2 }, true), "Presque tout le monde s'est trompé. Pas toi !");
  assert.equal(phraseScore({ reponses: 10, justes: 5 }, true), "Un lecteur sur deux s'est trompé. Pas toi !");
  assert.equal(phraseScore({ reponses: 10, justes: 9 }, true), "1 lecteur sur 10 s'est trompé.");
});

test('moins de dix réponses, ou base pas migrée : rien', () => {
  assert.equal(phraseScore({ reponses: 9, justes: 3 }, true), null);
  assert.equal(phraseScore(null, true), null);
  assert.equal(phraseScore(undefined, false), null);
});
