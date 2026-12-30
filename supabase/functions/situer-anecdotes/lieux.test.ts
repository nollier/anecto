import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  type ASituer,
  type PageWiki,
  lieuDeLaNotice,
  lieuDeLaPage,
  memeMonument,
  pagesParTitre,
  pistes,
  referenceMerimee,
  situer,
  titreArticle,
} from './lieux.ts';

const BORDEAUX = { lat: 44.842, lng: -0.581 };
const wiki = (titre: string) => `https://fr.wikipedia.org/wiki/${encodeURIComponent(titre.replace(/ /g, '_'))}`;
const page = (title: string, lat = 44.8412, lon = -0.57, plus = {}): PageWiki => ({
  title, coordinates: [{ lat, lon, globe: 'earth', type: 'landmark', dim: 1000, ...plus }],
});
const anecdote = (plus: Partial<ASituer> = {}): ASituer => ({
  id: 'a', ville: 'Bordeaux', monument: null, source_url: wiki('Place de la Bourse'), sources: null, ...BORDEAUX, ...plus,
});
const motif = (v: object) => ('motif' in v ? v.motif : 'situé');

test('lit le titre d’un article et la référence d’une notice', () => {
  assert.equal(titreArticle('https://fr.wikipedia.org/wiki/Gare_d%27Arcachon#Histoire'), "Gare d'Arcachon");
  assert.equal(titreArticle('https://en.wikipedia.org/wiki/Bordeaux'), null);
  assert.equal(titreArticle('https://fr.wikipedia.org/wiki/%E0'), null);
  assert.equal(titreArticle(null), null);
  assert.equal(referenceMerimee('https://pop.culture.gouv.fr/notice/merimee/PA00094496'), 'PA00094496');
  assert.equal(referenceMerimee('https://www.pop.culture.gouv.fr/notice/museo/M0001'), null);
});

test('l’article du lieu donne le point, le nom sans parenthèses et le lien', () => {
  const v = lieuDeLaPage(page('Aubette (Strasbourg)', 48.583, 7.745), 'Strasbourg');
  assert.deepEqual(v, {
    lieu: {
      lat: 48.583, lng: 7.745, nom: 'Aubette', origine: 'wikipedia',
      url: 'https://fr.wikipedia.org/wiki/Aubette_(Strasbourg)',
    },
  });
});

test('refuse ce qui n’est pas un endroit où aller à pied', () => {
  assert.equal(motif(lieuDeLaPage({ title: 'Jean Nicot' }, 'Nîmes')), 'Article sans position');
  assert.equal(motif(lieuDeLaPage(undefined, 'Nîmes')), 'Article introuvable');
  assert.equal(motif(lieuDeLaPage(page('Saint-Malo'), 'Saint-Malo')), 'Article de la ville entière');
  assert.equal(motif(lieuDeLaPage(page('Acotz', 43.4, -1.6, { type: 'city', dim: 10000 }), 'Saint-Jean-de-Luz')), 'Sujet trop étendu');
  assert.equal(motif(lieuDeLaPage(page('Garonne', 44.8, -0.5, { type: 'river' }), 'Bordeaux')), 'Sujet trop étendu');
  assert.equal(motif(lieuDeLaPage(page('Bataille de Saint-Quentin (1871)'), 'Saint-Quentin')), 'Sujet trop étendu');
  assert.equal(motif(lieuDeLaPage(page('Lieu', 0, 0), 'Bordeaux')), 'Article sans position');
  assert.equal(motif(lieuDeLaPage(page('Cratère', 4.5, 3.2, { globe: 'moon' }), 'Bordeaux')), 'Article sans position');
  assert.equal(motif(lieuDeLaPage({ ...page('Halle'), pageprops: { disambiguation: '' } }, 'Bordeaux')), "Page d'homonymie");
});

test('les notices sans vraie position sont refusées', () => {
  const notice = (lat: number, lon: number) => ({ REF: 'PA1', TICO: 'café Bibent', POP_COORDONNEES: { lat, lon } });
  assert.equal(motif(lieuDeLaNotice(notice(0, 0))), 'Notice sans position');
  assert.equal(motif(lieuDeLaNotice(notice(44, 0))), 'Notice sans position');
  assert.equal(motif(lieuDeLaNotice({})), 'Notice introuvable');
  const v = lieuDeLaNotice(notice(43.60377, 1.44348));
  assert.ok('lieu' in v && v.lieu.nom === 'Café Bibent' && v.lieu.origine === 'merimee');
});

test('un point hors de la ville est refusé : la maison de Victor Hugo dans l’Aveyron', () => {
  const a = anecdote({ ville: 'Paris', lat: 48.858, lng: 2.351, source_url: 'https://www.pop.culture.gouv.fr/notice/merimee/MDI076' });
  const notices = new Map([['MDI076', { REF: 'MDI076', TICO: 'Maison de Victor Hugo', POP_COORDONNEES: { lat: 43.854821, lon: 2.366132 } }]]);
  assert.equal(motif(situer(a, new Map(), notices, [{ lat: 48.858, lng: 2.351 }])), 'Loin de la ville');
});

test('une source d’appoint ne compte que si elle porte le nom du monument', () => {
  assert.equal(memeMonument('hotel-de-rohan-guemene', 'Hôtel de Rohan-Guémené', 'Paris'), true);
  assert.equal(memeMonument('gare-arcachon', 'Gare de Bordeaux', 'Arcachon'), false, 'un seul mot restant');
  assert.equal(memeMonument('hotel-labottiere', 'Château Labottière', 'Bordeaux'), false);
  const a = anecdote({
    monument: 'hotel-saint-marc-ancien',
    source_url: 'https://www.sudouest.fr/article',
    sources: [{ url: wiki('Rue Judaïque') }, { url: wiki('Ancien hôtel de Saint-Marc') }, { url: null }],
  });
  assert.deepEqual(pistes(a), [wiki('Ancien hôtel de Saint-Marc')]);
});

test('la source principale passe devant, l’appoint la relaie', () => {
  const a = anecdote({ monument: 'grand-theatre', source_url: wiki('Victor Louis'), sources: [{ url: wiki('Grand Théâtre de Bordeaux') }] });
  const pages = new Map([
    ['Victor Louis', { title: 'Victor Louis' }],
    ['Grand Théâtre de Bordeaux', page('Grand Théâtre de Bordeaux')],
  ]);
  const v = situer(a, pages, new Map(), [BORDEAUX]);
  assert.ok('lieu' in v && v.lieu.nom === 'Grand Théâtre de Bordeaux');
  assert.equal(motif(situer(a, pages, new Map(), [])), 'Ville non située');
  assert.equal(motif(situer(anecdote({ source_url: 'https://exemple.fr' }), pages, new Map(), [BORDEAUX])), 'Source sans position');
});

test('suit les redirections, sauf vers une section d’un autre article', () => {
  const m = pagesParTitre(['gare X', 'Tour Y', 'Rien'], {
    normalized: [{ from: 'gare X', to: 'Gare X' }],
    redirects: [{ from: 'Gare X', to: 'Gare de X' }, { from: 'Tour Y', to: 'Château Z', tofragment: 'La tour' }],
    pages: [page('Gare de X'), page('Château Z')],
  });
  assert.equal(m.get('gare X')?.title, 'Gare de X');
  assert.equal(m.get('Tour Y')?.missing, true);
  assert.equal(m.has('Rien'), false);
});
