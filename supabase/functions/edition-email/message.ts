// L'email du jour : l'histoire complète, avec sa photo et sa source.
//
// Lue ici, elle ne compte ni dans la série ni dans le choix du lendemain :
// c'est ce que dit le bouton, pour donner une raison d'ouvrir l'app.

/** Page web qui ouvre l'app : les messageries retirent les liens anecto://. */
export const LIEN_OUVRIR = 'https://nollier.github.io/anecto/ouvrir/?ecran=aujourdhui';

export interface AnecdoteDuJour {
  city: string;
  title: string;
  hook: string | null;
  body: string;
  period: string | null;
  source?: string | null;
  source_url?: string | null;
  quiz_affirmation?: string | null;
  quiz_reponse?: boolean | null;
}

/** Photo publiée. Hôte, licence et auteur sont garantis par les contraintes SQL. */
export interface PhotoDuJour {
  url: string;
  largeur: number;
  hauteur: number;
  auteur: string;
  licence: string;
  url_source: string;
  texte_alternatif: string;
  legende: string | null;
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

/** Même crédit que dans l'app (`src/lib/imageAnecdote.ts`). */
function credit(p: PhotoDuJour): string {
  const mention = p.url_source.startsWith('https://www.pop.culture.gouv.fr/')
    ? 'base Mérimée (POP)'
    : `${p.licence}, Wikimedia Commons`;
  return `Photo : ${p.auteur.trim()}, ${mention}`;
}

/** Largeur de la carte, et hauteur au-delà de laquelle une photo verticale est réduite. */
const LARGEUR_MAX = 520;
const HAUTEUR_MAX = 440;

/**
 * La photo en tête, d'un bord à l'autre de la carte. Verticale, elle est
 * réduite et centrée : recadrer ne marche pas dans toutes les messageries.
 */
function blocPhoto(p: PhotoDuJour): string {
  const largeur = Math.round(Math.min(LARGEUR_MAX, (HAUTEUR_MAX * p.largeur) / p.hauteur));
  return `<img src="${echapper(p.url)}" width="${largeur}" alt="${echapper(p.texte_alternatif)}" style="display:block;width:100%;max-width:${largeur}px;height:auto;margin:0 auto">`;
}

/** Légende et crédit, en fin de texte, après la source. */
function blocCredit(p: PhotoDuJour): string {
  const legende = p.legende?.trim();
  return `<p style="font-size:13px;line-height:1.5;color:#777777;margin:0 0 24px">${legende ? `${echapper(legende)}<br>` : ''}<a href="${echapper(p.url_source)}" style="color:#777777">${echapper(credit(p))}</a></p>`;
}

export function messageEdition(
  a: AnecdoteDuJour,
  lienDesinscription: string,
  photo: PhotoDuJour | null = null,
): { sujet: string; texte: string; html: string } {
  const quiz = !!a.quiz_affirmation && typeof a.quiz_reponse === 'boolean';
  const lieu = `${a.city}${a.period ? ` · ${a.period}` : ''}`;
  const debut = extrait(a.body);
  const titre = enTete(a.title, a.hook, debut);
  const paragraphes = a.body.split(/\n+/).map((l) => l.trim()).filter(Boolean);
  const source = a.source?.trim();

  // Jour de quiz : la question et son bouton d'abord, l'histoire plus bas. Le
  // sujet et l'aperçu ne doivent pas donner la réponse, la photo en tête non
  // plus : elle attend l'histoire.
  const sujet = quiz ? `Vrai ou faux ? Une question sur ${a.city}` : `${a.city} : ${a.title}`;
  const apercu = quiz ? a.quiz_affirmation! : debut;
  const suite = 'Tu préfères lire directement ? La réponse est dans l\'histoire, juste en dessous.';
  const reponse = `Réponse : ${a.quiz_reponse ? 'vrai' : 'faux'}.`;
  const raison = "Ouvre-la dans l'app pour garder ta série et choisir l'histoire de demain.";
  const bouton = quiz ? "Répondre dans l'app" : "Ouvrir dans l'app";
  const pied =
    "Tu reçois ton histoire du jour car tu as un compte Anecto. Notification, email ou les deux, et à quelle heure : tu choisis dans les Réglages de l'app.";

  const texte = [
    ...(quiz
      ? [`Vrai ou faux ? · ${a.city}`, '', a.quiz_affirmation!, '', `${bouton} : ${LIEN_OUVRIR}`, '', suite, '']
      : []),
    quiz ? lieu : `Anecdote du jour · ${lieu}`,
    '',
    titre,
    '',
    ...paragraphes.flatMap((l) => [l, '']),
    ...(quiz ? [reponse, ''] : []),
    ...(source ? [`Source : ${source}${a.source_url ? ` (${a.source_url})` : ''}`, ''] : []),
    ...(photo ? [credit(photo), ''] : []),
    ...(quiz ? [] : [raison, `${bouton} : ${LIEN_OUVRIR}`, '']),
    '---',
    pied,
    `Ne plus recevoir l'anecdote par e-mail : ${lienDesinscription}`,
  ].join('\n');

  const surtitre = (t: string) =>
    `<div style="font-size:14px;font-weight:600;color:#666666;margin-bottom:8px">${echapper(t)}</div>`;
  const grand = (t: string) =>
    `<div style="font-size:23px;font-weight:700;line-height:1.3;margin-bottom:16px">${echapper(t)}</div>`;
  const lienBouton = `<a href="${LIEN_OUVRIR}" style="display:inline-block;background:#b3402f;color:#ffffff;font-size:16px;font-weight:700;text-decoration:none;border-radius:12px;padding:14px 24px">${bouton}</a>`;
  const note = (t: string, marge: string) =>
    `<p style="font-size:15px;line-height:1.5;color:#555555;margin:${marge}">${echapper(t)}</p>`;
  const lienSource = !source
    ? ''
    : `<p style="font-size:13px;line-height:1.5;color:#777777;margin:0 0 ${photo ? 6 : 24}px">Source : ${
        a.source_url?.startsWith('https://')
          ? `<a href="${echapper(a.source_url)}" style="color:#777777">${echapper(source)}</a>`
          : echapper(source)
      }</p>`;

  const html = `<div style="display:none;max-height:0;overflow:hidden">${echapper(apercu)}</div>
<div style="background:#faf6f2;padding:24px 12px;font-family:-apple-system,BlinkMacSystemFont,'Segoe UI',sans-serif;color:#1a1a1a">
<table role="presentation" width="100%" cellspacing="0" cellpadding="0" style="max-width:520px;margin:0 auto;background:#ffffff;border-radius:14px">
  <tr><td style="padding:22px 26px 18px">
    <div style="font-family:Georgia,'Times New Roman',serif;font-size:26px;line-height:1;color:#b3402f">Anecto</div>
  </td></tr>
  ${photo && !quiz ? `<tr><td style="padding:0;background:#ece5de">${blocPhoto(photo)}</td></tr>` : ''}
  <tr><td style="padding:${photo && !quiz ? 22 : 4}px 26px 30px">
    ${
      quiz
        ? `${surtitre(`Vrai ou faux ? · ${a.city}`)}${grand(a.quiz_affirmation!)}${lienBouton}${note(suite, '18px 0 22px')}<div style="border-top:1px solid #eeeeee;margin-bottom:22px"></div>${surtitre(lieu)}`
        : surtitre(`Anecdote du jour · ${lieu}`)
    }${grand(titre)}
    ${photo && quiz ? `<div style="margin-bottom:18px">${blocPhoto(photo)}</div>` : ''}
    ${paragraphes.map((l) => `<p style="font-size:17px;line-height:1.6;color:#333333;margin:0 0 16px">${echapper(l)}</p>`).join('\n    ')}
    ${quiz ? `<p style="font-size:17px;line-height:1.6;font-weight:700;margin:0 0 16px">${reponse}</p>` : ''}
    ${lienSource}
    ${photo ? blocCredit(photo) : ''}
    ${quiz ? '' : `${note(raison, '0 0 14px')}${lienBouton}`}
  </td></tr>
</table>
<p style="max-width:520px;margin:18px auto 0;font-size:12px;line-height:1.6;color:#777777;text-align:center">${pied}<br><a href="${echapper(lienDesinscription)}" style="color:#b3402f">Ne plus recevoir l'anecdote par e-mail</a></p>
</div>`;

  return { sujet, texte, html };
}
