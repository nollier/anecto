import { test } from 'node:test';
import assert from 'node:assert/strict';
import { encoderCorpsBase64, partiesMime } from './encodage.ts';
import { messageRelance } from './message.ts';

const LIEN =
  'https://swvhclxwchrhyhtrvmhb.supabase.co/functions/v1/desinscription?u=123e4567-e89b-12d3-a456-426614174000&t=' +
  'ab'.repeat(32);

function decoderBase64(corps: string): string {
  return Buffer.from(corps.replace(/\r\n/g, ''), 'base64').toString('utf8');
}

test('le corps base64 décode le lien supabase.co intact, sans ligne commençant par un point', () => {
  const { texte, html } = messageRelance({ ville: 'Ville-test-Hugo', en_attente: 5 }, LIEN);
  const parties = partiesMime(texte, html);

  for (const partie of parties) {
    assert.equal(partie.transferEncoding, 'base64');
    for (const ligne of partie.content.split('\r\n')) {
      assert.equal(ligne.startsWith('.'), false);
      assert.equal(ligne.includes('.'), false);
    }
    const lu = decoderBase64(partie.content);
    assert.match(lu, /\.supabase\.co\/functions\/v1\/desinscription/);
    assert.equal(lu.includes('supabaseco'), false);
    assert.equal(lu.includes(LIEN.split('&t=')[0]), true);
  }
});

test('encoderCorpsBase64 est réversible, y compris avec des accents', () => {
  const source = 'Tu as 5 anecdotes en attente — ouvertures d’été.';
  assert.equal(decoderBase64(encoderCorpsBase64(source)), source);
});
