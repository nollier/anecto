import { test } from 'node:test';
import assert from 'node:assert/strict';
import { enTete, extrait, LIEN_OUVRIR, messageEdition } from './message.ts';
import { entetesDesinscription, jetonEdition, lienDesinscriptionEdition } from './jeton.ts';
import { jetonEdition as jetonVerifie, jetonRelance } from '../desinscription/jeton.ts';

const LIEN = 'https://exemple.supabase.co/functions/v1/desinscription?l=edition&u=abc&t=def';
const COMPTE = '123e4567-e89b-12d3-a456-426614174000';
const PHRASE = 'Cette phrase de test raconte un petit bout de la grande histoire de la ville. ';
const BASE = {
  city: 'Lyon',
  title: 'Le pont disparu',
  hook: 'Un pont entier disparaît en une nuit',
  body: PHRASE.repeat(12).trim(),
  period: '1711',
};

test('le début seulement, avec le lien vers l’app et la désinscription', () => {
  const { sujet, texte, html } = messageEdition(BASE, LIEN);
  assert.equal(sujet, 'Lyon : Le pont disparu');
  for (const corps of [texte, html]) {
    assert.ok(corps.includes('Un pont entier disparaît en une nuit'));
    assert.ok(corps.includes(LIEN_OUVRIR));
    assert.ok(!corps.includes(BASE.body), 'le texte entier ne part pas');
  }
  assert.ok(texte.includes(LIEN));
  assert.ok(html.includes('l=edition&amp;u=abc&amp;t=def'));
});

test('jour de quiz : ni titre, ni accroche, ni début du texte', () => {
  const { sujet, texte, html } = messageEdition(
    { ...BASE, quiz_affirmation: 'Le pont a brûlé.', quiz_reponse: false }, LIEN,
  );
  assert.equal(sujet, 'Vrai ou faux ? Une question sur Lyon');
  for (const corps of [texte, html]) {
    assert.ok(corps.includes('Le pont a brûlé.'));
    assert.ok(!corps.includes(BASE.hook) && !corps.includes(BASE.title) && !corps.includes(PHRASE.trim()));
  }
});

test('sans accroche, le titre prend sa place ; le HTML est échappé', () => {
  const { html } = messageEdition({ ...BASE, hook: null, title: 'Le <pont> & lui' }, LIEN);
  assert.ok(html.includes('Le &lt;pont&gt; &amp; lui'));
});

test('l’accroche qui répète le début du texte laisse la place au titre', () => {
  const debut = 'En 1829, le pont de bois brûle en une nuit devant toute la ville réunie.';
  const accroche = 'En 1829, le pont de bois brûle en une nuit';
  assert.equal(enTete('Les flammes du quai', accroche, debut), 'Les flammes du quai');
  assert.equal(enTete('Les flammes du quai', 'Personne ne l’a vu venir', debut), 'Personne ne l’a vu venir');
  // Un titre aussi répétitif n'apporte rien : l'accroche reste.
  assert.equal(enTete('Le pont de bois brûle', accroche, debut), accroche);
});

test('extrait : coupé entre deux phrases, jamais au-delà de 320 caractères', () => {
  const e = extrait(BASE.body);
  assert.ok(e.endsWith('.') && e.length >= 140 && e.length <= 320);
  assert.equal(extrait('Texte court.'), 'Texte court.');
  const longue = extrait(`${'mot '.repeat(200)}fin.`);
  assert.ok(longue.length <= 321 && longue.endsWith('mot…'));
  // Une abréviation suivie d'une minuscule ne coupe pas la phrase.
  const abrege = extrait(`Au no. 12 de la rue, ${'on raconte '.repeat(14)}ceci. Puis la suite arrive.`);
  assert.ok(abrege.endsWith('ceci.'));
});

test('le lien de l’édition n’est pas celui des relances', async () => {
  const jeton = await jetonEdition(COMPTE, 'secret');
  assert.equal(jeton, await jetonVerifie(COMPTE, 'secret'));
  assert.notEqual(jeton, await jetonRelance(COMPTE, 'secret'));
  const url = new URL(await lienDesinscriptionEdition('https://x.fr/functions/v1/', COMPTE, 'secret'));
  assert.equal(url.pathname, '/functions/v1/desinscription');
  assert.equal(url.searchParams.get('l'), 'edition');
  assert.equal(url.searchParams.get('t'), jeton);
  assert.match(entetesDesinscription(url.toString())['List-Unsubscribe'], /^<https:.*>$/);
});
