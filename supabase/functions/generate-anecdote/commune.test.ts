import assert from 'node:assert/strict';
import { test } from 'node:test';

import { choisirDepartement, type Commune } from './commune.ts';

// Coordonnées arrondies : seuls comptent les ordres de grandeur.
const CHARENTE_MARITIME: Commune = { insee: '17300', departement: '17', lat: 46.16, lng: -1.17 };
const HAUTE_SAONE: Commune = { insee: '70450', departement: '70', lat: 47.75, lng: 5.73 };
const ROCHELLES = [HAUTE_SAONE, CHARENTE_MARITIME];

test('un nom unique en France donne le département, même sans coordonnées', () => {
  assert.equal(choisirDepartement([CHARENTE_MARITIME], null, null), '17');
});

test('le code INSEE d’une ville voisine tranche', () => {
  assert.equal(choisirDepartement(ROCHELLES, '17300', null), '17');
});

test('à défaut, la commune la plus proche du centre de la ville', () => {
  assert.equal(choisirDepartement(ROCHELLES, null, { lat: 46.15, lng: -1.15 }), '17');
});

test('rien ne départage : pas de département plutôt qu’un mauvais', () => {
  assert.equal(choisirDepartement(ROCHELLES, null, null), null);
  assert.equal(choisirDepartement(ROCHELLES, null, { lat: null, lng: null }), null);
  // Une ville du même nom à l'étranger, loin des deux.
  assert.equal(choisirDepartement(ROCHELLES, null, { lat: 45.5, lng: -73.6 }), null);
  assert.equal(choisirDepartement([], null, { lat: 46.15, lng: -1.15 }), null);
});
