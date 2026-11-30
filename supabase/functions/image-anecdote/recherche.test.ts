// node --experimental-strip-types --test \
//   supabase/functions/image-anecdote/recherche.test.ts

import { test } from 'node:test';
import assert from 'node:assert/strict';
import { proposerImage } from './recherche.ts';

const VIGNETTE = 'https://upload.wikimedia.org/wikipedia/commons/thumb/a/ab/Bonne.jpg';
const PAGE = 'https://commons.wikimedia.org/wiki/File:Bonne.jpg';

function json(body: unknown): Response {
  return new Response(JSON.stringify(body), {
    status: 200,
    headers: { 'content-type': 'application/json' },
  });
}

function tete(octets: number): Response {
  return new Response(null, { status: 200, headers: { 'content-length': String(octets) } });
}

function imageinfo(opts: {
  largeur: number;
  hauteur: number;
  licence: string;
  artiste?: string;
  mime?: string;
}): unknown {
  return {
    query: {
      pages: {
        '1': {
          imageinfo: [
            {
              thumburl: `${VIGNETTE}/${opts.largeur}px-Bonne.jpg`,
              thumbwidth: opts.largeur,
              thumbheight: opts.hauteur,
              descriptionurl: PAGE,
              mime: opts.mime ?? 'image/jpeg',
              extmetadata: {
                LicenseShortName: { value: opts.licence },
                Artist: { value: opts.artiste ?? 'Jeanne Dupont' },
              },
            },
          ],
        },
      },
    },
  };
}

test('une licence NC est écartée, une vignette trop lourde cède à 640 px', async () => {
  const appels: string[] = [];
  const fetchImpl: typeof fetch = async (input, init) => {
    const url = String(input);
    appels.push(`${init?.method ?? 'GET'} ${url}`);
    if (url.includes('wbsearchentities')) {
      return json({
        search: [{ id: 'Q1', label: 'Basilique Saint-Michel', description: 'basilique à Bordeaux' }],
      });
    }
    if (url.includes('wbgetentities')) {
      return json({
        entities: {
          Q1: {
            claims: {
              P18: [
                { mainsnak: { datavalue: { value: 'Mauvaise.jpg' } } },
                { mainsnak: { datavalue: { value: 'Bonne.jpg' } } },
              ],
            },
          },
        },
      });
    }
    if (url.includes('titles=File%3AMauvaise.jpg') || url.includes('titles=File:Mauvaise.jpg')) {
      return json(imageinfo({ largeur: 800, hauteur: 600, licence: 'CC BY-NC 4.0' }));
    }
    if (url.includes('iiurlwidth=800')) {
      return json(imageinfo({ largeur: 800, hauteur: 533, licence: 'CC BY-SA 4.0' }));
    }
    if (url.includes('iiurlwidth=640')) {
      return json(imageinfo({ largeur: 640, hauteur: 427, licence: 'CC BY-SA 4.0' }));
    }
    if ((init?.method ?? 'GET') === 'HEAD' && url.includes('/800px-')) return tete(220_000);
    if ((init?.method ?? 'GET') === 'HEAD' && url.includes('/640px-')) return tete(90_000);
    throw new Error(`appel inattendu ${init?.method ?? 'GET'} ${url}`);
  };

  const image = await proposerImage(
    { ville: 'Bordeaux', titre: 'La flèche tronquée', monument: 'basilique-saint-michel' },
    fetchImpl,
  );
  assert.equal(image?.largeur, 640);
  assert.equal(image?.licence, 'CC BY-SA 4.0');
  assert.equal(image?.auteur, 'Jeanne Dupont');
  assert.equal(image?.texte_alternatif, 'La flèche tronquée, Bordeaux');
  assert.equal(image?.statut, 'proposee');
  assert.ok(image?.url.includes('/640px-'));
  assert.equal(appels.some((a) => a.includes('iiurlwidth=480')), false);
  assert.equal(appels.some((a) => a.includes('Mauvaise') && a.startsWith('HEAD')), false);
});

test('sans P18, la recherche Commons peut retenir un domaine public', async () => {
  const fetchImpl: typeof fetch = async (input, init) => {
    const url = String(input);
    if (url.includes('wbsearchentities')) return json({ search: [] });
    if (url.includes('list=search')) {
      return json({ query: { search: [{ title: 'File:Plan.svg' }, { title: 'File:Beffroi.jpg' }] } });
    }
    if (url.includes('File%3ABeffroi.jpg') || url.includes('File:Beffroi.jpg')) {
      return json({
        query: {
          pages: {
            '2': {
              imageinfo: [
                {
                  thumburl: 'https://upload.wikimedia.org/wikipedia/commons/thumb/b/bc/Beffroi.jpg/800px-Beffroi.jpg',
                  thumbwidth: 800,
                  thumbheight: 500,
                  descriptionurl: 'https://commons.wikimedia.org/wiki/File:Beffroi.jpg',
                  mime: 'image/jpeg',
                  extmetadata: {
                    LicenseShortName: { value: 'Public domain' },
                    Artist: { value: '' },
                  },
                },
              ],
            },
          },
        },
      });
    }
    if ((init?.method ?? 'GET') === 'HEAD') return tete(40_000);
    throw new Error(`appel inattendu ${url}`);
  };

  const image = await proposerImage({ ville: 'Lille', titre: 'Le beffroi', monument: null }, fetchImpl);
  assert.equal(image?.licence, 'Domaine public');
  assert.equal(image?.auteur, 'auteur inconnu');
  assert.equal(image?.largeur, 800);
});
