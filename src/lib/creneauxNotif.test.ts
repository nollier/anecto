import { test } from 'node:test';
import assert from 'node:assert/strict';
import { creneauxProposes, libelleHeure, normaliserHeure, reprendreSuivi } from './creneauxNotif.ts';

test('les heures de la base et leur lecture', () => {
  assert.equal(normaliserHeure('21:00:00'), '21:00');
  assert.equal(normaliserHeure('8:5'), '08:05');
  assert.equal(normaliserHeure('25:00'), null);
  assert.equal(normaliserHeure(null), null);
  assert.equal(libelleHeure('08:00'), '8\u00a0h');
  assert.equal(libelleHeure('12:05'), '12\u00a0h\u00a005');
});

test('trois créneaux, plus l’heure du lecteur si elle est autre, dans l’ordre', () => {
  assert.deepEqual(creneauxProposes('21:00').map((c) => c.heure), ['08:00', '12:30', '21:00']);
  assert.deepEqual(creneauxProposes(null).length, 3);
  const avec = creneauxProposes('19:15');
  assert.deepEqual(avec.map((c) => c.heure), ['08:00', '12:30', '19:15', '21:00']);
  assert.equal(avec[2].cle, 'actuel');
});

test('qui avait épuisé l’ancien écran voit le nouveau une fois, sans raccourcir le délai', () => {
  assert.deepEqual(reprendreSuivi({ affichages: 2, dernierRefus: 42 }), { affichages: 1, dernierRefus: 42 });
  assert.deepEqual(reprendreSuivi({ affichages: 0, dernierRefus: null }), { affichages: 0, dernierRefus: null });
});
