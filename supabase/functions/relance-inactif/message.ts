// Textes de la relance « Ton anecdote t'attend ».
//
// Un palier par relance : 3 jours sans lecture, puis 7, puis 14. Le ton
// reste léger, sans reproche, et rien n'est dévoilé de l'anecdote : la
// curiosité fait le travail. L'email porte les fiches des stores et la
// désinscription en un clic, rien d'autre.

const LIEN_APP_STORE = 'https://apps.apple.com/fr/app/anecto-anecdotes-locales/id6804257118';
const LIEN_GOOGLE_PLAY = 'https://play.google.com/store/apps/details?id=fr.anecto.app';

export type Palier = 1 | 2 | 3;

interface Texte {
  titre: string;
  corps: string;
}

const TEXTES: Record<Palier, (ville: string) => Texte> = {
  1: (ville) => ({
    titre: `Ton anecdote sur ${ville} t'attend 📖`,
    corps: 'Une histoire vraie, deux minutes de lecture.',
  }),
  2: (ville) => ({
    titre: `${ville} a encore des secrets pour toi`,
    corps: "Ton anecdote t'attend dans l'app. Elle vaut le détour.",
  }),
  3: (ville) => ({
    titre: `On t'a gardé une histoire sur ${ville}`,
    corps: "Elle t'attend toujours, quand tu veux.",
  }),
};

export function palierValide(n: number): Palier {
  return n >= 3 ? 3 : n === 2 ? 2 : 1;
}

/** Notification push : titre et texte courts. */
export function pushRelance(ville: string, palier: number): { title: string; body: string } {
  const t = TEXTES[palierValide(palier)](ville);
  return { title: t.titre, body: t.corps };
}

function echapper(texte: string): string {
  return texte
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

export function mailRelance(
  ville: string,
  palier: number,
  lienDesinscription: string,
): { sujet: string; texte: string; html: string } {
  const t = TEXTES[palierValide(palier)](ville);
  const sujet = t.titre;
  const pied =
    "Tu reçois cet e-mail parce que les relances Anecto sont activées sur ton compte. Les notifications du téléphone se règlent dans l'app.";

  const texte = [
    t.titre,
    '',
    t.corps,
    '',
    "Ouvre l'app pour la découvrir :",
    `App Store : ${LIEN_APP_STORE}`,
    `Google Play : ${LIEN_GOOGLE_PLAY}`,
    '',
    '---',
    pied,
    `Ne plus recevoir ces e-mails : ${lienDesinscription}`,
  ].join('\n');

  const bouton =
    'display:inline-block;background:#b3402f;color:#fff;text-decoration:none;font-weight:600;font-size:16px;padding:12px 22px;border-radius:8px';
  const html = `<div style="font-family:-apple-system,BlinkMacSystemFont,'Segoe UI',sans-serif;max-width:520px;margin:0 auto;padding:32px 24px;color:#1a1a1a">
  <div style="font-size:24px;font-weight:700;color:#b3402f;margin-bottom:16px">${echapper(t.titre)}</div>
  <p style="font-size:16px;line-height:1.6;margin:0 0 28px">${echapper(t.corps)}</p>
  <p style="margin:0 0 32px"><a href="${LIEN_APP_STORE}" style="${bouton}">App Store</a> <a href="${LIEN_GOOGLE_PLAY}" style="${bouton}">Google Play</a></p>
  <p style="font-size:12px;line-height:1.6;color:#999;border-top:1px solid #eee;padding-top:16px;margin:0">${pied}<br><a href="${echapper(
    lienDesinscription
  )}" style="color:#b3402f">Ne plus recevoir ces e-mails</a></p>
</div>`;

  return { sujet, texte, html };
}
