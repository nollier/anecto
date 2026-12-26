// node --experimental-strip-types --test \
//   supabase/functions/image-anecdote/recherche.test.ts
//
// Réponses Wikidata et Commons simulées. Aucun appel réseau.

import { test } from 'node:test';
import assert from 'node:assert/strict';
import { fichierCorrespond } from './commons.ts';
import { proposerImage, type ContexteImage } from './recherche.ts';

const PAGE = 'https://commons.wikimedia.org/wiki/File:';

function json(body: unknown): Response {
  return new Response(JSON.stringify(body), {
    status: 200,
    headers: { 'content-type': 'application/json' },
  });
}

function tete(octets: number): Response {
  return new Response(null, { status: 200, headers: { 'content-length': String(octets) } });
}

function p18(nom: string) {
  return { mainsnak: { datavalue: { value: nom } } };
}

function p131(id: string) {
  return { mainsnak: { datavalue: { value: { id } } } };
}

function p625(latitude: number, longitude: number) {
  return { mainsnak: { datavalue: { value: { latitude, longitude } } } };
}

interface Fichier {
  nom: string;
  licence?: string;
  artiste?: string;
  description?: string;
  mime?: string;
  poids?: Partial<Record<480 | 400 | 320, number>>;
  hote?: 'upload.wikimedia.org' | 'thumb.wikimedia.org';
}

function vignette(fichier: Fichier, largeur: number) {
  const nom = fichier.nom;
  const hote = fichier.hote ?? 'upload.wikimedia.org';
  const thumburl =
    hote === 'thumb.wikimedia.org'
      ? `https://thumb.wikimedia.org/a/ab/${encodeURIComponent(nom)}/${largeur}px-${encodeURIComponent(nom)}`
      : `https://upload.wikimedia.org/wikipedia/commons/thumb/a/ab/${encodeURIComponent(nom)}/${largeur}px-${encodeURIComponent(nom)}`;
  return {
    query: {
      pages: {
        '1': {
          title: `File:${nom}`,
          imageinfo: [
            {
              thumburl,
              thumbwidth: largeur,
              thumbheight: Math.round(largeur * 0.66),
              descriptionurl: `${PAGE}${encodeURIComponent(nom)}`,
              mime: fichier.mime ?? 'image/jpeg',
              extmetadata: {
                LicenseShortName: { value: fichier.licence ?? 'CC BY-SA 4.0' },
                Artist: { value: fichier.artiste ?? 'Jeanne Dupont' },
                ImageDescription: { value: fichier.description ?? nom.replace(/_/g, ' ').replace(/\.jpg$/i, '') },
              },
            },
          ],
        },
      },
    },
  };
}

interface Monde {
  /** Réponses de wbsearchentities, dans l'ordre des appels dont la recherche contient la clé. */
  recherches: { quand: (search: string) => boolean; search: { id: string; label: string; description?: string }[] }[];
  entites: Record<string, unknown>;
  fichiers: Record<string, Fichier>;
  commons?: { title: string }[];
}

function simulacre(monde: Monde) {
  const appels: string[] = [];
  const fetchImpl: typeof fetch = async (input, init) => {
    const url = new URL(String(input));
    appels.push(`${init?.method ?? 'GET'} ${url.toString()}`);
    const methode = init?.method ?? 'GET';
    if (methode === 'HEAD' || methode === 'GET' && url.hostname !== 'www.wikidata.org' && url.hostname !== 'commons.wikimedia.org') {
      const poids = poidsDe(monde, url.pathname);
      if (poids == null) throw new Error(`poids inattendu ${url.pathname}`);
      return tete(poids);
    }
    if (url.hostname === 'www.wikidata.org' && url.searchParams.get('action') === 'wbsearchentities') {
      const search = url.searchParams.get('search') ?? '';
      const regle = monde.recherches.find((r) => r.quand(search));
      if (!regle) throw new Error(`recherche inattendue ${search}`);
      return json({ search: regle.search });
    }
    if (url.hostname === 'www.wikidata.org' && url.searchParams.get('action') === 'wbgetentities') {
      const ids = (url.searchParams.get('ids') ?? '').split('|').filter(Boolean);
      const entities: Record<string, unknown> = {};
      for (const id of ids) {
        entities[id] = monde.entites[id] ?? { id, missing: '' };
      }
      return json({ entities });
    }
    if (url.hostname === 'commons.wikimedia.org' && url.searchParams.get('list') === 'search') {
      return json({ query: { search: monde.commons ?? [] } });
    }
    if (url.hostname === 'commons.wikimedia.org' && url.searchParams.get('prop') === 'imageinfo') {
      const titre = decodeURIComponent(url.searchParams.get('titles') ?? '').replace(/^File:/i, '');
      const fichier = monde.fichiers[titre];
      if (!fichier) throw new Error(`fichier inattendu ${titre}`);
      const largeur = Number(url.searchParams.get('iiurlwidth'));
      return json(vignette(fichier, largeur));
    }
    throw new Error(`appel inattendu ${methode} ${url.toString()}`);
  };
  return { fetchImpl, appels };
}

