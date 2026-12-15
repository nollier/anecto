// node --experimental-strip-types --test \
//   supabase/functions/image-anecdote/source.test.ts
//
// Réponses POP, Wikipédia et Commons simulées. Aucun appel réseau.

import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  HOTE_IMAGES_POP,
  creditPop,
  dimensionsImage,
  imageDeLaSource,
  photosNotice,
  refMerimee,
  titreWikipedia,
} from './source.ts';

const NOTICE = 'https://www.pop.culture.gouv.fr/notice/merimee/IA35000153';
const PHOTO = `https://${HOTE_IMAGES_POP}/memoire/IVR53_19963500693X/IVR53_19963500693X_P.JPG`;

/** JPEG minimal : SOI, un segment APP0, puis SOF0 avec les dimensions. */
function jpeg(largeur: number, hauteur: number): Uint8Array {
  return new Uint8Array([
    0xff, 0xd8,
    0xff, 0xe0, 0x00, 0x04, 0x00, 0x00,
    0xff, 0xc0, 0x00, 0x0b, 0x08, hauteur >> 8, hauteur & 0xff, largeur >> 8, largeur & 0xff, 0x01, 0x01, 0x11, 0x00,
    0xff, 0xd9,
  ]);
}

function json(body: unknown): Response {
  return new Response(JSON.stringify(body), { status: 200, headers: { 'content-type': 'application/json' } });
}

function notice(memoire: unknown[], copy: string[] = ['(c) Inventaire général']) {
  return { REF: 'IA35000153', COPY: copy, MEMOIRE: memoire };
}

function faux(routes: Record<string, () => Response>): typeof fetch {
  return (async (entree: string | URL | Request) => {
    const url = String(entree instanceof Request ? entree.url : entree);
    for (const [debut, reponse] of Object.entries(routes)) {
      if (url.startsWith(debut)) return reponse();
    }
    throw new Error(`inattendu : ${url}`);
  }) as typeof fetch;
}

const CTX = { ville: 'Saint-Malo', alt: 'Villa Ker Zon, Saint-Malo' };

test('référence Mérimée lue dans l’URL de la notice', () => {
  assert.equal(refMerimee(NOTICE), 'IA35000153');
  assert.equal(refMerimee('https://pop.culture.gouv.fr/notice/merimee/PA00090679'), 'PA00090679');
  assert.equal(refMerimee('https://www.pop.culture.gouv.fr/notice/palissy/PM35000001'), null);
  assert.equal(refMerimee('https://exemple.fr/notice/merimee/IA35000153'), null);
  assert.equal(refMerimee(undefined), null);
});

test('titre Wikipédia lu dans l’URL', () => {
  assert.equal(titreWikipedia('https://fr.wikipedia.org/wiki/Fort_National'), 'Fort National');
  assert.equal(titreWikipedia('https://fr.wikipedia.org/wiki/Ch%C3%A2teau_de_Saint-Malo'), 'Château de Saint-Malo');
  assert.equal(titreWikipedia('https://en.wikipedia.org/wiki/Fort_National'), null);
});

test('photos de la notice : hôte POP, rang « marq », chemins douteux écartés', () => {
  const photos = photosNotice(
    notice([
      { url: 'memoire/B/B_P.JPG', copy: '(c) B', marq: '2' },
      { url: 'memoire/A/A_P.JPG', copy: '(c) A', marq: '1' },
      { url: 'memoire/C/C.tif', copy: '(c) C', marq: '0' },
      { url: '../secret.jpg', copy: '(c) D', marq: '0' },
      { url: 'memoire/E/E_P.jpg', marq: '3' },
    ]),
  );
  assert.deepEqual(
    photos.map((p) => [p.url, p.copy]),
    [
      [`https://${HOTE_IMAGES_POP}/memoire/A/A_P.JPG`, '(c) A'],
      [`https://${HOTE_IMAGES_POP}/memoire/B/B_P.JPG`, '(c) B'],
      // Sans crédit propre : celui de la notice.
      [`https://${HOTE_IMAGES_POP}/memoire/E/E_P.jpg`, '(c) Inventaire général'],
    ],
  );
  assert.deepEqual(photosNotice(null), []);
});

test('crédit POP recopié tel quel, (c) en ©', () => {
  assert.equal(creditPop('(c) Inventaire général, ADAGP'), '© Inventaire général, ADAGP');
  assert.equal(creditPop('   '), null);
});

