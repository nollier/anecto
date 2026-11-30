// node --experimental-strip-types --test \
//   supabase/functions/image-anecdote/commons.test.ts

import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  LARGEURS,
  POIDS_MAX_OCTETS,
  auteurLisible,
  evaluerCandidat,
  largeurRetenue,
  licenceReutilisable,
  lirePageImage,
  nomsP18,
  normaliserLicence,
  requetesLieu,
  texteAlternatif,
  trierEntites,
  type InfosVignette,
} from './commons.ts';

test('les licences réutilisables sont retenues, les autres non', () => {
  assert.equal(normaliserLicence('CC0'), 'CC0');
  assert.equal(normaliserLicence('CC0 1.0'), 'CC0 1.0');
  assert.equal(normaliserLicence('cc-0'), 'CC0');
  assert.equal(normaliserLicence('CC BY 4.0'), 'CC BY 4.0');
  assert.equal(normaliserLicence('CC-BY-SA-4.0'), 'CC BY-SA 4.0');
  assert.equal(normaliserLicence('CC BY 2.5'), 'CC BY 2.5');
  assert.equal(normaliserLicence('CC BY-SA'), 'CC BY-SA');
  assert.equal(normaliserLicence('Public domain'), 'Domaine public');
  assert.equal(normaliserLicence('PDM'), 'Domaine public');
  assert.equal(normaliserLicence('CC BY-SA 4.0 and GFDL'), 'CC BY-SA 4.0');

  for (const refus of [
    'CC BY-NC 4.0',
    'CC BY-NC-SA 4.0',
    'CC BY-ND 4.0',
    'CC-BY-NC-SA-4.0',
    'GFDL',
    'Copyrighted',
    'Attribution-ShareAlike 4.0',
    '',
    null,
    undefined,
  ]) {
    assert.equal(normaliserLicence(refus), null, String(refus));
    assert.equal(licenceReutilisable(refus), false);
  }
  assert.equal(licenceReutilisable('CC BY-SA 4.0'), true);
});

test("l'artiste HTML devient un nom, l'inconnu disparaît", () => {
  assert.equal(
    auteurLisible('<a href="https://commons.wikimedia.org/wiki/User:Jeanne" title="Jeanne">Jeanne&nbsp;Dupont</a>'),
    'Jeanne Dupont',
  );
  assert.equal(auteurLisible('  '), null);
  assert.equal(auteurLisible('Unknown'), null);
  assert.equal(auteurLisible(null), null);
});

test('le lieu du monument est cherché avant le titre', () => {
  assert.deepEqual(
    requetesLieu({
      ville: 'Bordeaux',
      monument: 'basilique-saint-michel',
      titre: 'La flèche tronquée',
    }),
    ['basilique saint michel Bordeaux', 'La flèche tronquée Bordeaux'],
  );
  assert.deepEqual(
    requetesLieu({ ville: 'Lille', monument: null, titre: 'Le beffroi' }),
    ['Le beffroi Lille'],
  );
});

test('une entité qui cite la ville passe devant', () => {
  assert.deepEqual(
    trierEntites(
      [
        { id: 'Q9', label: 'Saint-Michel', description: 'commune de Charente' },
        { id: 'Q1', label: 'Basilique Saint-Michel', description: 'basilique à Bordeaux' },
      ],
      'Bordeaux',
    ),
    ['Q1', 'Q9'],
  );
});

test('P18 rend les noms de fichiers, rien d’autre', () => {
  assert.deepEqual(
    nomsP18({
      claims: {
        P18: [
          { mainsnak: { datavalue: { value: 'Basilique.jpg' } } },
          { mainsnak: { datavalue: { value: '  ' } } },
          { mainsnak: { datavalue: { value: 12 } } },
        ],
      },
    }),
    ['Basilique.jpg'],
  );
  assert.deepEqual(nomsP18({}), []);
});

test('imageinfo se lit, une page vide non', () => {
  const page = lirePageImage({
    query: {
      pages: {
        '1': {
          imageinfo: [
            {
              thumburl: 'https://upload.wikimedia.org/wikipedia/commons/thumb/a/ab/F.jpg/800px-F.jpg',
              thumbwidth: 800,
              thumbheight: 600,
              descriptionurl: 'https://commons.wikimedia.org/wiki/File:F.jpg',
              mime: 'image/jpeg',
              extmetadata: {
                LicenseShortName: { value: 'CC BY-SA 4.0' },
                Artist: { value: 'Jeanne' },
              },
            },
          ],
        },
      },
    },
  });
  assert.equal(page?.thumbwidth, 800);
  assert.equal(page?.licenseShortName, 'CC BY-SA 4.0');
  assert.equal(lirePageImage({ query: { pages: { '-1': {} } } }), null);
});

test('on garde la plus grande vignette sous 150 Ko', () => {
  assert.equal(POIDS_MAX_OCTETS, 150_000);
  assert.deepEqual(LARGEURS, [800, 640, 480]);
  assert.equal(
    largeurRetenue([
      { largeur: 800, octets: 200_000 },
      { largeur: 640, octets: 149_999 },
      { largeur: 480, octets: 40_000 },
    ]),
    640,
  );
  assert.equal(
    largeurRetenue([
      { largeur: 800, octets: 150_000 },
      { largeur: 640, octets: null },
    ]),
    null,
  );
});

test('une vignette publiable a sa licence, son auteur et son poids', () => {
  const base: InfosVignette = {
    thumburl: 'https://upload.wikimedia.org/wikipedia/commons/thumb/a/ab/F.jpg/800px-F.jpg',
    thumbwidth: 800,
    thumbheight: 533,
    descriptionurl: 'https://commons.wikimedia.org/wiki/File:F.jpg',
    mime: 'image/jpeg',
    artist: '<b>Jeanne Dupont</b>',
    licenseShortName: 'CC BY-SA 4.0',
    contentLength: 80_000,
  };
  const ok = evaluerCandidat(base, texteAlternatif('Bordeaux', 'La flèche tronquée'));
  assert.equal(ok?.auteur, 'Jeanne Dupont');
  assert.equal(ok?.licence, 'CC BY-SA 4.0');
  assert.equal(ok?.texte_alternatif, 'La flèche tronquée, Bordeaux');
  assert.equal(ok?.statut, 'proposee');

  assert.equal(evaluerCandidat({ ...base, licenseShortName: 'CC BY-NC 4.0' }, 'Flèche'), null);
  assert.equal(evaluerCandidat({ ...base, artist: 'Unknown', licenseShortName: 'CC BY 4.0' }, 'Flèche'), null);
  assert.equal(
    evaluerCandidat({ ...base, artist: null, licenseShortName: 'Public domain' }, 'Flèche')?.auteur,
    'auteur inconnu',
  );
  assert.equal(evaluerCandidat({ ...base, contentLength: 150_000 }, 'Flèche'), null);
  assert.equal(evaluerCandidat({ ...base, mime: 'image/svg+xml' }, 'Flèche'), null);
  assert.equal(evaluerCandidat({ ...base, thumburl: 'https://exemple.fr/f.jpg' }, 'Flèche'), null);
});