function poidsDe(monde: Monde, pathname: string): number | null {
  for (const fichier of Object.values(monde.fichiers)) {
    if (!pathname.includes(fichier.nom) && !pathname.includes(encodeURIComponent(fichier.nom))) continue;
    const largeur = pathname.match(/\/(\d+)px-/)?.[1];
    const table = fichier.poids ?? { 480: 80_000 };
    if (largeur === '480') return table[480] ?? 80_000;
    if (largeur === '400') return table[400] ?? 60_000;
    if (largeur === '320') return table[320] ?? 40_000;
  }
  return null;
}

function ville(id: string, nom: string, latitude: number, longitude: number) {
  return {
    id,
    labels: { fr: { value: nom } },
    descriptions: { fr: { value: `commune de France` } },
    claims: { P625: [p625(latitude, longitude)] },
  };
}

const BORDEAUX = 'Q1479';
const ROUEN = 'Q30974';
const STRASBOURG = 'Q6602';
const LYON = 'Q456';

test('Bordeaux : P18 de l’hôtel de ville, pas la station de tram', async () => {
  const facade = 'Hotel_de_ville_de_Bordeaux.jpg';
  const tram = 'Station_Hotel_de_Ville_tramway_Bordeaux.jpg';
  const { fetchImpl, appels } = simulacre({
    recherches: [
      {
        quand: (s) => s === 'Hôtel de ville de Bordeaux',
        search: [
          { id: 'Qtram', label: 'Station Hôtel de Ville', description: 'station du tramway de Bordeaux' },
          { id: 'Qlyon', label: 'Hôtel de ville de Lyon', description: 'hôtel de ville à Lyon' },
          { id: 'Qhdv', label: 'Hôtel de ville de Bordeaux', description: 'hôtel de ville à Bordeaux' },
        ],
      },
      {
        quand: (s) => s === 'Bordeaux',
        search: [{ id: BORDEAUX, label: 'Bordeaux', description: 'commune de la Gironde' }],
      },
    ],
    entites: {
      [BORDEAUX]: ville(BORDEAUX, 'Bordeaux', 44.84, -0.58),
      [LYON]: ville(LYON, 'Lyon', 45.76, 4.84),
      Qlyon: {
        id: 'Qlyon',
        labels: { fr: { value: 'Hôtel de ville de Lyon' } },
        claims: { P131: [p131(LYON)], P18: [p18('Hotel_de_ville_de_Lyon.jpg')], P625: [p625(45.76, 4.84)] },
      },
      Qhdv: {
        id: 'Qhdv',
        labels: { fr: { value: 'Hôtel de ville de Bordeaux' } },
        claims: { P131: [p131(BORDEAUX)], P18: [p18(facade)], P625: [p625(44.84, -0.58)] },
      },
    },
    fichiers: {
      [facade]: { nom: facade },
      [tram]: { nom: tram, description: 'Station de tram Hôtel de Ville à Bordeaux' },
    },
    commons: [{ title: `File:${tram}` }, { title: `File:${facade}` }],
  });

  const image = await proposerImage(contexteBordeaux(), fetchImpl);
  assert.equal(image?.statut, 'proposee');
  assert.ok(image?.url.includes(encodeURIComponent(facade)) || image?.url.includes(facade));
  assert.equal(image?.url.includes('tram'), false);
  assert.equal(image?.url.includes('Station'), false);
  assert.equal(image?.url.includes('Lyon'), false);
  assert.equal(image?.type_vue, 'inconnu');
  assert.equal(image?.legende, null);
  assert.equal(image?.url_source, `${PAGE}${encodeURIComponent(facade)}`);
  assert.equal(recherches(appels).includes('Hôtel de ville de Bordeaux'), true);
  assert.equal(recherches(appels).some((s) => s === 'hotel de ville Bordeaux'), false);
  assert.equal(appels.some((a) => a.includes('list=search')), false);
  assert.equal(appels.some((a) => a.includes('iiurlwidth=800')), false);
  assert.equal(appels.some((a) => a.includes('iiurlwidth=640')), false);
});

