import { test } from 'node:test';
import assert from 'node:assert/strict';
import { anneeDuBilan, bilanMontrable, chiffresBilan, libelleLues, phraseBilan } from './bilan.ts';
import { jourEtMois, libelleAnniversaire } from './anniversaire.ts';

const B = {
  annee: 2026, lues: 42, jours: 40, ville: 'Bordeaux', villes: 1, record: 18,
  quiz_repondus: 9, quiz_bonnes: 6, adorees: 12,
};

test('du 20 décembre au 10 janvier, et la bonne année', () => {
  assert.equal(anneeDuBilan(new Date(2026, 11, 19)), null);
  assert.equal(anneeDuBilan(new Date(2026, 11, 20)), 2026);
  assert.equal(anneeDuBilan(new Date(2026, 11, 31, 23, 59)), 2026);
  assert.equal(anneeDuBilan(new Date(2027, 0, 1)), 2026);
  assert.equal(anneeDuBilan(new Date(2027, 0, 10, 23, 59)), 2026);
  assert.equal(anneeDuBilan(new Date(2027, 0, 11)), null);
});

test('montré à partir de cinq histoires', () => {
  assert.equal(bilanMontrable(B), true);
  assert.equal(bilanMontrable({ ...B, lues: 4 }), false);
  assert.equal(bilanMontrable({ ...B, ville: null }), false);
  assert.equal(bilanMontrable(null), false);
});

test('trois chiffres au plus, sans zéro, et accordés', () => {
  assert.deepEqual(chiffresBilan(B).map((c) => c.valeur), ['18', '6/9', '12']);
  const maigre = { ...B, record: 1, quiz_repondus: 3, quiz_bonnes: 1, adorees: 1, jours: 6 };
  assert.deepEqual(chiffresBilan(maigre), [
    { valeur: '1/3', libelle: 'bonne réponse au Vrai ou faux' },
    { valeur: '1', libelle: 'histoire adorée' },
    { valeur: '6', libelle: 'jours de lecture' },
  ]);
  assert.deepEqual(chiffresBilan({ ...B, record: 0, quiz_repondus: 0, quiz_bonnes: 0, adorees: 0, jours: 1 }), []);
  assert.ok(!chiffresBilan({ ...B, quiz_bonnes: 0 }).some((c) => c.valeur.startsWith('0')));
});

test('la phrase à envoyer dit les villes quand il y en a plusieurs', () => {
  assert.equal(libelleLues({ ...B, villes: 3 }), 'histoires lues dans 3 villes');
  assert.equal(
    phraseBilan(B),
    "Mon année 2026 sur Bordeaux : 42 histoires lues, 18 jours d'affilée. Et toi, tu connais les histoires de ta ville ?",
  );
  assert.ok(!phraseBilan({ ...B, record: 1 }).includes("d'affilée"));
});

test('anniversaire : seulement quand la base le dit', () => {
  const a = { date_evenement: '1390-12-24', anniversaire: 636 };
  assert.equal(libelleAnniversaire(a), "C'était un 24 décembre, il y a 636 ans");
  assert.equal(libelleAnniversaire({ ...a, anniversaire: null }), null);
  assert.equal(libelleAnniversaire({}), null);
  assert.equal(jourEtMois('1865-01-01'), '1er janvier');
  assert.equal(jourEtMois('n’importe quoi'), null);
});
