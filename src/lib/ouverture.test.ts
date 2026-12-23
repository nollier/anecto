import { test } from 'node:test';
import assert from 'node:assert/strict';
import { nouveautesOuvertes } from './ouverture.ts';

test('fermé jusqu’au 23 décembre à minuit, ouvert ensuite', () => {
  assert.equal(nouveautesOuvertes(new Date(2026, 11, 23, 23, 59, 59)), false);
  assert.equal(nouveautesOuvertes(new Date(2026, 11, 24, 0, 0, 0)), true);
  assert.equal(nouveautesOuvertes(new Date(2027, 0, 1)), true);
  assert.equal(nouveautesOuvertes(new Date(2027, 5, 1)), true);
});