test('sans P18, la station de tram de Bordeaux n’est pas proposée', async () => {
  const tram = 'Station_Hotel_de_Ville_tramway_Bordeaux.jpg';
  const { fetchImpl, appels } = simulacre({
    recherches: [
      { quand: (s) => s.includes('Hôtel de ville'), search: [] },
      { quand: (s) => s === 'Bordeaux', search: [{ id: BORDEAUX, label: 'Bordeaux', description: 'commune' }] },
    ],
    entites: {},
    fichiers: { [tram]: { nom: tram } },
    commons: [{ title: `File:${tram}` }],
  });
  const image = await proposerImage(contexteBordeaux(), fetchImpl);
  assert.equal(image, null);
  assert.equal(appels.some((a) => a.includes('iiurlwidth')), false);
});

test('Rouen : P18 du Gros-Horloge, pas la cathédrale', async () => {
  const horloge = 'Gros-Horloge_Rouen.jpg';
  const cathedrale = 'Cathedrale_Notre-Dame_Rouen.jpg';
  const { fetchImpl, appels } = simulacre({
    recherches: [
      {
        quand: (s) => s === 'Gros-Horloge de Rouen',
        search: [
          { id: 'Qcath', label: 'Cathédrale Notre-Dame de Rouen', description: 'cathédrale à Rouen' },
          { id: 'Qgh', label: 'Gros-Horloge', description: 'horloge astronomique à Rouen' },
        ],
      },
      {
        quand: (s) => s === 'Rouen',
        search: [{ id: ROUEN, label: 'Rouen', description: 'commune de la Seine-Maritime' }],
      },
    ],
    entites: {
      [ROUEN]: ville(ROUEN, 'Rouen', 49.44, 1.1),
      Qcath: {
        id: 'Qcath',
        labels: { fr: { value: 'Cathédrale Notre-Dame de Rouen' } },
        claims: { P131: [p131(ROUEN)], P18: [p18(cathedrale)] },
      },
      Qgh: {
        id: 'Qgh',
        labels: { fr: { value: 'Gros-Horloge' } },
        claims: { P131: [p131(ROUEN)], P18: [p18(horloge)], P625: [p625(49.44, 1.09)] },
      },
    },
    fichiers: {
      [horloge]: { nom: horloge },
      [cathedrale]: { nom: cathedrale, description: 'Cathédrale Notre-Dame de Rouen' },
    },
    commons: [{ title: `File:${cathedrale}` }],
  });

  const image = await proposerImage(
    {
      ville: 'Rouen',
      titre: 'Le Gros-Horloge',
      monument: 'gros-horloge',
      textes: ['Le Gros-Horloge de Rouen enjambe la rue.'],
    },
    fetchImpl,
  );
  assert.ok(image);
  assert.equal(image.url.includes('Cathedrale'), false);
  assert.equal(image.url.includes(encodeURIComponent(horloge)) || image.url.includes(horloge), true);
  assert.equal(recherches(appels).includes('Gros-Horloge de Rouen'), true);
  assert.equal(appels.some((a) => a.includes(cathedrale)), false);
});