test('dimensions lues dans l’en-tête JPEG et PNG', () => {
  assert.deepEqual(dimensionsImage(jpeg(472, 512)), { largeur: 472, hauteur: 512, mime: 'image/jpeg' });
  const png = new Uint8Array(24);
  png.set([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]);
  new DataView(png.buffer).setUint32(16, 640);
  new DataView(png.buffer).setUint32(20, 427);
  assert.deepEqual(dimensionsImage(png), { largeur: 640, hauteur: 427, mime: 'image/png' });
  assert.equal(dimensionsImage(new Uint8Array([1, 2, 3])), null);
});

test('notice Mérimée citée avec photo : publiée, crédit exact, lien vers la notice', async () => {
  const image = await imageDeLaSource(
    [{ url: NOTICE, titre: 'Maison dite Villa Ker Zon', editeur: 'Base Mérimée — ministère de la Culture' }],
    CTX,
    faux({
      'https://api.pop.culture.gouv.fr/notices/merimee/IA35000153': () =>
        json(notice([{ url: 'memoire/IVR53_19963500693X/IVR53_19963500693X_P.JPG', copy: '(c) Inventaire général, ADAGP', marq: '1' }])),
      [PHOTO]: () => new Response(jpeg(472, 512), { status: 200, headers: { 'content-type': 'image/jpeg' } }),
    }),
  );
  assert.deepEqual(image, {
    url: PHOTO,
    largeur: 472,
    hauteur: 512,
    auteur: '© Inventaire général, ADAGP',
    licence: 'Droits réservés',
    url_source: NOTICE,
    texte_alternatif: 'Villa Ker Zon, Saint-Malo',
    statut: 'publiee',
    legende: null,
    type_vue: 'inconnu',
    origine: 'merimee',
  });
});

test('notice sans photo, ou photo trop lourde : rien', async () => {
  const sources = [{ url: NOTICE }];
  assert.equal(
    await imageDeLaSource(sources, CTX, faux({ 'https://api.pop.culture.gouv.fr/': () => json(notice([])) })),
    null,
  );
  assert.equal(
    await imageDeLaSource(
      sources,
      CTX,
      faux({
        'https://api.pop.culture.gouv.fr/': () => json(notice([{ url: 'memoire/X/X.jpg', copy: '(c) X' }])),
        [`https://${HOTE_IMAGES_POP}/`]: () =>
          new Response(jpeg(800, 600), { status: 200, headers: { 'content-length': '5000000' } }),
      }),
    ),
    null,
  );
});

test('POP en panne : on passe à la source suivante sans lever', async () => {
  const image = await imageDeLaSource(
    [{ url: NOTICE }, { url: 'https://fr.wikipedia.org/wiki/Saint-Malo' }],
    CTX,
    faux({ 'https://api.pop.culture.gouv.fr/': () => new Response('', { status: 503 }) }),
  );
  // L'article « Saint-Malo » montre la ville : ignoré, donc aucun appel Wikipédia.
  assert.equal(image, null);
});

test('article Wikipédia cité : image de tête, licence Commons vérifiée, publiée', async () => {
  const nom = 'Fort_National_Saint-Malo.jpg';
  const thumb = `https://upload.wikimedia.org/wikipedia/commons/thumb/a/ab/${nom}/480px-${nom}`;
  const image = await imageDeLaSource(
    [{ url: 'https://fr.wikipedia.org/wiki/Fort_National', editeur: 'Wikipédia' }],
    CTX,
    faux({
      'https://fr.wikipedia.org/w/api.php': () => json({ query: { pages: { '1': { pageimage: nom } } } }),
      'https://commons.wikimedia.org/w/api.php': () =>
        json({
          query: {
            pages: {
              '-1': {
                title: `File:${nom}`,
                imageinfo: [
                  {
                    thumburl: thumb,
                    thumbwidth: 480,
                    thumbheight: 320,
                    descriptionurl: `https://commons.wikimedia.org/wiki/File:${nom}`,
                    mime: 'image/jpeg',
                    extmetadata: {
                      LicenseShortName: { value: 'CC BY-SA 4.0' },
                      Artist: { value: 'Jeanne Dupont' },
                    },
                  },
                ],
              },
            },
          },
        }),
      [thumb]: () => new Response(null, { status: 200, headers: { 'content-length': '60000' } }),
    }),
  );
  assert.equal(image?.origine, 'wikipedia');
  assert.equal(image?.statut, 'publiee');
  assert.equal(image?.licence, 'CC BY-SA 4.0');
  assert.equal(image?.url, thumb);
});
