// Contenu de l'email de résultat d'un vote et lien de désinscription.
//
// Sans dépendance Deno : testé sous Node (`npm test`).

export interface OptionResultat {
  libelle: string;
  pourcentage: number;
}

function echapper(texte: string): string {
  return texte
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

// Gabarit commun aux emails de la Communauté, aux couleurs de l'app :
// terracotta #b3402f, rose clair #fbeeeb, crème #faf6f2, texte #1a1a1a.
// Tableaux et styles en ligne : seule mise en page que tous les clients mail
// respectent. Même code dans annonce-vote et resultat-vote (pas d'import
// partagé entre fonctions).
export const COULEURS = {
  terracotta: '#b3402f',
  roseClair: '#fbeeeb',
  rosePiste: '#f3d9d3',
  creme: '#faf6f2',
  texte: '#1a1a1a',
  gris: '#555555',
};

export function gabarit(surtitre: string, titre: string, corps: string, lienDesinscription: string): string {
  const c = COULEURS;
  return `<div style="background:${c.creme};padding:24px 12px;font-family:-apple-system,BlinkMacSystemFont,'Segoe UI',sans-serif;color:${c.texte}">
<table role="presentation" width="100%" cellspacing="0" cellpadding="0" style="max-width:520px;margin:0 auto;border-collapse:separate;border-radius:14px;overflow:hidden;background:#ffffff">
  <tr><td style="background:${c.terracotta};padding:22px 28px">
    <div style="font-family:Georgia,'Times New Roman',serif;font-size:30px;line-height:1;color:#ffffff">Anecto</div>
    <div style="font-size:12px;letter-spacing:1px;text-transform:uppercase;color:${c.roseClair};margin-top:8px">${surtitre}</div>
  </td></tr>
  <tr><td style="padding:28px 28px 30px">
    <div style="font-size:22px;font-weight:700;line-height:1.3;margin-bottom:6px">${titre}</div>
    <div style="width:44px;height:4px;background:${c.terracotta};border-radius:2px;margin-bottom:18px"></div>
    ${corps}
  </td></tr>
</table>
<p style="max-width:520px;margin:16px auto 0;font-size:12px;line-height:1.5;color:#666;text-align:center">
  Tu reçois cet e-mail car tu as un compte Anecto.
  <a href="${echapper(lienDesinscription)}" style="color:${c.terracotta}">Ne plus recevoir les annonces de vote</a>
</p>
</div>`;
}

/** Encadré rose à liseré terracotta. */
export function encadre(contenu: string): string {
  return `<div style="background:${COULEURS.roseClair};border-left:4px solid ${COULEURS.terracotta};border-radius:8px;padding:12px 14px;margin:0 0 12px;font-size:15px;line-height:1.55;color:#333">${contenu}</div>`;
}

/** Options triées du plus voté au moins voté. */
export function trier(options: OptionResultat[]): OptionResultat[] {
  return [...options].sort((a, b) => b.pourcentage - a.pourcentage);
}

export function messageResultat(
  numero: number,
  options: OptionResultat[],
  lienDesinscription: string
): { sujet: string; texte: string; html: string } {
  const [gagnante, deuxieme, ...reste] = trier(options);
  const suivantes = [deuxieme, ...reste].filter(Boolean);
  const sujet = 'Anecto : vous avez choisi, les images arrivent';
  const titre = numero === 1 ? 'Le verdict du premier vote' : `Le verdict du vote n°${numero}`;
  const merci =
    "Merci à toutes celles et ceux qui ont voté ! Vous avez choisi la prochaine nouveauté d'Anecto :";
  const change =
    "quand une image libre de droits existe, une photo du lieu ou un document d'époque apparaîtra à la fin de l'anecdote. On préfère ne rien mettre plutôt qu'une image qui ne correspond pas : toutes les anecdotes n'en auront donc pas.";
  const quand =
    "La mise à jour d'Anecto arrive dans quelques jours sur l'App Store et Google Play. On vous prévient dès qu'elle est disponible.";
  const rappel = deuxieme
    ? `« ${deuxieme.libelle} » n'est pas oublié : cette option reviendra au prochain vote.`
    : '';

  const texte = [
    titre,
    '',
    merci,
    '',
    `${gagnante.libelle} : ${gagnante.pourcentage} %`,
    ...suivantes.map((o) => `${o.libelle} : ${o.pourcentage} %`),
    '',
    `Ce qui change : ${change}`,
    '',
    `Quand ? ${quand}`,
    '',
    ...(rappel ? [rappel, ''] : []),
    "Une idée ? Propose-la dans l'onglet Communauté.",
    '',
    '--',
    'Tu reçois cet e-mail car tu as un compte Anecto.',
    `Ne plus recevoir les annonces de vote : ${lienDesinscription}`,
  ].join('\n');

  const c = COULEURS;
  const barre = (o: OptionResultat, gagne: boolean) => `<tr><td style="padding:0 0 12px">
      <table role="presentation" width="100%" cellspacing="0" cellpadding="0"><tr>
        <td style="font-size:15px;${gagne ? `font-weight:700;color:${c.terracotta}` : `color:${c.texte}`}">${gagne ? '&#129351; ' : ''}${echapper(o.libelle)}</td>
        <td align="right" style="font-size:15px;font-weight:700;color:${gagne ? c.terracotta : c.gris}">${o.pourcentage} %</td>
      </tr></table>
      <table role="presentation" width="100%" cellspacing="0" cellpadding="0" style="margin-top:6px;background:${c.roseClair};border-radius:5px"><tr>
        ${o.pourcentage > 0 ? `<td width="${o.pourcentage}%" style="height:10px;line-height:10px;font-size:0;background:${gagne ? c.terracotta : c.rosePiste};border-radius:5px">&nbsp;</td>` : ''}
        ${o.pourcentage < 100 ? '<td style="height:10px;line-height:10px;font-size:0">&nbsp;</td>' : ''}
      </tr></table>
    </td></tr>`;
  const resultats = `<table role="presentation" width="100%" cellspacing="0" cellpadding="0" style="margin:0 0 18px">${[gagnante, ...suivantes].map((o, i) => barre(o, i === 0)).join('')}</table>`;
  const p = `font-size:15px;line-height:1.55;color:#333;margin:0 0 14px`;
  const corps = `<p style="${p}">${merci}</p>
    ${resultats}
    ${encadre(`<strong style="color:${c.terracotta}">Ce qui change</strong><br>${change.charAt(0).toUpperCase()}${change.slice(1)}`)}
    ${encadre(`<strong style="color:${c.terracotta}">Quand ?</strong><br>${quand}`)}
    ${rappel ? `<p style="${p};margin-top:18px">${echapper(rappel)}</p>` : ''}
    <p style="font-size:14px;line-height:1.55;color:#444;margin:0">Une idée ? Propose-la dans l'onglet <strong style="color:${c.terracotta}">Communauté</strong>.</p>`;
  const html = gabarit(`Communauté · Vote n°${numero}`, titre, corps, lienDesinscription);

  return { sujet, texte, html };
}

// Lien de désinscription : même code que `annonce-vote/contenu.ts` (pas
// d'import partagé entre fonctions).

function hex(octets: ArrayBuffer): string {
  return [...new Uint8Array(octets)].map((b) => b.toString(16).padStart(2, '0')).join('');
}

export async function jetonDesinscription(userId: string, secret: string): Promise<string> {
  const cle = await crypto.subtle.importKey(
    'raw',
    new TextEncoder().encode(secret),
    { name: 'HMAC', hash: 'SHA-256' },
    false,
    ['sign']
  );
  const signature = await crypto.subtle.sign(
    'HMAC',
    cle,
    new TextEncoder().encode(`annonces:${userId}`)
  );
  return hex(signature).slice(0, 32);
}

export async function lienDesinscription(
  baseFonctions: string,
  userId: string,
  secret: string
): Promise<string> {
  const t = await jetonDesinscription(userId, secret);
  return `${baseFonctions}/desinscription-annonces?u=${encodeURIComponent(userId)}&t=${t}`;
}
