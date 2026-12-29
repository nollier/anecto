import { test } from 'node:test';
import assert from 'node:assert/strict';
import { lireRefus, motifRefus } from './refus.ts';

const NOUS = 'anecto@exemple.org';

function retour(options: { bloc?: string; de?: string } = {}): Uint8Array {
  const bloc = options.bloc ?? [
    'Final-Recipient: rfc822; Lecteur@exemple.fr',
    'Original-Recipient: rfc822;lecteur@exemple.fr',
    'Action: failed',
    'Status: 5.7.1',
    'Remote-MTA: dns; smtp-in.exemple.fr',
    'Diagnostic-Code: smtp; 550 5.7.1 Email 4abc',
    '    rejected per SPAM policy',
  ].join('\r\n');
  return new TextEncoder().encode([
    'From: MAILER-DAEMON@smtp.exemple.org (Mail Delivery System)',
    'Subject: Undelivered Mail Returned to Sender',
    'Auto-Submitted: auto-replied',
    'Content-Type: multipart/report; report-type=delivery-status;',
    '\tboundary="4jz9.1/smtp.exemple.org"',
    '',
    '--4jz9.1/smtp.exemple.org',
    'Content-Type: text/plain; charset=us-ascii',
    '',
    "I'm sorry to have to inform you that your message could not be delivered.",
    '',
    '--4jz9.1/smtp.exemple.org',
    'Content-Description: Delivery report',
    'Content-Type: message/delivery-status',
    '',
    'Reporting-MTA: dns; smtp.exemple.org',
    'Arrival-Date: Tue, 29 Dec 2026 12:15:06 +0100 (CET)',
    '',
    bloc,
    '',
    '--4jz9.1/smtp.exemple.org',
    'Content-Type: message/rfc822',
    '',
    `From: Anecto <${options.de ?? NOUS}>`,
    'To: lecteur@exemple.fr',
    'Subject: Lyon',
    '',
    'Bonjour',
    '--4jz9.1/smtp.exemple.org--',
    '',
  ].join('\r\n'));
}

test('retour Postfix : adresse, code et motif, diagnostic replié compris', () => {
  assert.deepEqual(lireRefus(retour(), NOUS), [{
    adresse: 'lecteur@exemple.fr',
    code: '5.7.1',
    motif: 'reputation',
    diagnostic: 'smtp; 550 5.7.1 Email 4abc rejected per SPAM policy',
  }]);
});

test('plusieurs adresses dans un même retour, et un simple retard ne compte pas', () => {
  const bloc = [
    'Final-Recipient: rfc822; a@exemple.fr\r\nAction: failed\r\nStatus: 5.1.1',
    'Final-Recipient: rfc822; b@exemple.fr\r\nAction: delayed\r\nStatus: 4.4.1',
    'Final-Recipient: rfc822; c@exemple.fr\r\nAction: failed\r\nStatus: 5.2.2',
  ].join('\r\n\r\n');
  assert.deepEqual(
    lireRefus(retour({ bloc }), NOUS).map((r) => [r.adresse, r.motif]),
    [['a@exemple.fr', 'inexistante'], ['c@exemple.fr', 'autre']]
  );
});

test('un retour dont l’original ne vient pas de nous est ignoré', () => {
  assert.deepEqual(lireRefus(retour({ de: 'autre@exemple.com' }), NOUS), []);
});

test('un email ordinaire ne donne rien', () => {
  const email = new TextEncoder().encode('From: a@exemple.fr\r\nSubject: Merci\r\n\r\nStatus: 5.1.1\r\n');
  assert.deepEqual(lireRefus(email, NOUS), []);
});

test('motifs', () => {
  assert.equal(motifRefus('5.1.1', 'smtp; 550 5.1.1 User unknown'), 'inexistante');
  assert.equal(motifRefus('5.5.0', 'smtp; 550 5.5.0 Requested action not taken: mailbox unavailable'), 'inexistante');
  assert.equal(motifRefus('5.4.4', 'Host or domain name not found'), 'inexistante');
  assert.equal(motifRefus('5.1.1', 'smtp; 550 rejected as spam'), 'reputation');
  assert.equal(motifRefus('5.0.0', 'smtp; 554 blocked, see our policy'), 'reputation');
  assert.equal(motifRefus('5.2.2', 'smtp; 552 mailbox full'), 'autre');
  assert.equal(motifRefus('4.4.1', 'smtp; user unknown'), 'autre');
  assert.equal(motifRefus('', ''), 'autre');
});
