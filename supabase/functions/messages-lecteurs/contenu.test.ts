import assert from 'node:assert/strict';
import { test } from 'node:test';
import { emailBrouillons, emailReponse, type Message } from './contenu.ts';

const message: Message = {
  jeton: '11111111-1111-4111-8111-111111111111',
  source: 'email',
  expediteur: 'lea@exemple.fr',
  sujet: 'Une <b>question</b>',
  message: 'Bonjour <script>alert(1)</script>',
  recu_at: '2026-12-25T10:00:00Z',
  verification: 'Vérifié.',
  brouillon: 'Merci Léa.',
};

test("l'alerte montre le message, la réponse et le bouton", () => {
  const { sujet, texte, html } = emailBrouillons([message], 'https://exemple.fr/repondre/');
  assert.equal(sujet, 'Anecto : un lecteur attend ta réponse');
  for (const corps of [texte, html]) {
    assert.match(corps, /Bonjour/);
    assert.match(corps, /Merci Léa\./);
    assert.match(corps, /https:\/\/exemple\.fr\/repondre\/#t=11111111-1111-4111-8111-111111111111/);
  }
  assert.match(html, />Envoyer<\/a>/);
  assert.doesNotMatch(html, /<script>|<b>/);
});

test('la réponse reprend le sujet et cite le message', () => {
  const { sujet, texte, html } = emailReponse(message, 'Merci.');
  assert.equal(sujet, 'Re: Une <b>question</b>');
  assert.match(texte, /^Merci\.\n\nTon message :\n> Bonjour/);
  assert.doesNotMatch(html, /<script>/);
  assert.equal(emailReponse({ ...message, sujet: 'RE: x' }, 'a').sujet, 'RE: x');
  assert.equal(emailReponse({ ...message, source: 'idee', sujet: 'autre' }, 'a').sujet, 'Anecto : réponse à ton message');
});

test('aucun tiret cadratin', () => {
  const a = emailBrouillons([message, message], 'p');
  const b = emailReponse(message, 'Merci.');
  assert.doesNotMatch([a.sujet, a.texte, a.html, b.sujet, b.texte, b.html].join(), /\u2014/);
});