test('Strasbourg : ni le cadran solaire ni l’Hôtel Cathédrale', async () => {
  const cathedrale = 'Cathedrale_Notre-Dame_Strasbourg.jpg';
  const cadran = 'Cadran_solaire_cathedrale_Strasbourg.jpg';
  const hotel = 'Hotel_Cathedrale_Strasbourg.jpg';
  const { fetchImpl, appels } = simulacre({
    recherches: [
      {
        quand: (s) => s === 'Cathédrale de Strasbourg',
        search: [
          {
            id: 'Qcadran',
            label: 'Cadran solaire de la cathédrale de Strasbourg',
            description: 'cadran solaire à Strasbourg',
          },
          { id: 'Qhotel', label: 'Hôtel Cathédrale', description: 'hôtel à Strasbourg' },
          {
            id: 'Qcat',
            label: 'Cathédrale Notre-Dame de Strasbourg',
            description: 'cathédrale à Strasbourg',
          },
        ],
      },
      {
        quand: (s) => s === 'Strasbourg',
        search: [{ id: STRASBOURG, label: 'Strasbourg', description: 'commune du Bas-Rhin' }],
      },
    ],
    entites: {
      [STRASBOURG]: ville(STRASBOURG, 'Strasbourg', 48.58, 7.75),
      Qcat: {
        id: 'Qcat',
        labels: { fr: { value: 'Cathédrale Notre-Dame de Strasbourg' } },
        claims: { P131: [p131(STRASBOURG)], P18: [p18(cathedrale)], P625: [p625(48.58, 7.75)] },
      },
    },
    fichiers: {
      [cathedrale]: { nom: cathedrale },
      [cadran]: { nom: cadran },
      [hotel]: { nom: hotel },
    },
    commons: [{ title: `File:${cadran}` }, { title: `File:${hotel}` }],
  });

  const image = await proposerImage(
    {
      ville: 'Strasbourg',
      titre: 'La cathédrale',
      monument: 'cathedrale',
      textes: ['La cathédrale de Strasbourg a été la plus haute de la chrétienté.'],
    },
    fetchImpl,
  );
  assert.ok(image);
  assert.equal(image.url.includes('Cadran'), false);
  assert.equal(image.url.includes('Hotel'), false);
  assert.equal(image.url.includes(encodeURIComponent(cathedrale)) || image.url.includes(cathedrale), true);
  assert.equal(recherches(appels).includes('Cathédrale de Strasbourg'), true);
  assert.equal(appels.some((a) => a.includes('Qcadran') || a.includes('Qhotel')), false);
});

test('sans P18 fiable à Strasbourg, cadran et hôtel ne donnent rien', async () => {
  const cadran = 'Cadran_solaire_cathedrale_Strasbourg.jpg';
  const hotel = 'Hotel_Cathedrale_Strasbourg.jpg';
  const { fetchImpl } = simulacre({
    recherches: [
      { quand: (s) => s.startsWith('Cathédrale'), search: [] },
    ],
    entites: {},
    fichiers: {
      [cadran]: { nom: cadran, description: 'Cadran solaire de la cathédrale de Strasbourg' },
      [hotel]: { nom: hotel, description: 'Hôtel Cathédrale à Strasbourg' },
    },
    commons: [{ title: `File:${cadran}` }, { title: `File:${hotel}` }],
  });
  const image = await proposerImage(
    {
      ville: 'Strasbourg',
      titre: 'La cathédrale',
      monument: 'cathedrale',
      libelle: 'Cathédrale',
    },
    fetchImpl,
  );
  assert.equal(image, null);
});

test('un Artist inexploitable donne a_verifier, sans auteur inventé', async () => {
  const nom = 'Bonne.jpg';
  const { fetchImpl } = simulacre({
    recherches: [],
    entites: {
      Q999: {
        id: 'Q999',
        labels: { fr: { value: 'Hôtel de ville de Bordeaux' } },
        claims: { P18: [p18(nom)] },
      },
    },
    fichiers: {
      [nom]: {
        nom,
        artiste: 'Image details Casio EX ZR1000 Orikrin1998 CC-BY-3.0',
        description: 'Hôtel de ville de Bordeaux',
      },
    },
  });
  const image = await proposerImage(
    { ...contexteBordeaux(), wikidataQid: 'Q999' },
    fetchImpl,
  );
  assert.equal(image?.statut, 'a_verifier');
  assert.equal(image?.auteur, 'Image details Casio EX ZR1000 Orikrin1998 CC-BY-3.0');
  assert.notEqual(image?.auteur, 'Orikrin1998');
  assert.notEqual(image?.auteur, 'auteur inconnu');
  assert.equal(image?.type_vue, 'inconnu');
  assert.equal(image?.legende, null);
});

test('le QID connu est lu en priorité, sans recherche par le slug', async () => {
  const nom = 'Hotel_de_ville_de_Bordeaux.jpg';
  const { fetchImpl, appels } = simulacre({
    recherches: [{ quand: () => true, search: [] }],
    entites: {
      Q42: { id: 'Q42', claims: { P18: [p18(nom)] } },
    },
    fichiers: { [nom]: { nom, hote: 'thumb.wikimedia.org' } },
  });
  const image = await proposerImage(
    { ...contexteBordeaux(), wikidataQid: 'Q42', monument: 'hotel-ville' },
    fetchImpl,
  );
  assert.ok(image?.url.startsWith('https://thumb.wikimedia.org/'));
  assert.equal(image?.statut, 'proposee');
  assert.equal(appels.some((a) => a.includes('wbsearchentities')), false);
  assert.equal(appels.some((a) => a.includes('ids=Q42')), true);
});

