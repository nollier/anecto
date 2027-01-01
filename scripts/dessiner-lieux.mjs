// Dessine les épingles de la carte et les macarons (assets/lieux). À relancer
// après avoir changé un dessin ; il faut Playwright, absent des dépendances :
//   node scripts/dessiner-lieux.mjs
// puis réduire les fichiers à 64 couleurs (pngquant, ou Pillow).
// Les types de lieu sont ceux de src/lib/macarons.ts.
import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';
const { chromium } = createRequire(import.meta.url)('playwright');

const ROUGE = '#b3402f';
const BLEU = '#1f4e6e';
const VERT = '#4b6b3c';

const DESSINS = {
  tour: [ROUGE, 'M8 21V9l4-6 4 6v12M5 21h14M10.5 21v-4a1.5 1.5 0 0 1 3 0v4M10 11h4'],
  cloche: [ROUGE, 'M12 3v2M6 17c2-2 1-8 3-10.5a4 4 0 0 1 6 0C17 9 16 15 18 17zM10.5 20h3'],
  colonne: [BLEU, 'M9 7h6M10 7v11M14 7v11M7 18h10M5 21h14M12 7V3'],
  theatre: [VERT, 'M3 9l9-6 9 6zM5 9v9M9.7 9v9M14.3 9v9M19 9v9M3 21h18M4 18h16'],
  eglise: [ROUGE, 'M12 2v5M10.3 3.7h3.4M7 21V12l5-5 5 5v9M4 21h16M10.3 21v-4a1.7 1.7 0 0 1 3.4 0v4'],
  pont: [BLEU, 'M2 9h20M3 9v9M21 9v9M12 9v9M3 18a4.5 5 0 0 1 9 0M12 18a4.5 5 0 0 1 9 0'],
  fontaine: [BLEU, 'M4 14h16l-2 6H6zM12 14V7M12 7c-1-3-5-3-5 1M12 7c1-3 5-3 5 1'],
  maison: [VERT, 'M4 21V8l8-4 8 4v13zM8 11v2M12 11v2M16 11v2M10 21v-4h4v4'],
  // Sans croix : les cimetières sont de toutes confessions.
  tombe: [VERT, 'M7 21V9a5 5 0 0 1 10 0v12M4 21h16M10 10h4M10 13.5h4'],
  gare: [ROUGE, 'M3 20V11a9 7 0 0 1 18 0v9zM3 12h18M9 20V5M15 20V5'],
  stade: [BLEU, 'M3 9c0-5 18-5 18 0v7c0 5-18 5-18 0zM3 9c0 5 18 5 18 0'],
  bateau: [BLEU, 'M3 14h18l-3 6H6zM12 14V4l6 7h-6'],
  arbre: [VERT, 'M12 21v-9M12 16a6 6 0 0 1-3.5-11 4 4 0 0 1 7 0A6 6 0 0 1 12 16zM8 21h8'],
};
const BALADE = 'M24 66c10-22 18 6 28-12s14-16 24-22M24 66v.1M76 32v.1';

const FESTON = (() => {
  const n = 24;
  let d = '';
  for (let i = 0; i <= n; i++) {
    const a = (i / n) * 2 * Math.PI;
    const p = `${(50 + 45 * Math.cos(a)).toFixed(1)} ${(50 + 45 * Math.sin(a)).toFixed(1)}`;
    d += i ? `A6 6 0 0 1 ${p}` : `M${p}`;
  }
  return `${d}Z`;
})();

const trait = (d, couleur, largeur, repere = '') =>
  `<path d="${d}" transform="${repere}" fill="none" stroke="${couleur}" stroke-width="${largeur}" stroke-linecap="round" stroke-linejoin="round"/>`;

function epingle(d, fond, encre, bord, largeur) {
  return `<svg xmlns="http://www.w3.org/2000/svg" width="42" height="42" viewBox="0 0 42 42">
    <circle cx="21" cy="22" r="17.6" fill="#3c281e" opacity=".22"/>
    <circle cx="21" cy="21" r="${17 - largeur / 2}" fill="${fond}" stroke="${bord}" stroke-width="${largeur}"/>
    ${trait(d, encre, 2.1, 'translate(10.5 10.5) scale(.875)')}</svg>`;
}
function macaron(taille, fond, encre, dessin, contour = '') {
  return `<svg xmlns="http://www.w3.org/2000/svg" width="${taille}" height="${taille}" viewBox="0 0 100 100">
    <path d="${FESTON}" fill="${fond}" ${contour}/><circle cx="50" cy="50" r="36.5" fill="none" stroke="${encre}" stroke-width="1.4"/>${dessin}</svg>`;
}

const images = [];
for (const [type, [couleur, d]] of Object.entries(DESSINS)) {
  images.push([`${type}-decouvrir@3x`, 3, epingle(d, '#fff', '#6f6761', '#aaa19a', 2)]);
  images.push([`${type}-portee@3x`, 3, epingle(d, '#fff', ROUGE, ROUGE, 3)]);
  images.push([`${type}-gagne@3x`, 3, epingle(d, ROUGE, '#fff', '#fff', 2)]);
  const grand = trait(d, '#fff', 1.75, 'translate(25 25) scale(2.08)');
  images.push([`macaron-${type}`, 2, macaron(236, couleur, '#fff', grand)]);
  const pale = trait(d, '#a0978f', 1.75, 'translate(25 25) scale(2.08)');
  images.push([`macaron-${type}-vide`, 3, macaron(92, '#f1ece6', '#a0978f', pale, 'stroke="#aaa19a" stroke-width="1.5" stroke-dasharray="3 3"')]);
}
images.push(['macaron-balade', 2, macaron(236, BLEU, '#fff', trait(BALADE, '#fff', 5))]);
images.push(['macaron-balade-vide', 3, macaron(92, '#f1ece6', '#a0978f', trait(BALADE, '#a0978f', 5), 'stroke="#aaa19a" stroke-width="1.5" stroke-dasharray="3 3"')]);

const navigateur = await chromium.launch();
for (const densite of [2, 3]) {
  const page = await navigateur.newPage({ deviceScaleFactor: densite });
  for (const [nom, d, svg] of images.filter((i) => i[1] === densite)) {
    await page.setContent(`<style>body{margin:0}svg{display:block}</style>${svg}`);
    await page.locator('svg').screenshot({
      path: fileURLToPath(new URL(`../assets/lieux/${nom}.png`, import.meta.url)),
      omitBackground: true,
    });
  }
}
await navigateur.close();
