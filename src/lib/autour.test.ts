import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  autour, cadre, distanceM, endroits, endroitsDeVille, libelleDistance, lienPlan, lienTrajet, lireBalade, marquerLue,
  minutesAPied, photosEndroit, proposerBalade, villes, type LieuAnecdote,
} from './autour.ts';

// Place de la Bourse, à Bordeaux.
const ICI = { lat: 44.8412, lng: -0.57 };
const auNord = (metres: number) => ({ lat: ICI.lat + metres / 111_195, lng: ICI.lng });
const lieu = (id: string, metres: number, nom = id): LieuAnecdote => ({
  id, ...auNord(metres), lieu: nom, titre: `Histoire ${id}`, accroche: null, ville: 'Bordeaux', photo: null, lue: false,
});

test('une distance connue : Notre-Dame, tour Eiffel, 4,1 km', () => {
  const d = distanceM({ lat: 48.853, lng: 2.3499 }, { lat: 48.8584, lng: 2.2945 });
  assert.ok(Math.abs(d - 4100) < 60, String(d));
});

test('les libellés', () => {
  assert.equal(libelleDistance(20), 'Tu y es');
  assert.equal(libelleDistance(60), 'À 1 min à pied');
  assert.equal(libelleDistance(390), 'À 6 min à pied');
  assert.equal(minutesAPied(975), 15);
  assert.equal(libelleDistance(3420), 'À 3,4 km');
  assert.equal(libelleDistance(9980), 'À 10 km');
  assert.equal(libelleDistance(12_400), 'À 12 km');
});

test('position approximative : jamais de minutes, ni « Tu y es »', () => {
  assert.equal(libelleDistance(20, false), 'À moins de 1 km');
  assert.equal(libelleDistance(2100, false), 'À 2,1 km');
});

test('du plus proche au plus lointain, à un quart d’heure au plus', () => {
  const r = autour([lieu('loin', 5000), lieu('b', 600), lieu('a', 100), lieu('limite', 1100)], ICI);
  assert.equal(r.aPied, true);
  assert.deepEqual(r.endroits.map((e) => e.cle), ['a', 'b']);
});

test('rien à pied : les cinq plus proches, jamais à l’autre bout du pays', () => {
  const lieux = [2, 3, 4, 5, 6, 7].map((km) => lieu(`${km}`, km * 1000));
  const r = autour(lieux, ICI);
  assert.equal(r.aPied, false);
  assert.deepEqual(r.endroits.map((e) => e.cle), ['2', '3', '4', '5', '6']);
  assert.deepEqual(autour([lieu('Lille', 700_000)], ICI).endroits, []);
  assert.deepEqual(autour([], ICI), { aPied: false, endroits: [] });
});

test('un même endroit réunit ses histoires ; deux homonymes restent séparés', () => {
  const r = endroits([lieu('1', 200, 'Halles'), lieu('2', 210, 'Halles'), lieu('3', 900, 'Halles')], ICI);
  assert.deepEqual(r.map((e) => e.histoires.map((h) => h.id)), [['1', '2'], ['3']]);
});

test('une histoire ouverte passe à lue, sans toucher aux autres', () => {
  const avant = [lieu('1', 10), lieu('2', 20)];
  const apres = marquerLue(avant, '2');
  assert.deepEqual(apres.map((l) => l.lue), [false, true]);
  assert.equal(avant[1].lue, false);
});

test('le lien vers le plan porte le point et le nom', () => {
  const e = { lat: 44.8, lng: -0.57, nom: 'Hôtel (ancien) & cour' };
  assert.equal(lienPlan(e, 'ios'), 'https://maps.apple.com/?ll=44.8,-0.57&q=H%C3%B4tel%20(ancien)%20%26%20cour');
  assert.equal(lienPlan(e, 'android'), 'geo:44.8,-0.57?q=44.8,-0.57(H%C3%B4tel%20ancien%20%26%20cour)');
});

test('le trajet à pied', () => {
  assert.equal(lienTrajet(ICI, 'ios'), 'https://maps.apple.com/?daddr=44.8412,-0.57&dirflg=w');
  assert.equal(
    lienTrajet(ICI, 'android'),
    'https://www.google.com/maps/dir/?api=1&destination=44.8412%2C-0.57&travelmode=walking',
  );
});

