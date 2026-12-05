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

  const p = 'font-size:15px;line-height:1.55;color:#333;margin:0 0 14px';
  const lignes = suivantes
    .map(
      (o) =>
        `<div style="font-size:15px;color:#444;margin:4px 0">${echapper(o.libelle)} : ${o.pourcentage} %</div>`
    )
    .join('\n');

  const html = `<div style="background:#f3efeb;padding:24px 12px;font-family:-apple-system,BlinkMacSystemFont,'Segoe UI',sans-serif;color:#1a1a1a">
<div style="max-width:520px;margin:0 auto;background:#fff;border-radius:12px;padding:32px 28px">
  <div style="font-family:Georgia,'Times New Roman',serif;font-size:26px;color:#a8402f;margin-bottom:16px">Anecto</div>
  <div style="font-size:22px;font-weight:700;margin-bottom:12px">${titre}</div>
  <p style="${p}">${merci}</p>
  <div style="padding:12px 14px;border:1px solid #e2ddd8;border-radius:10px;margin:0 0 18px">
    <div style="font-size:17px;font-weight:700;color:#a8402f;margin-bottom:6px">&#129351; ${echapper(gagnante.libelle)} : ${gagnante.pourcentage} %</div>
    ${lignes}
  </div>
  <p style="${p}"><strong>Ce qui change :</strong> ${change}</p>
  <p style="${p}"><strong>Quand ?</strong> ${quand}</p>
  ${rappel ? `<p style="${p}">${echapper(rappel)}</p>` : ''}
  <p style="font-size:14px;line-height:1.55;color:#444;margin:0">Une idée ? Propose-la dans l'onglet <strong>Communauté</strong>.</p>
</div>
<p style="max-width:520px;margin:16px auto 0;font-size:12px;line-height:1.5;color:#666;text-align:center">
  Tu reçois cet e-mail car tu as un compte Anecto.
  <a href="${echapper(lienDesinscription)}" style="color:#b3402f">Ne plus recevoir les annonces de vote</a>
</p>
</div>`;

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
