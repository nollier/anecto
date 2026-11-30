// node --experimental-strip-types --test \
//   supabase/functions/image-anecdote/commons.test.ts

import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  HAUTEUR_MIN,
  LARGEURS,
  POIDS_MAX_OCTETS,
  RAYON_VILLE_KM,
  auteurExploitable,
  auteurLisible,
  contientDansLOrdre,
  coordonnees,
  distanceKm,
  entiteDansLaVille,
  evaluerCandidat,
  fichierCorrespond,
  idsP131,
  largeurRetenue,
  libelleAccentue,
  libelleCorrespond,
  licenceReutilisable,
  lirePageImage,
  nomsP18,
  normaliserLicence,
  pageFichierCommons,
  qidValide,
  requeteLieu,
  statutAEnregistrer,
  texteAlternatif,
  titreHorsSujet,
  trierEntites,
  urlVignetteAutorisee,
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

test('un Artist mélangeant marque et licence est inexploitable', () => {
  const brut = 'Image details Casio EX ZR1000 Orikrin1998 CC-BY-3.0';
  assert.equal(auteurLisible(brut), brut);
  assert.equal(auteurExploitable(brut), false);
  assert.equal(auteurExploitable('<b>Jeanne Dupont</b>'), true);
  assert.equal(auteurExploitable('Unknown'), false);
});

test('le libellé accentué se cherche avec « de [ville] »', () => {
  assert.equal(
    libelleAccentue('hotel-de-ville', ["L'hôtel de ville de Bordeaux est reconstruit."]),
    'Hôtel de ville',
  );
  assert.equal(
    libelleAccentue('hotel-ville', ['Visite de l’hôtel de ville de Bordeaux.']),
    'Hôtel de ville',
  );
  assert.equal(
    libelleAccentue('gros-horloge', ['Le Gros-Horloge de Rouen sonne midi.']),
    'Gros-Horloge',
  );
  assert.equal(
    libelleAccentue('cathedrale', ['On lève les yeux vers la cathédrale de Strasbourg.']),
    'Cathédrale',
  );
  assert.equal(libelleAccentue('hotel-de-ville', ['La flèche tronquée.']), null);
  assert.equal(requeteLieu('Hôtel de ville', 'Bordeaux'), 'Hôtel de ville de Bordeaux');
  assert.equal(requeteLieu('Gros-Horloge', 'Rouen'), 'Gros-Horloge de Rouen');
  assert.equal(
    requeteLieu('Hôtel de ville de Bordeaux', 'Bordeaux'),
    'Hôtel de ville de Bordeaux',
  );
  assert.equal(qidValide('Q123'), 'Q123');
  assert.equal(qidValide('q123'), null);
  assert.equal(qidValide('123'), null);
  assert.equal(qidValide(''), null);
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

test('le libellé Wikidata doit être le monument, dans la ville', () => {
  assert.equal(libelleCorrespond('Hôtel de ville de Bordeaux', 'Hôtel de ville'), true);
  assert.equal(libelleCorrespond('Station Hôtel de Ville', 'Hôtel de ville'), false);
  assert.equal(libelleCorrespond('Cathédrale Notre-Dame de Rouen', 'Gros-Horloge'), false);
  assert.equal(libelleCorrespond('Gros-Horloge', 'Gros-Horloge'), true);
  assert.equal(libelleCorrespond('Cadran solaire de la cathédrale de Strasbourg', 'Cathédrale'), false);
  assert.equal(libelleCorrespond('Hôtel Cathédrale', 'Cathédrale'), false);
  assert.equal(libelleCorrespond('Cathédrale Notre-Dame de Strasbourg', 'Cathédrale'), true);

  const bordeaux = { nom: 'Bordeaux', qid: 'Q1479', coords: { latitude: 44.84, longitude: -0.58 } };
  const parents = new Map([
    ['Q1479', { id: 'Q1479', labels: { fr: { value: 'Bordeaux' } } }],
  ]);
  assert.equal(
    entiteDansLaVille({ id: 'Q1', claims: { P131: [p131('Q1479')] } }, bordeaux, parents),
    true,
  );
  assert.equal(
    entiteDansLaVille(
      { id: 'Q2', claims: { P131: [p131('Q456')], P625: [p625(45.76, 4.84)] } },
      bordeaux,
      new Map([['Q456', { id: 'Q456', labels: { fr: { value: 'Lyon' } } }]]),
    ),
    false,
  );
  assert.equal(
    entiteDansLaVille({ id: 'Q3', claims: { P625: [p625(44.84, -0.57)] } }, bordeaux, new Map()),
    true,
  );
  assert.ok(distanceKm(bordeaux.coords, { latitude: 48.86, longitude: 2.35 }) > RAYON_VILLE_KM);
  assert.deepEqual(idsP131({ claims: { P131: [p131('Q1479')] } }), ['Q1479']);
  assert.deepEqual(coordonnees({ claims: { P625: [p625(44.84, -0.58)] } })?.latitude, 44.84);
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
          title: 'File:Hotel_de_ville_de_Bordeaux.jpg',
          imageinfo: [
            {
              thumburl: 'https://upload.wikimedia.org/wikipedia/commons/thumb/a/ab/F.jpg/480px-F.jpg',
              thumbwidth: 480,
              thumbheight: 360,
              descriptionurl: 'https://commons.wikimedia.org/wiki/File:F.jpg',
              mime: 'image/jpeg',
              extmetadata: {
                LicenseShortName: { value: 'CC BY-SA 4.0' },
                Artist: { value: 'Jeanne' },
                ImageDescription: { value: '<b>Hôtel de ville de Bordeaux</b>' },
              },
            },
          ],
        },
      },
    },
  });
  assert.equal(page?.thumbwidth, 480);
  assert.equal(page?.titre, 'Hotel de ville de Bordeaux');
  assert.equal(page?.description, 'Hôtel de ville de Bordeaux');
  assert.equal(page?.licenseShortName, 'CC BY-SA 4.0');
  assert.equal(lirePageImage({ query: { pages: { '-1': {} } } }), null);
});

