import { test } from 'node:test';
import assert from 'node:assert/strict';
import { mailRelance, palierValide, pushRelance } from './message.ts';

const LIEN = 'https://exemple.supabase.co/functions/v1/desinscription?u=abc&t=def';

test('le premier palier annonce que l\'anecdote attend', () => {
  const { title, body } = pushRelance('Bordeaux', 1);
  assert.match(title, /Ton anecdote sur Bordeaux t'attend/);
  assert.ok(body.length > 0);
});

test('chaque palier a son propre texte', () => {
  const titres = new Set([1, 2, 3].map((p) => pushRelance('Lyon', p).title));
  assert.equal(titres.size, 3);
});

test('un palier hors bornes retombe sur 1 ou 3', () => {
  assert.equal(palierValide(0), 1);
  assert.equal(palierValide(7), 3);
});

test("l'email porte la désinscription et les deux stores", () => {
  const { sujet, texte, html } = mailRelance('Lyon', 1, LIEN);
  assert.match(sujet, /Lyon/);
  assert.match(texte, /Ne plus recevoir ces e-mails : https:\/\/exemple\.supabase\.co/);
  assert.match(html, /desinscription\?u=abc&amp;t=def/);
  assert.match(texte, /apps\.apple\.com/);
  assert.match(texte, /play\.google\.com/);
});

test('le nom de ville est échappé dans le HTML', () => {
  const { html } = mailRelance('Lyon <script>', 2, LIEN);
  assert.equal(html.includes('<script>'), false);
  assert.match(html, /Lyon &lt;script&gt;/);
});
