// node --experimental-strip-types --test \
//   supabase/functions/generate-anecdote/commune.test.ts

import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { choisirCommune, CommuneAmbigue, ecrireCodes, ficheParInsee, identifierCommune, type LigneCommune } from './commune.ts';

const SAINT_PAUL: LigneCommune[] = [
  { insee: '33458', nom: 'Saint-Paul', departement: '33', lat: 45.1504, lng: -0.5918 },
  { insee: '87174', nom: 'Saint-Paul', departement: '87', lat: 45.754, lng: 1.452 },
  { insee: '97415', nom: 'Saint-Paul', departement: '974', lat: -21.0366, lng: 55.3402 },
];
// Le point que Google donne : 8 km du centre officiel de la commune.
const POINT_REUNION = { lat: -21.0093476, lng: 55.2701702 };
const COLMAR: LigneCommune[] = [{ insee: '68066', nom: 'Colmar', departement: '68', lat: 48.0803, lng: 7.3546 }];

function wikidata(insee: string, qid: string, titre: string, codes: string[]) {
  return (async (input: string | URL | Request) => {
    const url = new URL(String(input));
    if (url.searchParams.get('action') === 'query') {
      assert.equal(url.searchParams.get('srsearch'), `haswbstatement:P374=${insee}`);
      return Response.json({ query: { search: [{ title: qid }] } });
    }
    const valeur = (v: string) => ({ rank: 'normal', mainsnak: { datavalue: { value: v } } });
    return Response.json({
      entities: {
        [qid]: { claims: { P374: [valeur(insee)], P281: codes.map(valeur) }, sitelinks: { frwiki: { title: titre } } },
      },
    });
  }) as typeof fetch;
}
const refus = (status: number) => new Response('', { status, headers: { 'Retry-After': '0' } });
const panne = (async () => refus(429)) as typeof fetch;
const lectures = (memeNom: LigneCommune[], point: { lat: number; lng: number } | null) => ({
  memeNom: async () => memeNom,
  centre: async () => point,
});

test('le point désigne la commune parmi ses homonymes', () => {
  assert.equal(choisirCommune(SAINT_PAUL, POINT_REUNION)?.insee, '97415');
  assert.equal(choisirCommune(SAINT_PAUL, { lat: 45.15, lng: -0.59 })?.insee, '33458');
});

test('une ville étrangère du même nom n’est aucune des communes', () => {
  assert.equal(choisirCommune(SAINT_PAUL, { lat: 44.95, lng: -93.09 }), null);
});

test('sans position : un nom unique passe, un nom partagé s’arrête', () => {
  assert.equal(choisirCommune(COLMAR, null)?.insee, '68066');
  assert.throws(() => choisirCommune(SAINT_PAUL, null), CommuneAmbigue);
});

test('Saint-Paul de La Réunion porte son code postal et le bon article', async () => {
  const c = await identifierCommune(
    'Saint-Paul', 'place', lectures(SAINT_PAUL, POINT_REUNION),
    wikidata('97415', 'Q1', 'Saint-Paul (La Réunion)', ['97460', '97411'])
  );
  assert.equal(c?.etiquette, 'Saint-Paul (97411, 97460, La Réunion)');
  assert.equal(c?.titreWikipedia, 'Saint-Paul (La Réunion)');
  assert.equal(c?.homonyme, true);
});

test('Wikidata en panne : une ville unique continue, une homonyme s’arrête', async () => {
  const c = await identifierCommune('Colmar', 'place', lectures(COLMAR, null), panne);
  assert.equal(c?.etiquette, 'Colmar (Haut-Rhin)');
  await assert.rejects(
    identifierCommune('Saint-Paul', 'place', lectures(SAINT_PAUL, POINT_REUNION), panne),
    CommuneAmbigue
  );
});

test('Wikidata refuse une fois : le second essai suffit', async () => {
  for (const premier of [() => refus(429), () => refus(503), () => { throw new TypeError('réseau'); }]) {
    const repond = wikidata('97415', 'Q1', 'Saint-Paul (La Réunion)', ['97460']);
    let appels = 0;
    const fetchImpl = (async (input: string | URL | Request) => (++appels === 1 ? premier() : repond(input))) as typeof fetch;
    const c = await identifierCommune('Saint-Paul', 'place', lectures(SAINT_PAUL, POINT_REUNION), fetchImpl);
    assert.equal(c?.etiquette, 'Saint-Paul (97460, La Réunion)');
    assert.equal(appels, 3);
  }
});

test('Wikidata : deux essais au plus, un seul pour une requête invalide', async () => {
  for (const [status, attendus] of [[429, 2], [400, 1]]) {
    let appels = 0;
    const fetchImpl = (async () => { appels++; return refus(status); }) as typeof fetch;
    await assert.rejects(ficheParInsee('97415', fetchImpl), new RegExp(`Wikidata ${status}`));
    assert.equal(appels, attendus);
  }
});

test('beaucoup de codes postaux s’écrivent en intervalle', () => {
  assert.equal(ecrireCodes(['30800']), '30800');
  assert.equal(ecrireCodes(['75116', '75001', '75002', '75003', '75004', '75005', '75006']), '75001 à 75116');
});

test('la copie de image-anecdote est identique', () => {
  const lire = (f: string) => readFileSync(new URL(f, import.meta.url), 'utf8');
  assert.equal(lire('../image-anecdote/commune.ts'), lire('./commune.ts'));
});
