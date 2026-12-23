// Contenu des emails de nouveautés et lien de désinscription.
//
// Sans dépendance Deno : testé sous Node (`npm test`).

/** Le bilan de l'année n'apparaît dans l'app qu'à partir de cinq lectures. */
export const LECTURES_POUR_BILAN = 5;

/** Page web qui ouvre l'app : les messageries retirent les liens anecto://. */
export const LIEN_OUVRIR = 'https://nollier.github.io/anecto/ouvrir/?ecran=aujourdhui';

export interface Lecteur {
  ville: string | null;
  /** Histoires lues dans l'année. */
  lues: number;
}

export interface Message {
  sujet: string;
  texte: string;
  html: string;
}

function echapper(texte: string): string {
  return texte
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

// Mêmes couleurs que les emails de la Communauté.
const C = { terracotta: '#b3402f', roseClair: '#fbeeeb', creme: '#faf6f2', texte: '#1a1a1a', sapin: '#22503f' };

function noel2026({ ville, lues }: Lecteur, desinscription: string): Message {
  const nouveautes = [
    {
      titre: 'Un joker pour ta série',
      texte: 'Tu manques un jour ? Lis le lendemain et ta série continue. Le joker se recharge en une semaine.',
    },
    {
      titre: "Choisis l'histoire de demain",
      texte: 'Après ta lecture, deux histoires te sont proposées. Celle que tu gardes arrive le lendemain.',
    },
    {
      titre: 'La bonne histoire, le bon jour',
      texte: "Ce qui s'est passé un 24 décembre se lit un 24 décembre, quand on connaît la date exacte.",
    },
    {
      titre: 'Vrai ou faux : et les autres ?',
      texte: 'Après ta réponse, tu vois combien de lecteurs se sont trompés, dès que dix ont répondu.',
    },
  ];
  if (lues >= LECTURES_POUR_BILAN) {
    nouveautes.unshift({
      titre: ville ? `Ton année sur ${ville}` : 'Ton année sur Anecto',
      texte: `Tu as lu ${lues} histoires en 2026. Ton bilan t'attend dans l'app jusqu'au 10 janvier.`,
    });
  }

  const sujet = "C'est Noël sur Anecto : tes nouveautés sont là";
  const titre = `Joyeux Noël ! ${nouveautes.length === 5 ? 'Cinq' : 'Quatre'} nouveautés pour toi`;
  const intro = 'Merci de lire Anecto. Voici ce qui change dans ton app à partir de maintenant.';
  const email =
    "Nouveau dès demain : l'histoire du jour arrive aussi par email. Notification, email ou les deux, tu choisis dans les Réglages.";
  const aide =
    "Tu ne vois rien de neuf ? Mets Anecto à jour depuis l'App Store ou Google Play, puis ferme l'app et rouvre-la deux fois.";

  const texte = [
    titre,
    '',
    intro,
    '',
    ...nouveautes.flatMap((n) => [n.titre, n.texte, '']),
    email,
    '',
    `Ouvrir Anecto : ${LIEN_OUVRIR}`,
    '',
    aide,
    '',
    '--',
    'Tu reçois cet e-mail car tu as un compte Anecto.',
    `Ne plus recevoir les annonces : ${desinscription}`,
  ].join('\n');

  const lignes = nouveautes
    .map(
      (n, i) => `<tr>
      <td width="34" valign="top" style="padding:0 12px 18px 0"><div style="width:30px;height:30px;line-height:30px;border-radius:15px;background:${C.roseClair};color:${C.terracotta};font-size:15px;font-weight:700;text-align:center">${i + 1}</div></td>
      <td valign="top" style="padding:0 0 18px"><div style="font-size:16px;font-weight:700;line-height:1.35;color:${C.texte}">${echapper(n.titre)}</div><div style="font-size:15px;line-height:1.5;color:#444444;margin-top:2px">${echapper(n.texte)}</div></td>
    </tr>`,
    )
    .join('');

  const html = `<div style="display:none;max-height:0;overflow:hidden">Un joker pour ta série, une histoire à choisir pour demain, et d'autres surprises.</div>
<div style="background:${C.creme};padding:24px 12px;font-family:-apple-system,BlinkMacSystemFont,'Segoe UI',sans-serif;color:${C.texte}">
<table role="presentation" width="100%" cellspacing="0" cellpadding="0" style="max-width:520px;margin:0 auto;border-collapse:separate;border-radius:14px;overflow:hidden;background:#ffffff">
  <tr><td style="background:${C.sapin};padding:26px 28px 24px">
    <div style="font-family:Georgia,'Times New Roman',serif;font-size:30px;line-height:1;color:#ffffff">Anecto</div>
    <div style="font-size:22px;font-weight:700;line-height:1.3;color:#ffffff;margin-top:18px">${echapper(titre)}</div>
  </td></tr>
  <tr><td style="background:${C.terracotta};height:6px;line-height:6px;font-size:0">&nbsp;</td></tr>
  <tr><td style="padding:24px 28px 28px">
    <p style="font-size:15px;line-height:1.55;color:#333333;margin:0 0 22px">${echapper(intro)}</p>
    <table role="presentation" width="100%" cellspacing="0" cellpadding="0">${lignes}</table>
    <p style="font-size:15px;line-height:1.55;color:#333333;margin:0 0 22px">${echapper(email)}</p>
    <a href="${LIEN_OUVRIR}" style="display:inline-block;background:${C.terracotta};color:#ffffff;font-size:16px;font-weight:700;text-decoration:none;border-radius:12px;padding:14px 26px">Ouvrir Anecto</a>
    <p style="font-size:13px;line-height:1.5;color:#666666;margin:22px 0 0">${echapper(aide)}</p>
  </td></tr>
</table>
<p style="max-width:520px;margin:16px auto 0;font-size:12px;line-height:1.5;color:#666666;text-align:center">Tu reçois cet e-mail car tu as un compte Anecto.<br><a href="${echapper(desinscription)}" style="color:${C.terracotta}">Ne plus recevoir les annonces</a></p>
</div>`;

  return { sujet, texte, html };
}

/** Une campagne par envoi : son nom sert de clé, pour n'écrire qu'une fois. */
export const CAMPAGNES: Record<string, (lecteur: Lecteur, desinscription: string) => Message> = {
  'noel-2026': noel2026,
};

// Lien de désinscription : même code que `annonce-vote/contenu.ts` (pas
// d'import partagé entre fonctions). Le test compare leurs sorties.
export async function lienDesinscription(base: string, userId: string, secret: string): Promise<string> {
  const cle = await crypto.subtle.importKey(
    'raw',
    new TextEncoder().encode(secret),
    { name: 'HMAC', hash: 'SHA-256' },
    false,
    ['sign'],
  );
  const signature = await crypto.subtle.sign('HMAC', cle, new TextEncoder().encode(`annonces:${userId}`));
  const jeton = [...new Uint8Array(signature)]
    .map((b) => b.toString(16).padStart(2, '0'))
    .join('')
    .slice(0, 32);
  return `${base}/desinscription-annonces?u=${encodeURIComponent(userId)}&t=${jeton}`;
}
