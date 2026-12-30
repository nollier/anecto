import { test } from 'node:test';
import assert from 'node:assert/strict';
import { DELAI_RAPPEL_MS, doitInviter, estPlusAncienne, lireReport } from './versionApp.ts';

test('compare les versions par nombre, pas par ordre alphabétique', () => {
  assert.equal(estPlusAncienne('1.2.2', '1.3.0'), true);
  assert.equal(estPlusAncienne('1.9.0', '1.10.0'), true);
  assert.equal(estPlusAncienne('1.3.0', '1.3.0'), false);
  assert.equal(estPlusAncienne('1.3', '1.3.0'), false);
  assert.equal(estPlusAncienne('2.0.0', '1.3.0'), false);
});

test('une version illisible ou absente ne déclenche rien', () => {
  assert.equal(estPlusAncienne(null, '1.3.0'), false);
  assert.equal(estPlusAncienne('1.2.2', null), false);
  assert.equal(estPlusAncienne('1.2.2', 'bientôt'), false);
});

test('« Plus tard » fait taire l’invitation pour la journée, pas pour la version suivante', () => {
  const le = Date.UTC(2027, 0, 3, 20);
  const report = { version: '1.3.0', le };
  assert.equal(doitInviter('1.2.2', '1.3.0', null, le), true);
  assert.equal(doitInviter('1.2.2', '1.3.0', report, le + 60_000), false);
  assert.equal(doitInviter('1.2.2', '1.3.0', report, le + DELAI_RAPPEL_MS), true);
  assert.equal(doitInviter('1.2.2', '1.3.1', report, le + 60_000), true);
  assert.equal(doitInviter('1.3.0', '1.3.0', null, le), false);
  assert.equal(doitInviter('1.2.2', '1.3.0', { version: '1.3.0', le: le + 40 * DELAI_RAPPEL_MS }, le), true);
});

test('un report abîmé est ignoré', () => {
  assert.equal(lireReport(null), null);
  assert.equal(lireReport('{'), null);
  assert.equal(lireReport('{"version":3}'), null);
  assert.deepEqual(lireReport('{"version":"1.3.0","le":5}'), { version: '1.3.0', le: 5 });
});
