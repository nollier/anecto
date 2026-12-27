import { test } from 'node:test';
import assert from 'node:assert/strict';
import { annonceDemain, creneauxProposes, libelleHeure, normaliserHeure, phraseCanaux, reprendreSuivi } from './creneauxNotif.ts';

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

test('la confirmation des Réglages dit par où l’histoire arrive', () => {
  assert.equal(phraseCanaux(true, true, '21:00'), 'chaque jour à 21\u00a0h, en notification et par email.');
  assert.equal(phraseCanaux(true, false, '08:15'), 'chaque jour à 8\u00a0h\u00a015, en notification.');
  assert.equal(phraseCanaux(false, true, '08:00'), 'chaque jour à 8\u00a0h, par email.');
  assert.match(phraseCanaux(false, false, '08:00'), /accueil/);
});

test('le choix de demain annonce l’heure et les canaux réels', () => {
  const heure = '08:00';
  assert.equal(annonceDemain({ heure, push: true, email: true }).titre, 'Ton choix, demain à 8\u00a0h');
  assert.match(annonceDemain({ heure, push: true, email: true }).note, /notification, et par email/);
  assert.doesNotMatch(annonceDemain({ heure, push: true, email: false }).note, /email/);
  assert.doesNotMatch(annonceDemain({ heure, push: false, email: true }).note, /notification/);
  // Rien ne part à cette heure-là : on ne la promet pas.
  assert.deepEqual(annonceDemain({ heure, push: false, email: false }), {
    titre: 'Ton choix pour demain',
    note: "Elle t'attend demain sur l'accueil.",
  });
});