test('la vue actuelle passe avant la vue d’époque', () => {
  const photo = (type_vue: 'actuel' | 'epoque' | 'inconnu') => ({ type_vue }) as LieuAnecdote['photo'];
  const [e] = endroits([
    { ...lieu('1', 10, 'Halles'), photo: photo('epoque') },
    lieu('2', 10, 'Halles'),
    { ...lieu('3', 10, 'Halles'), photo: photo('actuel') },
  ], ICI);
  assert.deepEqual(photosEndroit(e).map((p) => p.type_vue), ['actuel', 'epoque']);
});

test('les villes comptent des endroits, pas des histoires', () => {
  const lieux = [
    { ...lieu('1', 10, 'Halles'), lue: true }, lieu('2', 10, 'Halles'), lieu('3', 900),
    { ...lieu('4', 5000), ville: 'Arles' }, { ...lieu('5', 5000), ville: 'Évian' }, { ...lieu('6', 5000), ville: 'Tours' },
  ];
  assert.deepEqual(villes(lieux).map((v) => [v.ville, v.decouverts, v.total]), [
    ['Arles', 0, 1], ['Bordeaux', 1, 2], ['Évian', 0, 1], ['Tours', 0, 1],
  ]);
  assert.deepEqual(endroitsDeVille(lieux, 'Arles').map((e) => e.cle), ['4']);
  assert.deepEqual(endroitsDeVille(lieux, 'Lille'), []);
});

// Un point à l'est et au nord, en mètres.
const a = (id: string, est: number, nord: number, lue = false): LieuAnecdote => ({
  ...lieu(id, nord), lng: ICI.lng + est / (111_195 * Math.cos((ICI.lat * Math.PI) / 180)), lue,
});

test('la balade fait le tour sans se croiser et tient dans la durée', () => {
  // Un carré de 200 m de côté, donné dans le désordre : 800 m de marche.
  const b = proposerBalade([a('ne', 200, 200), a('n', 0, 200), a('e', 200, 0)], ICI, 30);
  assert.ok(b);
  assert.deepEqual([b.etapes[0].cle, b.etapes[1].cle, b.etapes[2].cle].sort(), ['e', 'n', 'ne']);
  assert.equal(b.etapes[1].cle, 'ne');
  assert.equal(b.minutes, Math.round(800 / 65 + 9));
});

test('jamais plus longue que promis, et plus d’étapes en une heure', () => {
  const grille = Array.from({ length: 49 }, (_, i) => a(`${i}`, (i % 7) * 250 - 750, Math.floor(i / 7) * 250 - 750));
  const courte = proposerBalade(grille, ICI, 30);
  const longue = proposerBalade(grille, ICI, 60);
  assert.ok(courte && longue);
  assert.ok(courte.minutes <= 30 && longue.minutes <= 60);
  assert.ok(courte.etapes.length >= 3 && courte.etapes.length <= 5);
  assert.ok(longue.etapes.length > courte.etapes.length && longue.etapes.length <= 9);
  assert.equal(new Set(longue.etapes.map((e) => e.cle)).size, longue.etapes.length);
});

test('pas de balade sans trois lieux à portée', () => {
  assert.equal(proposerBalade([a('1', 100, 0), a('2', 0, 100), a('loin', 5000, 0)], ICI, 60), null);
  assert.equal(proposerBalade([], ICI, 30), null);
});

test('les nouveaux lieux d’abord, les autres s’il en manque', () => {
  const proches = [a('l1', 50, 0, true), a('l2', 0, 50, true), a('n1', 200, 0), a('n2', 200, 200), a('n3', 0, 200)];
  assert.deepEqual(proposerBalade(proches, ICI, 30)?.etapes.map((e) => e.cle).sort(), ['n1', 'n2', 'n3']);
  assert.ok(proposerBalade(proches.slice(0, 4), ICI, 30));
});

test('une balade gardée se relit pendant quatre heures', () => {
  const b = { duree: 30, minutes: 28, etapes: ['a', 'b', 'c'], index: 1, debut: 1_000 };
  assert.deepEqual(lireBalade(JSON.stringify(b), 2_000), b);
  assert.equal(lireBalade(JSON.stringify(b), 1_000 + 4 * 3_600_000), null);
  assert.equal(lireBalade(JSON.stringify({ ...b, index: 4 }), 2_000), null);
  assert.equal(lireBalade('{', 2_000), null);
  assert.equal(lireBalade(null, 2_000), null);
});

test('le cadre de la carte contient tous les points', () => {
  assert.deepEqual(cadre([{ lat: 44, lng: -1 }, { lat: 45, lng: 2 }, { lat: 43, lng: 0 }]), [-1, 43, 2, 45]);
});
