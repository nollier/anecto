import assert from 'node:assert/strict';
import { test } from 'node:test';
import { corpsLisible, motifAutomatique } from './tri.ts';

const nous = 'nous@exemple.fr';

test('garde ce qu\'une personne écrit', () => {
  assert.equal(motifAutomatique({ de: 'lea@exemple.fr', entetes: {} }, nous), null);
  assert.equal(motifAutomatique({ de: 'lea@exemple.fr', entetes: { 'auto-submitted': 'no' } }, nous), null);
  assert.equal(motifAutomatique({ de: 'noreplya@exemple.fr', entetes: {} }, nous), null);
});

test('écarte les envois automatiques', () => {
  for (const de of ['no-reply@x.fr', 'noreply+12@x.fr', 'MAILER-DAEMON@x.fr', 'Nous@exemple.fr', '']) {
    assert.ok(motifAutomatique({ de, entetes: {} }, nous), de);
  }
  for (const entetes of [{ 'auto-submitted': 'auto-replied' }, { precedence: 'bulk' }, { 'list-unsubscribe': '<x>' }]) {
    assert.ok(motifAutomatique({ de: 'a@x.fr', entetes: entetes as Record<string, string> }, nous));
  }
});

test('lit le texte, sinon le HTML, et coupe les longs messages', () => {
  assert.equal(corpsLisible('Bonjour\r\n\r\n\r\n\r\nLéa', '<p>non</p>'), 'Bonjour\n\nLéa');
  assert.equal(corpsLisible('', '<style>p{}</style><p>Une &amp; deux</p><p>fin</p>'), 'Une & deux\nfin');
  assert.match(corpsLisible('a'.repeat(9000), undefined), /\[message coupé\]$/);
});
