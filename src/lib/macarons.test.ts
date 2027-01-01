import { test } from 'node:test';
import assert from 'node:assert/strict';
import type { Endroit } from './autour.ts';
import {
  CARNET_VIDE, PORTEE_M, aPortee, ajouterBalade, ajouterMacaron, cercle, lireCarnet, paliers, prochainPalier,
  testeurMacaron, typeLieu,
} from './macarons.ts';
import { distanceM } from './autour.ts';

const ICI = { lat: 44.8353, lng: -0.57139 };
const endroit = (nom: string, ids = [nom], ville = 'Bordeaux'): Endroit => ({
  cle: ids[0], nom, ville, metres: 0, ...ICI,
  histoires: ids.map((id) => ({ id, titre: id, accroche: null, photo: null, lue: false })),
});

test('à portée : 100 m, avec au plus 50 m pour le GPS', () => {
  assert.equal(aPortee(95, 0), true);
  assert.equal(aPortee(110, null), false);
  assert.equal(aPortee(110, 20), true);
  assert.equal(aPortee(155, 120), false);
});

test('une position approximative ne gagne rien, même tout près', () => {
  assert.equal(aPortee(0, 2000), false);
});

test('un macaron survit à une histoire ajoutée au même endroit', () => {
  const carnet = ajouterMacaron(CARNET_VIDE, endroit('Grosse cloche', ['x']), 1);
  assert.equal(testeurMacaron(carnet)(endroit('Grosse cloche', ['nouvelle', 'x'])), true);
  assert.equal(testeurMacaron(carnet)(endroit('Pont de pierre', ['y'])), false);
});

test('pas deux fois le même macaron, ni la même balade', () => {
  const e = endroit('Grosse cloche');
  const un = ajouterMacaron(CARNET_VIDE, e, 1);
  assert.equal(ajouterMacaron(un, e, 2), un);
  const etapes = [e, endroit('Saint-Michel'), endroit('Pont de pierre')];
  const balade = ajouterBalade(un, etapes, 1);
  assert.deepEqual(balade.balades, [{ ville: 'Bordeaux', depart: 'Grosse cloche', arrivee: 'Pont de pierre', etapes: 3, le: 1 }]);
  assert.equal(ajouterBalade(balade, etapes, 2), balade);
});

test('le carnet relu : tel quel, ou vide s’il est abîmé', () => {
  const carnet = ajouterMacaron(CARNET_VIDE, endroit('Grosse cloche'), 1);
  assert.deepEqual(lireCarnet(JSON.stringify(carnet)), carnet);
  for (const abime of [null, '', '{', 'null', '[]', '{"macarons":3}', '{"macarons":[null]}']) {
    assert.deepEqual(lireCarnet(abime), CARNET_VIDE, String(abime));
  }
});

test('les paliers : seulement ceux que la ville permet', () => {
  assert.deepEqual(paliers(41), [5, 15, 30]);
  assert.deepEqual(paliers(14), [5]);
  assert.deepEqual(paliers(4), []);
  assert.equal(prochainPalier(4, 41), 5);
  assert.equal(prochainPalier(5, 41), 15);
  assert.equal(prochainPalier(30, 41), null);
  assert.equal(prochainPalier(5, 14), null);
});

test('le cercle est fermé, à la bonne distance', () => {
  const c = cercle(ICI);
  for (const [lng, lat] of c) assert.ok(Math.abs(distanceM(ICI, { lat, lng }) - PORTEE_M) < 1);
  assert.ok(Math.abs(c[0][0] - c[48][0]) < 1e-9);
});

test('le dessin suit le premier mot parlant du nom', () => {
  const attendus: Record<string, string> = {
    'Grosse cloche de Bordeaux': 'cloche',
    'Église paroissiale Saint-Jean, actuellement théâtre du Parvis Saint-Jean': 'eglise',
    'Basilique Saint-Martin de Tours': 'eglise',
    'Temple protestant': 'theatre',
    'Synagogue de Lille': 'theatre',
    'Cimetière israélite du cours de la Marne': 'tombe',
    'Pont de pierre': 'pont',
    'Porte de Paris': 'tour',
    'Vieux-Port de La Rochelle': 'bateau',
    "Ancien château d'eau de la gare Saint-Jean": 'tour',
    'Gare de Bordeaux-Saint-Jean': 'gare',
    'Grand-Théâtre': 'theatre',
    'Place des Quinconces': 'colonne',
    'Hôtel de ville de Saint-Quentin': 'maison',
    'Jardin du Luxembourg': 'arbre',
    'Falun de Saint-Grégoire': 'maison',
  };
  for (const [nom, type] of Object.entries(attendus)) assert.equal(typeLieu(nom), type, nom);
});
