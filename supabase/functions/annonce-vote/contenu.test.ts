import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  dernierJour,
  jetonDesinscription,
  messageEmail,
  messagePush,
} from './contenu.ts';

const campagne = {
  numero: 1,
  // Minuit le 15 décembre à Paris = 23 h UTC le 14.
  fin: '2026-12-14T23:00:00Z',
  options: [
    { libelle: 'Suivre 2 villes', description: 'Ta ville et une autre' },
    { libelle: 'Des images dans les anecdotes', description: null },
    { libelle: 'Sauvegarder mes favorites', description: 'Pour les relire' },
  ],
};

test('le dernier jour de vote est la veille de la fin exclusive', () => {
  assert.equal(dernierJour(campagne.fin), '14 décembre');
  assert.equal(dernierJour('2027-01-01T23:00:00Z'), '1er janvier');
});

test('le push énumère les options et la date', () => {
  const { title, body } = messagePush(campagne);
  assert.equal(title, 'À toi de choisir la prochaine nouveauté');
  assert.equal(
    body,
    "Suivre 2 villes, des images dans les anecdotes ou sauvegarder mes favorites ? Le vote est ouvert jusqu'au 14 décembre."
  );
});

test("l'email liste les options et porte le lien de désinscription", () => {
  const { texte, html } = messageEmail(campagne, 'https://x/desinscription-annonces?u=a&t=b');
  assert.match(texte, /Le premier vote est ouvert/);
  assert.match(texte, /- Suivre 2 villes : Ta ville et une autre/);
  assert.match(texte, /- Des images dans les anecdotes\n/);
  assert.match(html, /u=a&amp;t=b/);
  assert.doesNotMatch(texte + html, /—/);
});

test('le jeton dépend du compte et du secret', async () => {
  const a = await jetonDesinscription('compte-a', 'secret');
  assert.equal(a.length, 32);
  assert.equal(a, await jetonDesinscription('compte-a', 'secret'));
  assert.notEqual(a, await jetonDesinscription('compte-b', 'secret'));
  assert.notEqual(a, await jetonDesinscription('compte-a', 'autre'));
});

test("avec une nouveauté livrée, l'email l'annonce avant le vote", () => {
  const c = { ...campagne, numero: 2, nouveaute: { libelle: 'Des images dans les anecdotes', numeroVote: 1 } };
  const { sujet, texte, html } = messageEmail(c, 'https://x/d');
  assert.match(sujet, /des images dans les anecdotes, c'est disponible/);
  assert.ok(texte.indexOf("C'est disponible") < texte.indexOf('Un nouveau vote est ouvert'));
  assert.match(texte, /mets à jour Anecto/);
  assert.match(html, /apps\.apple\.com/);
  assert.match(html, /play\.google\.com/);
  const push = messagePush(c);
  assert.match(push.title, /Nouveau dans Anecto/);
  assert.match(push.body, /Mets à jour/);
  assert.doesNotMatch(texte + html + push.body, /—/);
});

test("sans nouveauté livrée, l'email reste celui d'un simple vote", () => {
  const { sujet, html } = messageEmail({ ...campagne, numero: 2, nouveaute: null }, 'https://x/d');
  assert.equal(sujet, 'Anecto : à toi de choisir la prochaine nouveauté');
  assert.doesNotMatch(html, /App Store/);
});

test('le rappel liste les options sans résultat et garde la désinscription', async () => {
  const { messageRappelEmail } = await import('./contenu.ts');
  const { sujet, texte, html } = messageRappelEmail(
    campagne,
    'https://x/desinscription?u=1&t=2',
    new Date('2026-12-14T08:00:00Z')
  );
  assert.equal(sujet, 'Anecto : dernier jour pour voter');
  assert.match(texte, /ce soir minuit/);
  assert.match(texte, /- Suivre 2 villes : Ta ville et une autre/);
  assert.doesNotMatch(texte, /%/);
  assert.match(html, /u=1&amp;t=2/);
});

test('avant le jour de clôture, le rappel donne la date et jamais « ce soir »', async () => {
  const { messageRappelEmail } = await import('./contenu.ts');
  const c = { ...campagne, numero: 3, fin: '2027-01-04T23:00:00Z' };
  const avant = messageRappelEmail(c, 'https://x/d', new Date('2027-01-01T08:00:00Z'));
  assert.equal(avant.sujet, "Anecto : tu as jusqu'au 4 janvier pour voter");
  assert.match(avant.texte, /^Le vote se termine lundi 4 janvier à 23 h 59\n/);
  assert.match(avant.texte, /jusqu'au lundi 4 janvier, 23 h 59, pour choisir/);
  assert.match(avant.html, /Clôture lundi 4 janvier à 23 h 59/);
  assert.doesNotMatch(avant.sujet + avant.texte + avant.html, /ce soir|dernier jour/);
  // 23 h 30 UTC le 3 = déjà le 4 à Paris.
  const jourJ = messageRappelEmail(c, 'https://x/d', new Date('2027-01-03T23:30:00Z'));
  assert.equal(jourJ.sujet, 'Anecto : dernier jour pour voter');
  assert.match(jourJ.texte, /jusqu'à ce soir minuit/);
});

test("le bouton des emails de vote ouvre l'app sur la Communauté", async () => {
  const { messageRappelEmail, LIEN_OUVRIR_COMMUNAUTE } = await import('./contenu.ts');
  for (const m of [messageEmail(campagne, 'https://x/d'), messageRappelEmail(campagne, 'https://x/d')]) {
    assert.match(m.html, new RegExp(`<a href="${LIEN_OUVRIR_COMMUNAUTE.replace(/[.?]/g, '\\$&')}"[^>]*>Voter dans l'app</a>`));
    assert.match(m.texte, /Voter dans l'app : https:\/\/nollier\.github\.io\/anecto\/ouvrir\//);
  }
});
