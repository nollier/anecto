import { test } from 'node:test';
import assert from 'node:assert/strict';
import { nouveautesOuvertes, reglerApercu } from './ouverture.ts';

test('fermé jusqu’au 23 décembre à minuit, ouvert ensuite', () => {
  assert.equal(nouveautesOuvertes(new Date(2026, 11, 23, 23, 59, 59)), false);
  assert.equal(nouveautesOuvertes(new Date(2026, 11, 24, 0, 0, 0)), true);
  assert.equal(nouveautesOuvertes(new Date(2027, 0, 1)), true);
  assert.equal(nouveautesOuvertes(new Date(2027, 5, 1)), true);
});

test('avant-première : le seul compte marqué par le serveur, et plus rien une fois déconnecté', () => {
  const veille = new Date(2026, 11, 23, 12);
  for (const compte of [null, undefined, {}, { app_metadata: {} }, { app_metadata: { apercu: 'true' } }]) {
    reglerApercu(compte);
    assert.equal(nouveautesOuvertes(veille), false);
  }
  reglerApercu({ app_metadata: { provider: 'email', apercu: true } });
  assert.equal(nouveautesOuvertes(veille), true);
  reglerApercu(null);
  assert.equal(nouveautesOuvertes(veille), false);
  assert.equal(nouveautesOuvertes(new Date(2026, 11, 24)), true);
});
