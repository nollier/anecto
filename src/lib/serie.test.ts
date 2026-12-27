import { test } from 'node:test';
import assert from 'node:assert/strict';
import { dateLocale, joursLus, libelleJoker, lundi, semaineEnCours, semaineEnMots } from './serie.ts';

// Jeudi 5 mars 2026.
const JEUDI = new Date(2026, 2, 5, 9, 30);
const base = { serie: 6, joker_disponible: true, joker_jour: null, joker_retour: null, joker_en_jeu: false };

test('joker en réserve : annoncé dès deux jours de série', () => {
  assert.match(libelleJoker(base, JEUDI)!, /^1 joker en réserve/);
  assert.equal(libelleJoker({ ...base, serie: 1 }, JEUDI), null);
});

test('joker utilisé hier, puis plus tôt dans la semaine', () => {
  const pris = { ...base, joker_disponible: false };
  assert.equal(
    libelleJoker({ ...pris, joker_jour: '2026-03-04', joker_retour: '2026-03-11' }, JEUDI),
    'Hier manqué : ton joker a sauvé ta série. Il revient mercredi.',
  );
  assert.equal(
    libelleJoker({ ...pris, joker_jour: '2026-02-27', joker_retour: '2026-03-06' }, JEUDI),
    'Joker utilisé vendredi. Il revient demain.',
  );
});

test('un joker pris par une série précédente n’est pas crédité à celle-ci', () => {
  assert.equal(
    libelleJoker({ ...base, joker_disponible: false, joker_retour: '2026-03-07' }, JEUDI),
    'Joker déjà utilisé. Il revient samedi.',
  );
});

test('hier manqué, pas encore lu', () => {
  assert.match(libelleJoker({ ...base, joker_en_jeu: true }, JEUDI)!, /^Hier manqué\. Lis/);
});

test('série à zéro, ou base sans le joker : rien', () => {
  assert.equal(libelleJoker({ ...base, serie: 0 }, JEUDI), null);
  assert.equal(libelleJoker({ serie: 6 }, JEUDI), null);
});

test('dateLocale passe les mois', () => {
  assert.equal(dateLocale(new Date(2026, 2, 1), -1), '2026-02-28');
});

// Un dimanche, le jour où une semaine qui commencerait le dimanche se tromperait.
const dimanche = new Date(2026, 11, 27, 13, 0);

test('la semaine va du lundi au dimanche', () => {
  assert.equal(lundi(dimanche), '2026-12-21');
  assert.equal(lundi(new Date(2026, 11, 28, 0, 5)), '2026-12-28');
  const jours = semaineEnCours([], null, dimanche);
  assert.equal(jours.map((j) => j.lettre).join(''), 'LMMJVSD');
  assert.equal(jours[6].date, '2026-12-27');
});

test('lu, sauvé par le joker, manqué, à venir', () => {
  const vendredi = new Date(2026, 11, 25, 9, 0);
  const jours = semaineEnCours(['2026-12-21', '2026-12-22', '2026-12-24'], '2026-12-23', vendredi);
  assert.deepEqual(jours.map((j) => j.etat), ['lu', 'lu', 'joker', 'lu', 'attente', 'attente', 'attente']);
  assert.equal(semaineEnCours([], null, vendredi)[0].etat, 'manque');
  assert.equal(semaineEnMots(jours), 'Cette semaine, lu : lundi, mardi, jeudi. Sauvé par le joker : mercredi.');
});

test('une anecdote rattrapée plus tard ne compte pas comme un jour lu', () => {
  const lu = (jour: number, heure = 21) => new Date(2026, 11, jour, heure).toISOString();
  assert.deepEqual(
    joursLus([
      { sent_on: '2026-12-21', read_at: lu(21) },
      { sent_on: '2026-12-22', read_at: lu(24) },
      { sent_on: '2026-12-23', read_at: null },
      { sent_on: null, read_at: lu(23) },
    ]),
    ['2026-12-21'],
  );
});
