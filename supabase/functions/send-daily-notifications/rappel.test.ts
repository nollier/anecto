import { test } from 'node:test';
import assert from 'node:assert/strict';
import { texteRappel, NOMBRE_DE_VARIANTES } from './rappel.ts';

test('cinq variantes distinctes sur cinq jours consécutifs', () => {
  const titres = new Set<string>();
  for (let j = 10; j < 15; j++) titres.add(texteRappel('Bayonne', 'u', `2026-11-${j}`).title);
  assert.equal(titres.size, NOMBRE_DE_VARIANTES);
});

test('nomme la ville sans rien dévoiler et reste court', () => {
  for (let j = 10; j < 15; j++) {
    const { title, body } = texteRappel('Saint-Jean-de-Luz', 'u', `2026-11-${j}`);
    assert.ok(title.includes('Saint-Jean-de-Luz'));
    assert.ok(title.length <= 65, title);
    assert.ok(body.length <= 60, body);
  }
});

test('jour illisible : pas de plantage', () => {
  assert.ok(texteRappel('Lyon', 'u', 'n/a').title.includes('Lyon'));
});

test('série à sauver : le rappel parle du joker, et seulement ce jour-là', () => {
  const { title, body } = texteRappel('Bordeaux', 'u', '2026-12-26', 12);
  assert.match(body, /joker garde tes 12 jours/);
  assert.ok(title.length <= 65 && body.length <= 60);
  for (const rien of [undefined, null, 0]) {
    assert.ok(!texteRappel('Bordeaux', 'u', '2026-12-26', rien).body.includes('joker'));
  }
});

test('avant le 24 décembre, le rappel reste celui d’avant', () => {
  assert.deepEqual(texteRappel('Bordeaux', 'u', '2026-12-23', 12), texteRappel('Bordeaux', 'u', '2026-12-23'));
  assert.match(texteRappel('Bordeaux', 'u', '2026-12-24', 12).body, /joker/);
});
