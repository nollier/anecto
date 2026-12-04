// node --experimental-strip-types --test \
//   supabase/functions/generate-anecdote/consigneImage.test.ts

import { test } from 'node:test';
import assert from 'node:assert/strict';
import { consignePrompt, normaliserConsigne, TYPES_IMAGE } from './consigneImage.ts';

const MOMIES = { city: 'Bordeaux', title: 'Les momies de Saint-Michel' };

test('une réponse complète donne une consigne pour GrokBot', () => {
  const c = normaliserConsigne(
    {
      sujet_visuel: "Les momies exposées debout dans la crypte de l'église Saint-Michel de Bordeaux.",
      types_acceptes: ['carte_postale', 'photo ancienne', 'inconnu'],
      a_eviter: ['le clocher Saint-Michel seul', 'la façade'],
      recherches: ['momies Saint-Michel Bordeaux', 'mummies Saint-Michel Bordeaux'],
    },
    MOMIES,
  );
  assert.ok(c);
  assert.equal(c.sujet_visuel, "Les momies exposées debout dans la crypte de l'église Saint-Michel de Bordeaux");
  assert.deepEqual(c.types_acceptes, ['carte_postale', 'photo_ancienne']);
  assert.match(c.consigne, /Image à trouver : Les momies/);
  assert.match(c.consigne, /À éviter : le clocher Saint-Michel seul/);
  assert.match(c.consigne, /« mummies Saint-Michel Bordeaux »/);
  assert.match(c.consigne, /Si aucune image ne montre ce sujet, ne propose rien/);
});

test('sans sujet ou sans recherche : pas de consigne', () => {
  assert.equal(normaliserConsigne({ sujet_visuel: '', recherches: ['x y'] }, MOMIES), null);
  assert.equal(normaliserConsigne({ sujet_visuel: 'Les momies de la crypte', recherches: [] }, MOMIES), null);
  assert.equal(normaliserConsigne(null, MOMIES), null);
});

test('les noms de fichier et URL inventés sont retirés', () => {
  const c = normaliserConsigne(
    {
      sujet_visuel: 'Les momies de la crypte Saint-Michel',
      recherches: ['File:Momies.jpg', 'https://commons.wikimedia.org/x', 'momies Bordeaux', 'momies bordeaux'],
    },
    MOMIES,
  );
  assert.ok(c);
  assert.deepEqual(c.recherches, ['momies Bordeaux']);
});

test('sans type reconnu : tous les types restent possibles', () => {
  const c = normaliserConsigne(
    { sujet_visuel: 'Les momies de la crypte Saint-Michel', types_acceptes: ['vidéo'], recherches: ['momies Bordeaux'] },
    MOMIES,
  );
  assert.deepEqual(c?.types_acceptes, [...TYPES_IMAGE]);
});

test('le prompt contient le texte et demande du json', () => {
  const p = consignePrompt({ ...MOMIES, hook: 'Accroche', body: 'Corps du texte', period: '1791', monument: null });
  assert.match(p, /TITRE : Les momies de Saint-Michel/);
  assert.match(p, /Corps du texte/);
  assert.match(p, /json/);
});
