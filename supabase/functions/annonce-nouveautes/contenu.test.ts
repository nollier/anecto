import { test } from 'node:test';
import assert from 'node:assert/strict';
import { CAMPAGNES, lienDesinscription } from './contenu.ts';
import { lienDesinscription as lienVote } from '../annonce-vote/contenu.ts';

const noel = CAMPAGNES['noel-2026'];
const LIEN = 'https://x/d?u=1&t=2';

test('le bilan ouvre la liste de qui a lu, et manque chez qui n’en aura pas', () => {
  const lecteur = noel({ ville: 'Bordeaux', lues: 42 }, LIEN);
  assert.match(lecteur.texte, /^Joyeux Noël ! Cinq nouveautés/);
  assert.match(lecteur.texte, /Ton année sur Bordeaux\nTu as lu 42 histoires en 2026/);

  const nouveau = noel({ ville: 'Bordeaux', lues: 4 }, LIEN);
  assert.match(nouveau.texte, /^Joyeux Noël ! Quatre nouveautés/);
  assert.ok(!nouveau.texte.includes('bilan') && !nouveau.html.includes('Ton année'));
});

test('sans ville, aucune phrase ne reste en suspens', () => {
  const { texte, html } = noel({ ville: null, lues: 12 }, LIEN);
  assert.match(texte, /Ton année sur Anecto/);
  assert.ok(!/null|undefined/.test(texte + html));
});

test('ville et lien échappés, désinscription présente dans les deux versions', () => {
  const { texte, html } = noel({ ville: '<b>L\'Haÿ & "Co"</b>', lues: 9 }, LIEN);
  assert.ok(!html.includes('<b>L'));
  assert.match(html, /href="https:\/\/x\/d\?u=1&amp;t=2"/);
  assert.ok(texte.includes(LIEN));
  assert.ok(!`${texte}${html}`.includes('—'));
});

test('même lien de désinscription que les annonces de vote', async () => {
  const id = '123e4567-e89b-12d3-a456-426614174000';
  assert.equal(await lienDesinscription('https://x', id, 's'), await lienVote('https://x', id, 's'));
});
