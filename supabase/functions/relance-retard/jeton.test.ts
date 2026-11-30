import { test } from 'node:test';
import assert from 'node:assert/strict';
import { entetesDesinscription, jetonRelance, lienDesinscriptionRelance } from './jeton.ts';
import { jetonRelance as jetonDesinscription } from '../desinscription/jeton.ts';

const COMPTE = '123e4567-e89b-12d3-a456-426614174000';

test('le jeton dépend du compte et du secret, et ne contient pas le secret', async () => {
  const a = await jetonRelance(COMPTE, 'secret-environnement');
  assert.equal(a.length, 64);
  assert.match(a, /^[0-9a-f]{64}$/);
  assert.equal(a, await jetonRelance(COMPTE, 'secret-environnement'));
  assert.notEqual(a, await jetonRelance('autre-compte', 'secret-environnement'));
  assert.notEqual(a, await jetonRelance(COMPTE, 'autre-secret'));
  assert.equal(a.includes('secret'), false);
});

test('la fonction de désinscription calcule le même jeton', async () => {
  const secret = 'secret-environnement';
  assert.equal(await jetonRelance(COMPTE, secret), await jetonDesinscription(COMPTE, secret));
});

test('le lien pointe vers la fonction desinscription, sans secret ni page github', async () => {
  const lien = await lienDesinscriptionRelance(
    'https://exemple.supabase.co/functions/v1/',
    COMPTE,
    'secret-environnement',
  );
  const url = new URL(lien);
  assert.equal(url.origin + url.pathname, 'https://exemple.supabase.co/functions/v1/desinscription');
  assert.equal(url.searchParams.get('u'), COMPTE);
  assert.equal(url.searchParams.get('t'), await jetonRelance(COMPTE, 'secret-environnement'));
  assert.equal(lien.includes('secret-environnement'), false);
  assert.equal(lien.includes('nollier.github.io'), false);
});

test('List-Unsubscribe et List-Unsubscribe-Post tiennent sur une ligne', async () => {
  const lien = await lienDesinscriptionRelance('https://exemple.supabase.co/functions/v1', COMPTE, 's');
  const entetes = entetesDesinscription(lien);
  assert.equal(entetes['List-Unsubscribe'], `<${lien}>`);
  assert.equal(entetes['List-Unsubscribe-Post'], 'List-Unsubscribe=One-Click');
  assert.equal(Object.values(entetes).some((v) => /[\r\n]/.test(v)), false);
});

test('un secret vide est refusé', async () => {
  await assert.rejects(() => jetonRelance(COMPTE, ''));
});
