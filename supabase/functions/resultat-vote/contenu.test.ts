import { test } from 'node:test';
import assert from 'node:assert/strict';
import { messageResultat } from './contenu.ts';

const options = [
  { libelle: 'Suivre 2 villes', pourcentage: 22 },
  { libelle: 'Des images dans les anecdotes', pourcentage: 70 },
  { libelle: 'Sauvegarder mes favorites', pourcentage: 8 },
];

test('le gagnant passe en tête, puis les autres par pourcentage', () => {
  const { texte } = messageResultat(1, options, 'https://x/d');
  const i = texte.indexOf('Des images dans les anecdotes : 70 %');
  const j = texte.indexOf('Suivre 2 villes : 22 %');
  const k = texte.indexOf('Sauvegarder mes favorites : 8 %');
  assert.ok(i > 0 && i < j && j < k);
  assert.match(texte, /^Le verdict du premier vote/);
});

test('la 2e option est annoncée pour le prochain vote', () => {
  const { texte, html } = messageResultat(1, options, 'https://x/d');
  assert.match(texte, /« Suivre 2 villes » n'est pas oublié/);
  assert.match(html, /n'est pas oublié/);
});

test('le lien de désinscription est présent et échappé', () => {
  const { texte, html } = messageResultat(1, options, 'https://x/d?u=1&t=2');
  assert.match(texte, /https:\/\/x\/d\?u=1&t=2/);
  assert.match(html, /href="https:\/\/x\/d\?u=1&amp;t=2"/);
  assert.ok(!texte.includes('—'));
});
