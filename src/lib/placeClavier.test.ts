import { test } from 'node:test';
import assert from 'node:assert/strict';
import { placeDuClavier } from './placeClavier.ts';

test('clavier fermé : aucune place réservée', () => {
  assert.equal(placeDuClavier(null, 844, 83), 0);
  // iOS annonce parfois un clavier rangé juste sous l'écran.
  assert.equal(placeDuClavier(844, 844, 83), 0);
});

test('clavier ouvert : sa hauteur, moins la barre d’onglets déjà hors de l’écran', () => {
  assert.equal(placeDuClavier(844 - 336, 844, 83), 253);
  assert.equal(placeDuClavier(844 - 336, 844, 0), 336);
});

test('clavier plus bas que la barre d’onglets (clavier externe) : rien', () => {
  assert.equal(placeDuClavier(844 - 55, 844, 83), 0);
});
