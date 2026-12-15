// node --experimental-strip-types --test src/lib/imageAnecdote.test.ts

import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  RATIO_CADRE,
  formaterCredit,
  imagePubliee,
  licenceAffichable,
  renduImage,
  tableImagesAbsente,
  urlVignetteAutorisee,
  type PhotoAnecdote,
} from './imageAnecdote.ts';

const photo: PhotoAnecdote = {
  url: 'https://upload.wikimedia.org/wikipedia/commons/thumb/a/ab/F.jpg/800px-F.jpg',
  largeur: 800,
  hauteur: 533,
  auteur: 'Jeanne Dupont',
  licence: 'CC BY-SA 4.0',
  url_source: 'https://commons.wikimedia.org/wiki/File:F.jpg',
  texte_alternatif: 'La flèche tronquée, Bordeaux',
  statut: 'publiee',
};

test('le crédit se lit en entier, avec la licence et la source', () => {
  assert.equal(
    formaterCredit('Jeanne Dupont', 'CC BY-SA 4.0'),
    'Photo : Jeanne Dupont, CC BY-SA 4.0, Wikimedia Commons',
  );
  assert.equal(
    formaterCredit('auteur inconnu', 'Domaine public'),
    'Photo : auteur inconnu, Domaine public, Wikimedia Commons',
  );
});

test('seules les licences réutilisables s’affichent', () => {
  assert.equal(licenceAffichable('CC0'), true);
  assert.equal(licenceAffichable('CC BY 4.0'), true);
  assert.equal(licenceAffichable('CC BY-SA 4.0'), true);
  assert.equal(licenceAffichable('Domaine public'), true);
  assert.equal(licenceAffichable('CC BY-NC 4.0'), false);
  assert.equal(licenceAffichable('CC BY-ND 2.0'), false);
  assert.equal(licenceAffichable('GFDL'), false);
  assert.equal(licenceAffichable(''), false);
  assert.equal(licenceAffichable(null), false);
});

test('sans image publiée, rien n’est rendu', () => {
  assert.equal(renduImage({}), null);
  assert.equal(renduImage({ image: null }), null);
  assert.equal(renduImage({ image: { ...photo, statut: 'proposee' } }), null);
  assert.equal(renduImage({ image: { ...photo, statut: 'rejetee' } }), null);
  assert.equal(renduImage({ image: [] }), null);
  assert.equal(imagePubliee(null), null);
});

test('une image publiée réserve un cadre 3:2 et le crédit cliquable', () => {
  const rendu = renduImage({ image: photo });
  assert.ok(rendu);
  assert.equal(rendu.ratio, RATIO_CADRE);
  assert.equal(rendu.ratio, 1.5);
  assert.equal(rendu.url, photo.url);
  assert.equal(rendu.alt, 'La flèche tronquée, Bordeaux');
  assert.equal(rendu.urlSource, photo.url_source);
  assert.equal(rendu.credit, 'Photo : Jeanne Dupont, CC BY-SA 4.0, Wikimedia Commons');
  assert.equal(rendu.legende, null);
  assert.equal(rendu.urlSource.startsWith('https://commons.wikimedia.org/wiki/File:'), true);
});

test('une jointure ne garde que la ligne publiée et licenciée', () => {
  const rendu = renduImage({
    image: [
      { ...photo, statut: 'proposee', url: 'https://upload.wikimedia.org/wikipedia/commons/a/ab/Brouillon.jpg' },
      photo,
    ],
  });
  assert.equal(rendu?.url, photo.url);
  assert.equal(renduImage({ image: [{ ...photo, licence: 'CC BY-NC 4.0' }] }), null);
  assert.equal(renduImage({ image: { ...photo, url: 'https://exemple.fr/photo.jpg' } }), null);
  assert.equal(
    renduImage({ image: { ...photo, url_source: 'https://fr.wikipedia.org/wiki/Bordeaux' } }),
    null,
  );
  assert.equal(renduImage({ image: { ...photo, texte_alternatif: '  ' } }), null);
});

test('la vignette peut venir de thumb.wikimedia.org, pas d’un autre hôte', () => {
  assert.equal(urlVignetteAutorisee('https://thumb.wikimedia.org/a/ab/F.jpg/480px-F.jpg'), true);
  assert.equal(urlVignetteAutorisee('https://upload.wikimedia.org/wikipedia/commons/a/ab/F.jpg'), true);
  assert.equal(urlVignetteAutorisee('http://thumb.wikimedia.org/a/ab/F.jpg'), false);
  assert.equal(urlVignetteAutorisee('https://thumb.wikimedia.org.evil.com/F.jpg'), false);
  const rendu = renduImage({
    image: {
      ...photo,
      url: 'https://thumb.wikimedia.org/a/ab/F.jpg/480px-F.jpg',
      legende: ' Vue d’époque, 1910 ',
    },
  });
  assert.equal(rendu?.url, 'https://thumb.wikimedia.org/a/ab/F.jpg/480px-F.jpg');
  assert.equal(rendu?.legende, 'Vue d’époque, 1910');
  assert.equal(rendu?.urlSource, photo.url_source);
  assert.equal(renduImage({ image: { ...photo, statut: 'a_verifier' } }), null);
  assert.equal(
    renduImage({ image: { ...photo, url: 'https://commons.wikimedia.org/wiki/File:F.jpg' } }),
    null,
  );
});

test('avant la migration, l’absence de table n’est pas une panne d’historique', () => {
  assert.equal(
    tableImagesAbsente("Could not find the table 'public.anecdote_images' in the schema cache"),
    true,
  );
  assert.equal(tableImagesAbsente('relation "anecdote_images" does not exist'), true);
  assert.equal(tableImagesAbsente('JWT expired'), false);
});

test('photo de notice Mérimée (POP) : affichée avec son crédit et la notice', () => {
  const pop: PhotoAnecdote = {
    url: 'https://popcorn-prd-perf-assets.s3.gra.io.cloud.ovh.net/memoire/IVR53_19963500693X/IVR53_19963500693X_P.JPG',
    largeur: 472,
    hauteur: 512,
    auteur: '© Inventaire général, ADAGP',
    licence: 'Droits réservés',
    url_source: 'https://www.pop.culture.gouv.fr/notice/merimee/IA35000153',
    texte_alternatif: 'Villa Ker Zon, Saint-Malo',
    statut: 'publiee',
  };
  const rendu = renduImage({ image: pop });
  assert.equal(rendu?.credit, 'Photo : © Inventaire général, ADAGP, base Mérimée (POP)');
  assert.equal(rendu?.urlSource, pop.url_source);
  // Autre hôte ou autre page source : rien.
  assert.equal(imagePubliee({ ...pop, url: 'https://exemple.fr/memoire/X.JPG' }), null);
  assert.equal(imagePubliee({ ...pop, url_source: 'https://exemple.fr/notice/merimee/IA35000153' }), null);
});