test('un fichier Commons hors sujet ou hors ville est refusé', () => {
  assert.equal(
    fichierCorrespond('Station Hôtel de Ville tramway de Bordeaux', '', 'Hôtel de ville', 'Bordeaux'),
    false,
  );
  assert.equal(
    fichierCorrespond('Hôtel de ville de Bordeaux façade', '', 'Hôtel de ville', 'Bordeaux'),
    true,
  );
  assert.equal(
    fichierCorrespond('Cathédrale Notre-Dame de Rouen', 'vue du Gros-Horloge', 'Gros-Horloge', 'Rouen'),
    false,
  );
  assert.equal(
    fichierCorrespond('Gros-Horloge de Rouen', '', 'Gros-Horloge', 'Rouen'),
    true,
  );
  assert.equal(
    fichierCorrespond('Cadran solaire de la cathédrale de Strasbourg', '', 'Cathédrale', 'Strasbourg'),
    false,
  );
  assert.equal(
    fichierCorrespond('Hôtel Cathédrale Strasbourg', '', 'Cathédrale', 'Strasbourg'),
    false,
  );
  assert.equal(
    fichierCorrespond('Cathédrale Notre-Dame de Strasbourg', '', 'Cathédrale', 'Strasbourg'),
    true,
  );
  assert.equal(
    fichierCorrespond('Façade', 'Le Gros-Horloge de Rouen au soleil', 'Gros-Horloge', 'Rouen'),
    true,
  );
  assert.equal(titreHorsSujet('Vue depuis la cathédrale de Strasbourg', 'Cathédrale'), true);
  assert.equal(contientDansLOrdre('belleville', ['ville']), false);
});

test('on vise 480 px, puis 400, puis 320, jamais plus large', () => {
  assert.equal(POIDS_MAX_OCTETS, 150_000);
  assert.equal(HAUTEUR_MIN, 160);
  assert.deepEqual(LARGEURS, [480, 400, 320]);
  assert.equal(
    largeurRetenue([
      { largeur: 480, octets: 200_000 },
      { largeur: 400, octets: 149_999 },
      { largeur: 320, octets: 40_000 },
    ]),
    400,
  );
  assert.equal(
    largeurRetenue([
      { largeur: 800, octets: 40_000 },
      { largeur: 480, octets: 150_000 },
      { largeur: 400, octets: null },
    ]),
    null,
  );
  assert.equal(
    largeurRetenue([
      { largeur: 480, octets: 80_000 },
      { largeur: 320, octets: 20_000 },
    ]),
    480,
  );
});