test('une vignette de 480 px trop lourde cède à 400, pas à une plus grande', async () => {
  const nom = 'Bonne.jpg';
  const mauvaise = 'Mauvaise.jpg';
  const { fetchImpl, appels } = simulacre({
    recherches: [
      {
        quand: (s) => s === 'Basilique Saint-Michel de Bordeaux',
        search: [{ id: 'Q1', label: 'Basilique Saint-Michel', description: 'basilique à Bordeaux' }],
      },
      {
        quand: (s) => s === 'Bordeaux',
        search: [{ id: BORDEAUX, label: 'Bordeaux', description: 'commune de la Gironde' }],
      },
    ],
    entites: {
      [BORDEAUX]: ville(BORDEAUX, 'Bordeaux', 44.84, -0.58),
      Q1: {
        id: 'Q1',
        labels: { fr: { value: 'Basilique Saint-Michel' } },
        claims: {
          P131: [p131(BORDEAUX)],
          P18: [p18(mauvaise), p18(nom)],
        },
      },
    },
    fichiers: {
      [mauvaise]: { nom: mauvaise, licence: 'CC BY-NC 4.0' },
      [nom]: { nom, poids: { 480: 220_000, 400: 90_000, 320: 40_000 } },
    },
  });
  const image = await proposerImage(
    {
      ville: 'Bordeaux',
      titre: 'La flèche tronquée',
      monument: 'basilique-saint-michel',
      libelle: 'Basilique Saint-Michel',
    },
    fetchImpl,
  );
  assert.equal(image?.largeur, 400);
  assert.equal(image?.licence, 'CC BY-SA 4.0');
  assert.equal(image?.statut, 'proposee');
  assert.ok(image?.url.includes('/400px-'));
  assert.equal(appels.some((a) => a.includes('iiurlwidth=800')), false);
  assert.equal(appels.some((a) => a.includes('iiurlwidth=640')), false);
  assert.equal(appels.some((a) => a.includes('iiurlwidth=320')), false);
  assert.equal(appels.some((a) => a.includes('Mauvaise') && a.startsWith('HEAD')), false);
});

test('sans P18, un domaine public dont le titre porte le lieu est retenu', async () => {
  const nom = 'Beffroi_de_Lille.jpg';
  const { fetchImpl } = simulacre({
    recherches: [{ quand: (s) => s === 'Beffroi de Lille', search: [] }],
    entites: {},
    fichiers: {
      [nom]: { nom, licence: 'Public domain', artiste: '', description: 'Le beffroi de Lille' },
    },
    commons: [{ title: 'File:Plan.svg' }, { title: `File:${nom}` }],
  });
  const image = await proposerImage(
    { ville: 'Lille', titre: 'Le beffroi', monument: 'beffroi', libelle: 'Beffroi' },
    fetchImpl,
  );
  assert.equal(image?.licence, 'Domaine public');
  assert.equal(image?.auteur, 'auteur inconnu');
  assert.equal(image?.largeur, 480);
  assert.equal(image?.statut, 'proposee');
});

test('un lieu détruit ne fait pas deviner une vue d’époque', async () => {
  const nom = 'Chateau_Trompette_Bordeaux.jpg';
  const { fetchImpl } = simulacre({
    recherches: [
      {
        quand: (s) => s === 'Château Trompette de Bordeaux',
        search: [{ id: 'Qct', label: 'Château Trompette', description: 'fort détruit à Bordeaux' }],
      },
      {
        quand: (s) => s === 'Bordeaux',
        search: [{ id: BORDEAUX, label: 'Bordeaux', description: 'commune de la Gironde' }],
      },
    ],
    entites: {
      [BORDEAUX]: ville(BORDEAUX, 'Bordeaux', 44.84, -0.58),
      Qct: {
        id: 'Qct',
        labels: { fr: { value: 'Château Trompette' } },
        claims: { P131: [p131(BORDEAUX)], P18: [p18(nom)] },
      },
    },
    fichiers: { [nom]: { nom, description: 'Le château Trompette de Bordeaux, détruit en 1818' } },
  });
  const image = await proposerImage(
    {
      ville: 'Bordeaux',
      titre: 'Le château rasé',
      monument: 'chateau-trompette',
      textes: ['Le château Trompette de Bordeaux est détruit en 1818. Il n’en reste rien.'],
    },
    fetchImpl,
  );
  assert.ok(image);
  assert.equal(image.type_vue, 'inconnu');
  assert.equal(image.legende, null);
  assert.equal(image.statut, 'proposee');
});

