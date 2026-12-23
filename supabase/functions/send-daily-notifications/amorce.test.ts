import { test } from 'node:test';
import assert from 'node:assert/strict';
import { amorce, anniversaire } from './amorce.ts';

const BASE = { ville: 'Bordeaux', titre: 'Le secret du pont', quiz: false, jour: '2026-12-24' };

test('un jour ordinaire : la ville, le titre, et une phrase qui tourne', () => {
  const titres = new Set<string>();
  for (let j = 10; j < 14; j++) {
    const { title, body } = amorce({ ...BASE, jour: `2026-11-${j}` });
    titres.add(title);
    assert.ok(title.includes('Bordeaux'));
    assert.equal(body, "Aujourd'hui, on découvre « Le secret du pont ».");
  }
  assert.equal(titres.size, 4);
});

test('la date de l’événement, seulement le bon jour et après 50 ans', () => {
  assert.equal(anniversaire('1390-12-24', '2026-12-24'), '24 décembre');
  assert.equal(anniversaire('0397-11-08', '2026-11-08'), '8 novembre');
  assert.equal(anniversaire('1865-01-01', '2027-01-01'), '1er janvier');
  assert.equal(anniversaire('1390-12-24', '2026-12-23'), null);
  assert.equal(anniversaire('1977-12-24', '2026-12-24'), null);
  assert.equal(anniversaire('1976-12-24', '2026-12-24'), '24 décembre');
  assert.equal(anniversaire(null, '2026-12-24'), null);
});

test('une seule raison d’ouvrir, dans l’ordre : série, choix, anniversaire, question', () => {
  const tout = { ...BASE, dateEvenement: '1390-12-24', choisie: true, serieASauver: 12 };
  assert.equal(amorce(tout).title, 'Ton joker garde ta série de 12 jours');
  assert.equal(amorce({ ...tout, serieASauver: null }).title, "L'histoire que tu as choisie est prête");
  assert.equal(amorce({ ...tout, serieASauver: null, choisie: false }).title, "Bordeaux : c'était un 24 décembre");
  assert.match(amorce({ ...BASE, quiz: true }).title, /^Vrai ou faux/);
});

test('jour de quiz : le titre n’apparaît jamais, quelle que soit la raison', () => {
  for (const plus of [{}, { choisie: true }, { dateEvenement: '1390-12-24' }, { serieASauver: 5 }]) {
    const { title, body } = amorce({ ...BASE, quiz: true, ...plus });
    assert.ok(!`${title} ${body}`.includes('Le secret du pont'), title);
  }
});

test('titres assez courts pour un écran verrouillé', () => {
  const long = { ...BASE, ville: 'Saint-Jean-de-Luz' };
  for (const plus of [{ choisie: true, quiz: true }, { dateEvenement: '1390-12-24' }, { serieASauver: 365 }]) {
    assert.ok(amorce({ ...long, ...plus }).title.length <= 50);
  }
});

test('base pas encore migrée : les champs manquent, le texte habituel part', () => {
  const { title } = amorce({ ...BASE, dateEvenement: undefined, serieASauver: undefined });
  assert.ok(title.includes('Bordeaux'));
});

test('avant le 24 décembre, le texte reste celui d’avant', () => {
  const veille = { ...BASE, jour: '2026-12-23' };
  const tout = { dateEvenement: '1390-12-23', choisie: true, serieASauver: 12 };
  assert.deepEqual(amorce({ ...veille, ...tout }), amorce(veille));
  assert.deepEqual(amorce({ ...veille, ...tout, quiz: true }), amorce({ ...veille, quiz: true }));
});