test('les vignettes viennent de upload ou thumb, en https, hôte exact', () => {
  assert.equal(
    urlVignetteAutorisee('https://upload.wikimedia.org/wikipedia/commons/thumb/a/ab/F.jpg/480px-F.jpg'),
    true,
  );
  assert.equal(urlVignetteAutorisee('https://thumb.wikimedia.org/a/ab/F.jpg/480px-F.jpg'), true);
  assert.equal(urlVignetteAutorisee('http://upload.wikimedia.org/wikipedia/commons/a/ab/F.jpg'), false);
  assert.equal(urlVignetteAutorisee('https://upload.wikimedia.org.evil.com/F.jpg'), false);
  assert.equal(urlVignetteAutorisee('https://evil.upload.wikimedia.org/F.jpg'), false);
  assert.equal(urlVignetteAutorisee('https://user@upload.wikimedia.org/F.jpg'), false);
  assert.equal(pageFichierCommons('https://commons.wikimedia.org/wiki/File:F.jpg'), true);
  assert.equal(pageFichierCommons('https://upload.wikimedia.org/wikipedia/commons/a/ab/F.jpg'), false);
  assert.equal(pageFichierCommons('http://commons.wikimedia.org/wiki/File:F.jpg'), false);
});

test('une vignette publiable a sa licence, son auteur et son poids', () => {
  const base: InfosVignette = {
    thumburl: 'https://upload.wikimedia.org/wikipedia/commons/thumb/a/ab/F.jpg/480px-F.jpg',
    thumbwidth: 480,
    thumbheight: 320,
    descriptionurl: 'https://commons.wikimedia.org/wiki/File:F.jpg',
    mime: 'image/jpeg',
    artist: '<b>Jeanne Dupont</b>',
    licenseShortName: 'CC BY-SA 4.0',
    contentLength: 80_000,
    titre: 'F',
    description: '',
  };
  const ok = evaluerCandidat(base, texteAlternatif('Bordeaux', 'La flèche tronquée'));
  assert.equal(ok?.auteur, 'Jeanne Dupont');
  assert.equal(ok?.licence, 'CC BY-SA 4.0');
  assert.equal(ok?.texte_alternatif, 'La flèche tronquée, Bordeaux');
  assert.equal(ok?.statut, 'proposee');
  assert.equal(ok?.legende, null);
  assert.equal(ok?.type_vue, 'inconnu');
  assert.equal(ok?.url_source, 'https://commons.wikimedia.org/wiki/File:F.jpg');

  assert.equal(evaluerCandidat({ ...base, licenseShortName: 'CC BY-NC 4.0' }, 'Flèche'), null);
  assert.equal(evaluerCandidat({ ...base, artist: 'Unknown', licenseShortName: 'CC BY 4.0' }, 'Flèche'), null);
  assert.equal(
    evaluerCandidat({ ...base, artist: null, licenseShortName: 'Public domain' }, 'Flèche')?.auteur,
    'auteur inconnu',
  );
  const aVerifier = evaluerCandidat(
    { ...base, artist: 'Image details Casio EX ZR1000 Orikrin1998 CC-BY-3.0' },
    'Flèche',
  );
  assert.equal(aVerifier?.statut, 'a_verifier');
  assert.equal(aVerifier?.auteur, 'Image details Casio EX ZR1000 Orikrin1998 CC-BY-3.0');
  assert.notEqual(aVerifier?.auteur, 'Orikrin1998');
  assert.notEqual(aVerifier?.auteur, 'auteur inconnu');
  assert.equal(aVerifier?.type_vue, 'inconnu');

  assert.equal(evaluerCandidat({ ...base, contentLength: 150_000 }, 'Flèche'), null);
  assert.equal(evaluerCandidat({ ...base, mime: 'image/svg+xml' }, 'Flèche'), null);
  assert.equal(evaluerCandidat({ ...base, thumburl: 'https://exemple.fr/f.jpg' }, 'Flèche'), null);
  assert.equal(evaluerCandidat({ ...base, thumbwidth: 800 }, 'Flèche'), null);
  assert.equal(evaluerCandidat({ ...base, thumbheight: 80 }, 'Flèche'), null);
  assert.equal(
    evaluerCandidat(
      { ...base, thumburl: 'https://thumb.wikimedia.org/a/ab/F.jpg/480px-F.jpg', thumbwidth: 320, thumbheight: 200 },
      'Flèche',
    )?.url.startsWith('https://thumb.wikimedia.org/'),
    true,
  );
  assert.equal(statutAEnregistrer('a_verifier'), 'a_verifier');
  assert.equal(statutAEnregistrer('proposee'), 'proposee');
  assert.equal(statutAEnregistrer('publiee'), 'proposee');
});

function p131(id: string) {
  return { mainsnak: { datavalue: { value: { id } } } };
}

function p625(latitude: number, longitude: number) {
  return { mainsnak: { datavalue: { value: { latitude, longitude } } } };
}
