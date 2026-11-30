// Texte de la relance pour retard de lecture.
//
// Les fiches App Store et Google Play restent. Le seul autre lien est la
// désinscription en un clic.

const LIEN_APP_STORE = 'https://apps.apple.com/fr/app/anecto-anecdotes-locales/id6804257118';
const LIEN_GOOGLE_PLAY = 'https://play.google.com/store/apps/details?id=fr.anecto.app';

export interface RelanceMessage {
  ville: string;
  en_attente: number;
}

function echapper(texte: string): string {
  return texte
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

export function messageRelance(
  r: RelanceMessage,
  lienDesinscription: string,
): { sujet: string; texte: string; html: string } {
  const n = r.en_attente;
  const sujet = `${n} anecdotes sur ${r.ville} t'attendent`;
  const pied =
    "Tu reçois cet e-mail parce que les relances Anecto sont activées sur ton compte. Les notifications du téléphone se règlent dans l'app.";

  const texte = [
    `Tu as ${n} anecdotes en attente`,
    '',
    `Depuis ta dernière visite, Anecto t'a gardé ${n} histoires sur ${r.ville}.`,
    '',
    "Elles restent dans ton historique : ouvre l'app pour les lire, dans l'ordre que tu veux.",
    '',
    `App Store : ${LIEN_APP_STORE}`,
    `Google Play : ${LIEN_GOOGLE_PLAY}`,
    '',
    '---',
    pied,
    `Ne plus recevoir ces e-mails : ${lienDesinscription}`,
  ].join('\n');

  const html = `<div style="font-family:-apple-system,BlinkMacSystemFont,'Segoe UI',sans-serif;max-width:520px;margin:0 auto;padding:32px 24px;color:#1a1a1a">
  <div style="font-size:24px;font-weight:700;color:#b3402f;margin-bottom:16px">Tu as ${n} anecdotes en attente</div>
  <p style="font-size:16px;line-height:1.6;margin:0 0 16px">Depuis ta dernière visite, Anecto t'a gardé ${n} histoires sur ${echapper(
    r.ville
  )}.</p>
  <p style="font-size:16px;line-height:1.6;margin:0 0 28px">Elles restent dans ton historique : ouvre l'app pour les lire, dans l'ordre que tu veux.</p>
  <p style="margin:0 0 32px"><a href="${LIEN_APP_STORE}" style="display:inline-block;background:#b3402f;color:#fff;text-decoration:none;font-weight:600;font-size:16px;padding:12px 22px;border-radius:8px">App Store</a> <a href="${LIEN_GOOGLE_PLAY}" style="display:inline-block;background:#b3402f;color:#fff;text-decoration:none;font-weight:600;font-size:16px;padding:12px 22px;border-radius:8px">Google Play</a></p>
  <p style="font-size:12px;line-height:1.6;color:#999;border-top:1px solid #eee;padding-top:16px;margin:0">${pied}<br><a href="${echapper(
    lienDesinscription
  )}" style="color:#b3402f">Ne plus recevoir ces e-mails</a></p>
</div>`;

  return { sujet, texte, html };
}
