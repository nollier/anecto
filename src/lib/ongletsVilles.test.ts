import { test } from 'node:test';
import assert from 'node:assert/strict';
import { aLaVille, deLaVille, ongletsDuJour } from './ongletsVilles.ts';

const base = { villePrincipale: 'Saint-Malo', principale: { lue: true }, ville2: { ville: 'Bordeaux', lue: false } };
const statuts = (e: Parameters<typeof ongletsDuJour>[0]) => ongletsDuJour(e).map((o) => o.statut);

test("à l'ouverture, la deuxième ville est à lire", () => {
  assert.deepEqual(ongletsDuJour({ ...base, affichee: 'principale' }), [
    { cle: 'principale', ville: 'Saint-Malo', statut: 'jour' },
    { cle: 'ville2', ville: 'Bordeaux', statut: 'aLire' },
  ]);
});

test('une fois ouverte, la deuxième ville passe à lue au retour', () => {
  const lue = { ...base, ville2: { ville: 'Bordeaux', lue: true } };
  assert.deepEqual(statuts({ ...lue, affichee: 'ville2' }), ['lue', 'jour']);
  assert.deepEqual(statuts({ ...lue, affichee: 'principale' }), ['jour', 'lue']);
});

test('un quiz laissé sans réponse reste à lire', () => {
  assert.deepEqual(statuts({ ...base, principale: { lue: false }, affichee: 'ville2' }), ['aLire', 'jour']);
});

test('ville principale épuisée : rien de neuf, même affichée', () => {
  assert.deepEqual(statuts({ ...base, principale: null, affichee: 'principale' }), ['vide', 'aLire']);
  assert.deepEqual(statuts({ ...base, principale: null, affichee: 'ville2' }), ['vide', 'jour']);
});

test("l'article du nom se contracte", () => {
  assert.equal(aLaVille('Bordeaux'), 'à Bordeaux');
  assert.equal(aLaVille('La Rochelle'), 'à La Rochelle');
  assert.equal(aLaVille('Le Mont-Saint-Michel'), 'au Mont-Saint-Michel');
  assert.equal(aLaVille("Les Sables-d'Olonne"), "aux Sables-d'Olonne");
  assert.equal(aLaVille('Lens'), 'à Lens');
});

test('« de » s’élide et se contracte', () => {
  assert.equal(deLaVille('Bordeaux'), 'de Bordeaux');
  assert.equal(deLaVille('Arles'), "d'Arles");
  assert.equal(deLaVille('Évreux'), "d'Évreux");
  assert.equal(deLaVille('La Rochelle'), 'de La Rochelle');
  assert.equal(deLaVille('Le Havre'), 'du Havre');
  assert.equal(deLaVille("Les Sables-d'Olonne"), "des Sables-d'Olonne");
});
