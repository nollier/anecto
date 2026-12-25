import assert from 'node:assert/strict';
import { test } from 'node:test';
import { ClientImap, dateImap, nouveauxMessages } from './imap.ts';

const enc = new TextEncoder();

/** Serveur factice : répond selon la commande, par morceaux de `pas` octets. */
function serveur(repondre: (commande: string) => string, pas = 7) {
  let file = enc.encode('* OK prêt\r\n');
  const recues: string[] = [];
  return {
    recues,
    async read(tampon: Uint8Array) {
      if (file.length === 0) return null;
      const n = Math.min(pas, file.length, tampon.length);
      tampon.set(file.subarray(0, n));
      file = file.slice(n);
      return n;
    },
    async write(octets: Uint8Array) {
      const [etiquette, ...reste] = new TextDecoder().decode(octets).trimEnd().split(' ');
      const commande = reste.join(' ');
      recues.push(commande);
      const suite = enc.encode(repondre(commande).replaceAll('@@', etiquette));
      const tout = new Uint8Array(file.length + suite.length);
      tout.set(file);
      tout.set(suite, file.length);
      file = tout;
      return octets.length;
    },
  };
}

const MESSAGE = 'Subject: Été\r\n\r\nA9 OK piège\r\n* SEARCH 99\r\nfin {3}\r\n';

function boite(commande: string): string {
  if (commande.startsWith('LOGIN')) return '@@ OK connecté\r\n';
  if (commande.startsWith('EXAMINE')) return '* 3 EXISTS\r\n* OK [UIDVALIDITY 42] ok\r\n@@ OK [READ-ONLY]\r\n';
  if (commande.startsWith('UID SEARCH')) return '* SEARCH 12 10 11\r\n@@ OK\r\n';
  if (commande.startsWith('UID FETCH')) {
    return `* 1 FETCH (UID 10 BODY[]<0> {${enc.encode(MESSAGE).length}}\r\n${MESSAGE})\r\n@@ OK\r\n`;
  }
  return '@@ OK\r\n';
}

const options = { depuis: new Date('2026-12-20T00:00:00Z'), max: 1, octetsMax: 1000 };

test('relève les seuls messages inconnus, du plus ancien au plus récent', async () => {
  const s = serveur(boite);
  const { messages, restants } = await nouveauxMessages(
    new ClientImap(s),
    { utilisateur: 'a@b.fr', motDePasse: 'x"y\\z' },
    { ...options, connus: async () => new Set(['42-10']) }
  );
  assert.deepEqual(messages.map((m) => m.cle), ['42-11']);
  assert.equal(new TextDecoder().decode(messages[0].brut), MESSAGE);
  assert.equal(restants, 1);
  assert.equal(s.recues[0], 'LOGIN "a@b.fr" "x\\"y\\\\z"');
});

test("n'écrit jamais dans la boîte", async () => {
  const s = serveur(boite);
  await nouveauxMessages(new ClientImap(s), { utilisateur: 'a', motDePasse: 'b' }, { ...options, max: 5, connus: async () => new Set() });
  assert.ok(s.recues.includes('EXAMINE INBOX'));
  assert.ok(s.recues.every((c) => /^(LOGIN|EXAMINE|UID SEARCH|UID FETCH \d+ \(UID BODY\.PEEK)/.test(c)));
});

test('un mot de passe refusé lève une erreur qui ne le contient pas', async () => {
  const s = serveur(() => '@@ NO identifiants invalides\r\n');
  await assert.rejects(new ClientImap(s).ouvrir('a', 'secret'), (e: Error) => {
    assert.match(e.message, /LOGIN refusé/);
    assert.doesNotMatch(e.message, /secret/);
    return true;
  });
});

test('un mot de passe avec un saut de ligne ne peut pas injecter de commande', async () => {
  await assert.rejects(new ClientImap(serveur(boite)).ouvrir('a', 'b\r\nA2 DELETE INBOX'), /invalide/);
});

test('une coupure du serveur lève une erreur', async () => {
  await assert.rejects(new ClientImap(serveur(() => '')).ouvrir('a', 'b'), /fermée/);
});

test('date IMAP', () => {
  assert.equal(dateImap(new Date('2026-12-05T10:00:00Z')), '5-Dec-2026');
});
