import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  autour, distanceM, endroits, libelleDistance, lienPlan, marquerLue, minutesAPied, type LieuAnecdote,
} from './autour.ts';

// Place de la Bourse, à Bordeaux.
const ICI = { lat: 44.8412, lng: -0.57 };
const auNord = (metres: number) => ({ lat: ICI.lat + metres / 111_195, lng: ICI.lng });
const lieu = (id: string, metres: number, nom = id): LieuAnecdote => ({
  id, ...auNord(metres), lieu: nom, titre: `Histoire ${id}`, ville: 'Bordeaux', lue: false,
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