test('une entité homonyme hors de la ville ne fournit pas son P18', async () => {
  const lyon = 'Hotel_de_ville_de_Lyon.jpg';
  const { fetchImpl } = simulacre({
    recherches: [
      {
        quand: (s) => s === 'Hôtel de ville de Bordeaux',
        search: [{ id: 'Qlyon', label: 'Hôtel de ville de Lyon', description: 'hôtel de ville à Lyon' }],
      },
      {
        quand: (s) => s === 'Bordeaux',
        search: [{ id: BORDEAUX, label: 'Bordeaux', description: 'commune de la Gironde' }],
      },
    ],
    entites: {
      [BORDEAUX]: ville(BORDEAUX, 'Bordeaux', 44.84, -0.58),
      [LYON]: ville(LYON, 'Lyon', 45.76, 4.84),
      Qlyon: {
        id: 'Qlyon',
        labels: { fr: { value: 'Hôtel de ville de Lyon' } },
        claims: { P131: [p131(LYON)], P18: [p18(lyon)], P625: [p625(45.76, 4.84)] },
      },
    },
    fichiers: { [lyon]: { nom: lyon, description: 'Hôtel de ville de Lyon' } },
    commons: [{ title: `File:${lyon}` }],
  });
  const image = await proposerImage(contexteBordeaux(), fetchImpl);
  assert.equal(image, null);
});

function contexteBordeaux(): ContexteImage {
  return {
    ville: 'Bordeaux',
    titre: 'L’incendie',
    monument: 'hotel-de-ville',
    textes: ["L'hôtel de ville de Bordeaux est reconstruit après l'incendie."],
  };
}

function recherches(appels: string[]): string[] {
  return appels
    .filter((a) => a.includes('wbsearchentities'))
    .map((a) => new URL(a.slice(a.indexOf('http'))).searchParams.get('search') ?? '');
}

test('ville homonyme : le monument d’une autre commune du même nom est écarté', async () => {
  const eglise = (id: string, parent: string, image: string) => ({
    id,
    labels: { fr: { value: 'Église Saint-Paul' } },
    claims: {
      P131: [{ rank: 'normal', mainsnak: { datavalue: { value: { id: parent } } } }],
      P18: [{ rank: 'normal', mainsnak: { datavalue: { value: image } } }],
    },
  });
  const { fetchImpl, appels } = simulacre({
    recherches: [
      {
        quand: () => true,
        search: [
          { id: 'Q10', label: 'Église Saint-Paul' },
          { id: 'Q11', label: 'Église Saint-Paul' },
        ],
      },
    ],
    entites: {
      Q10: eglise('Q10', 'Q33', 'Gironde.jpg'),
      Q11: eglise('Q11', 'Q974', 'Reunion.jpg'),
      Q33: ville('Q33', 'Saint-Paul', 45.15, -0.59),
      Q974: ville('Q974', 'Saint-Paul', -21.03, 55.34),
    },
    fichiers: { 'Reunion.jpg': { nom: 'Reunion.jpg' } },
  });
  const image = await proposerImage(
    {
      ville: 'Saint-Paul',
      commune: {
        insee: '97415', nom: 'Saint-Paul', territoire: 'La Réunion', homonyme: true, codesPostaux: ['97460'],
        titreWikipedia: 'Saint-Paul (La Réunion)', qid: 'Q974', etiquette: 'Saint-Paul (97460, La Réunion)',
      },
      titre: 'Le clocher',
      monument: 'eglise-saint-paul',
      libelle: 'Église Saint-Paul',
    },
    fetchImpl
  );
  assert.match(image?.url_source ?? '', /Reunion\.jpg/);
  assert.ok(!recherches(appels).includes('Saint-Paul'), 'la ville ne se cherche plus par son nom');
});

test('ville homonyme : un fichier Commons doit nommer le département ou l’île', () => {
  const titre = 'File:Mairie du Port.jpg';
  assert.equal(fichierCorrespond(titre, 'Mairie, Le Port, Ariège', 'Mairie', 'Le Port', 'La Réunion'), false);
  assert.equal(fichierCorrespond(titre, 'Mairie, Le Port, Réunion Island', 'Mairie', 'Le Port', 'La Réunion'), true);
});
