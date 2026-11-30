import { test } from 'node:test';
import assert from 'node:assert/strict';
import { messageRelance } from './message.ts';

const LIEN = 'https://exemple.supabase.co/functions/v1/desinscription?u=abc&t=def';

test('le message porte la désinscription et aucun lien nollier.github.io', () => {
  const { texte, html, sujet } = messageRelance({ ville: 'Lyon', en_attente: 6 }, LIEN);
  assert.match(sujet, /6 anecdotes sur Lyon/);
  assert.match(texte, /Ne plus recevoir ces e-mails : https:\/\/exemple\.supabase\.co/);
  assert.match(html, /desinscription\?u=abc&amp;t=def/);
  assert.equal(`${texte}\n${html}`.includes('nollier.github.io'), false);
  assert.match(texte, /apps\.apple\.com/);
  assert.match(texte, /play\.google\.com/);
});

test('le nom de ville est échappé dans le HTML', () => {
  const { html } = messageRelance({ ville: 'Lyon <script>', en_attente: 5 }, LIEN);
  assert.equal(html.includes('<script>'), false);
  assert.match(html, /Lyon &lt;script&gt;/);
});
