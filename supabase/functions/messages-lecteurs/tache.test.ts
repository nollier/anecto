import assert from 'node:assert/strict';
import { test } from 'node:test';
import { lancerTache, lireDepot, masquer, texteTache } from './tache.ts';

const acces = { url: 'https://exemple.fr/fire', jeton: 'j' };

test('adresses et numéros masqués, dates gardées', () => {
  assert.equal(
    masquer('lea.b+x@exemple.fr, 06 12 34 56 78 ou +33612345678, en 1653, le 25/12/2026'),
    '[adresse], [numéro] ou [numéro], en 1653, le 25/12/2026'
  );
});

test('la tâche reçoit le message et la clé, jamais une adresse', () => {
  const m = { source: 'email' as const, sujet: 'De lea@exemple.fr', message: 'Écris à lea@exemple.fr', recu_at: 'x', expediteur: 'lea@exemple.fr' };
  const texte = texteTache(m, 'cle-1', { anecdote: { city: 'Lille' } });
  assert.doesNotMatch(texte, /lea@/);
  assert.deepEqual(JSON.parse(texte).anecdote, { city: 'Lille' });
  assert.equal(JSON.parse(texte).cle, 'cle-1');
});

test('panne passagère réessayée, refus non', async () => {
  let appels = 0;
  const repondre = (...statuts: number[]) =>
    (async () => new Response('{}', { status: statuts[Math.min(appels++, statuts.length - 1)] })) as unknown as typeof fetch;
  await lancerTache(acces, 't', { fetch: repondre(503, 200), pause: 0 });
  assert.equal(appels, 2);
  appels = 0;
  await assert.rejects(lancerTache(acces, 't', { fetch: repondre(401), pause: 0 }), /401/);
  assert.equal(appels, 1);
  appels = 0;
  await assert.rejects(lancerTache(acces, 't', { fetch: repondre(500), pause: 0 }), /500/);
  assert.equal(appels, 3);
});

test('le dépôt est contrôlé', () => {
  const ok = { verification: 'Vu.', brouillon: 'Bonjour,\n\nMerci \u2014 vraiment.' };
  assert.deepEqual(lireDepot(ok, 'idee'), { lecteur: true, verification: 'Vu.', brouillon: 'Bonjour,\n\nMerci, vraiment.' });
  assert.equal(lireDepot({ ...ok, brouillon: ' ' }, 'idee'), null);
  assert.equal(lireDepot({ brouillon: 'x' }, 'idee'), null);
  assert.equal(lireDepot({ ...ok, brouillon: 'x'.repeat(5001) }, 'idee'), null);
  // Un message écrit dans l'app vient toujours d'un lecteur.
  assert.equal(lireDepot({ lecteur: false, verification: 'Pub' }, 'retour'), null);
  assert.equal(lireDepot({ lecteur: false, verification: 'Pub' }, 'email')?.lecteur, false);
});
