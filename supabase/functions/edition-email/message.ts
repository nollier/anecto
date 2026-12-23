// L'email du jour : le début de l'histoire, la suite dans l'app.
//
// Pas le texte entier, comme pour la notification : lue dans la boîte mail,
// l'anecdote ne compterait ni dans la série ni dans l'historique, et sa source
// ne serait plus vérifiable d'un geste.

/** Page web qui ouvre l'app : les messageries retirent les liens anecto://. */
export const LIEN_OUVRIR = 'https://nollier.github.io/anecto/ouvrir/?ecran=aujourdhui';

export interface AnecdoteDuJour {
  city: string;
  title: string;
  hook: string | null;
  body: string;
  period: string | null;
  quiz_affirmation?: string | null;
  quiz_reponse?: boolean | null;
}

function echapper(texte: string): string {
  return texte
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

const EXTRAIT_MIN = 140;
const EXTRAIT_MAX = 320;

/**
 * Les premières phrases, coupées entre deux phrases tant que possible. Une
 * première phrase plus longue que la limite est coupée à un mot.
 */
export function extrait(corps: string): string {
  const texte = corps.replace(/\s+/g, ' ').trim();
  if (texte.length <= EXTRAIT_MIN) return texte;

  let fin = 0;
  for (const m of texte.matchAll(/[.!?…]["»”)]*(?=\s+[A-ZÀ-ÖØ-Þ«"“])|[.!?…]\s?»(?=\s)/g)) {
    const position = m.index + m[0].length;
    if (position > EXTRAIT_MAX) break;
    fin = position;
    if (fin >= EXTRAIT_MIN) break;
  }
  if (fin === 0) {
    const coupe = texte.lastIndexOf(' ', EXTRAIT_MAX);
    return `${texte.slice(0, coupe > 0 ? coupe : EXTRAIT_MAX).replace(/[\s,;:]+$/, '')}…`;
  }
  return texte.slice(0, fin);
}

const MOTS = /[\p{L}\p{N}]{4,}/gu;

/** Part des mots de `phrase` déjà présents dans `texte`, de 0 à 1. */
function repetition(phrase: string, texte: string): number {
  const mots = phrase.toLowerCase().match(MOTS) ?? [];
  const deja = new Set(texte.toLowerCase().match(MOTS) ?? []);
  return mots.length === 0 ? 0 : mots.filter((m) => deja.has(m)).length / mots.length;
}

/**
 * L'accroche, sauf si elle dit la même chose que le début affiché juste
 * dessous (une histoire sur trois) : le titre prend alors sa place, s'il se
 * répète moins.
 */
export function enTete(titre: string, accroche: string | null, debut: string): string {
  const a = accroche?.trim();
  if (!a) return titre;
  const r = repetition(a, debut);
  return r >= 0.7 && repetition(titre, debut) < r ? titre : a;
}

export function messageEdition(
  a: AnecdoteDuJour,
  lienDesinscription: string,
): { sujet: string; texte: string; html: string } {
  // Jour de quiz : la question seule. Le titre ou le début du texte
  // donneraient la réponse.
  const quiz = !!a.quiz_affirmation && typeof a.quiz_reponse === 'boolean';
  const surtitre = quiz
    ? `Vrai ou faux ? · ${a.city}`
    : `Anecdote du jour · ${a.city}${a.period ? ` · ${a.period}` : ''}`;
  const debut = quiz ? "Réponds, puis découvre l'histoire vraie." : extrait(a.body);
  const titre = quiz ? a.quiz_affirmation! : enTete(a.title, a.hook, debut);
  const bouton = quiz ? "Répondre dans l'app" : "Lire la suite dans l'app";
  const sujet = quiz ? `Vrai ou faux ? Une question sur ${a.city}` : `${a.city} : ${a.title}`;
  const pied =
    "Tu reçois ton histoire du jour car tu as un compte Anecto. Notification, email ou les deux, et à quelle heure : tu choisis dans les Réglages de l'app.";

  const texte = [
    surtitre,
    '',
    titre,
    '',
    debut,
    '',
    `${bouton} : ${LIEN_OUVRIR}`,
    '',
    '---',
    pied,
    `Ne plus recevoir l'anecdote par e-mail : ${lienDesinscription}`,
  ].join('\n');

  const html = `<div style="background:#faf6f2;padding:24px 12px;font-family:-apple-system,BlinkMacSystemFont,'Segoe UI',sans-serif;color:#1a1a1a">
<table role="presentation" width="100%" cellspacing="0" cellpadding="0" style="max-width:520px;margin:0 auto;background:#ffffff;border-radius:14px">
  <tr><td style="padding:28px 26px 30px">
    <div style="font-family:Georgia,'Times New Roman',serif;font-size:26px;line-height:1;color:#b3402f;margin-bottom:20px">Anecto</div>
    <div style="font-size:14px;font-weight:600;color:#666666;margin-bottom:8px">${echapper(surtitre)}</div>
    <div style="font-size:23px;font-weight:700;line-height:1.3;margin-bottom:14px">${echapper(titre)}</div>
    <p style="font-size:17px;line-height:1.6;color:#333333;margin:0 0 24px">${echapper(debut)}</p>
    <a href="${LIEN_OUVRIR}" style="display:inline-block;background:#b3402f;color:#ffffff;font-size:16px;font-weight:700;text-decoration:none;border-radius:12px;padding:14px 24px">${bouton}</a>
  </td></tr>
</table>
<p style="max-width:520px;margin:18px auto 0;font-size:12px;line-height:1.6;color:#777777;text-align:center">${pied}<br><a href="${echapper(lienDesinscription)}" style="color:#b3402f">Ne plus recevoir l'anecdote par e-mail</a></p>
</div>`;

  return { sujet, texte, html };
}
