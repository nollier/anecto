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

const PHOTO = {
  url: 'https://upload.wikimedia.org/a.jpg?x=1&y=2', largeur: 500, hauteur: 375, auteur: 'Jeanne "J" Dupont',
  licence: 'CC BY-SA 4.0', url_source: 'https://commons.wikimedia.org/wiki/File:A.jpg',
  texte_alternatif: 'Le pont vu du quai', legende: null,
};

test('l’histoire complète, sa source, sa photo créditée et la désinscription', () => {
  const a = { ...BASE, body: 'Un début.\n\nUn milieu.\n\nUne fin.', source: 'Archives', source_url: 'https://x.fr/?a=1&b=2' };
  const { sujet, texte, html } = messageEdition(a, LIEN, PHOTO);
  assert.equal(sujet, 'Lyon : Le pont disparu');
  for (const corps of [texte, html]) {
    for (const bout of ['Un pont entier disparaît en une nuit', 'Un début.', 'Un milieu.', 'Une fin.', 'Archives', LIEN_OUVRIR]) {
      assert.ok(corps.includes(bout), bout);
    }
    assert.match(corps, /Photo : Jeanne .*Dupont, CC BY-SA 4\.0, Wikimedia Commons/);
  }
  assert.ok(texte.includes(LIEN));
  assert.ok(html.includes('l=edition&amp;u=abc&amp;t=def') && html.includes('a=1&amp;b=2'));
  assert.match(html, /<img src="https:\/\/upload\.wikimedia\.org\/a\.jpg\?x=1&amp;y=2" width="520" alt="Le pont vu du quai"/);
});

test('sans photo : ni cadre vide, ni crédit ; une photo verticale est réduite', () => {
  const { texte, html } = messageEdition(BASE, LIEN);
  assert.ok(!html.includes('<img') && !/Photo :/.test(texte + html));
  assert.ok(!/null|undefined/.test(texte + html));
  const pop = { ...PHOTO, largeur: 300, hauteur: 600, url_source: 'https://www.pop.culture.gouv.fr/notice/merimee/PA1' };
  const verticale = messageEdition(BASE, LIEN, pop).html;
  assert.ok(verticale.includes('width="220"') && verticale.includes('base Mérimée (POP)'));
});

test('jour de quiz : la question et le bouton avant l’histoire, la réponse à la fin, rien dans le sujet', () => {
  const { sujet, texte, html } = messageEdition(
    { ...BASE, quiz_affirmation: 'Le pont a brûlé.', quiz_reponse: false }, LIEN, PHOTO,
  );
  assert.equal(sujet, 'Vrai ou faux ? Une question sur Lyon');
  for (const corps of [texte, html]) {
    const ordre = ['Le pont a brûlé.', LIEN_OUVRIR, BASE.hook, 'raconte un petit bout', 'Réponse : faux.'].map((b) => corps.indexOf(b));
    assert.ok(ordre.every((p, i) => p >= 0 && (i === 0 || p > ordre[i - 1])), String(ordre));
    assert.ok(!corps.slice(0, ordre[1]).includes(BASE.title));
  }
  // La photo ne souffle pas la réponse : elle vient après la question et le bouton.
  assert.ok(html.indexOf('<img') > html.indexOf(LIEN_OUVRIR));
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

test('la photo ouvre l’email, son crédit suit la source', () => {
  const a = { ...BASE, source: 'Archives', source_url: 'https://x.fr/' };
  // Sans l'aperçu caché du début, qui répète le texte.
  const html = messageEdition(a, LIEN, PHOTO).html.split('</div>').slice(1).join('</div>');
  const ordre = ['<img', BASE.hook, 'raconte un petit bout', 'Source :', 'Photo :', LIEN_OUVRIR].map((b) => html.indexOf(b));
  assert.ok(ordre.every((p, i) => p >= 0 && (i === 0 || p > ordre[i - 1])), String(ordre));
});
