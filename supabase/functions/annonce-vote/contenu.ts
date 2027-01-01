// Contenu de l'annonce d'un vote (push et email) et lien de désinscription.
//
// Sans dépendance Deno : testé sous Node (`npm test`).

export interface OptionAnnonce {
  libelle: string;
  description: string | null;
}

export interface CampagneAnnonce {
  numero: number;
  fin: string; // ISO
  options: OptionAnnonce[];
  /** Gagnante du vote précédent, livrée : annoncée avant le nouveau vote. */
  nouveaute?: { libelle: string; numeroVote: number } | null;
}

export const LIEN_APP_STORE = 'https://apps.apple.com/fr/app/anecto/id6804257118';
export const LIEN_GOOGLE_PLAY = 'https://play.google.com/store/apps/details?id=fr.anecto.app';
/** Page web qui ouvre l'app sur l'onglet Communauté (Gmail retire les liens anecto://). */
export const LIEN_OUVRIR_COMMUNAUTE = 'https://nollier.github.io/anecto/ouvrir/?ecran=communaute';

/** Le bouton principal des emails de vote : ouvre l'app sur le vote. */
function boutonVoter(libelle: string): string {
  return `<a href="${LIEN_OUVRIR_COMMUNAUTE}" style="display:inline-block;background:${COULEURS.terracotta};color:#ffffff;font-size:15px;font-weight:700;text-decoration:none;border-radius:22px;padding:12px 22px">${libelle}</a>`;
}

const MOIS = [
  'janvier', 'février', 'mars', 'avril', 'mai', 'juin',
  'juillet', 'août', 'septembre', 'octobre', 'novembre', 'décembre',
];

/**
 * Dernier jour de vote, en heure de Paris. `fin` est exclusive (minuit le
 * lendemain) : on recule d'une seconde avant de lire la date.
 */
export function dernierJour(finIso: string): string {
  const jour = new Date(new Date(finIso).getTime() - 1000);
  const parties = new Intl.DateTimeFormat('fr-FR', {
    timeZone: 'Europe/Paris',
    day: 'numeric',
    month: 'numeric',
  }).formatToParts(jour);
  const j = Number(parties.find((p) => p.type === 'day')?.value);
  const m = Number(parties.find((p) => p.type === 'month')?.value);
  return `${j === 1 ? '1er' : j} ${MOIS[m - 1]}`;
}

/** Vrai si le vote se termine le jour même, en heure de Paris. */
function finitAujourdhui(finIso: string, maintenant: Date): boolean {
  const jour = (d: Date) => d.toLocaleDateString('fr-FR', { timeZone: 'Europe/Paris' });
  return jour(new Date(new Date(finIso).getTime() - 1000)) === jour(maintenant);
}

/** « lundi 4 janvier ». */
function dernierJourSemaine(finIso: string): string {
  const jour = new Date(new Date(finIso).getTime() - 1000);
  const semaine = new Intl.DateTimeFormat('fr-FR', { timeZone: 'Europe/Paris', weekday: 'long' }).format(jour);
  return `${semaine} ${dernierJour(finIso)}`;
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

/** « A, B ou C ». */
function enumererOu(mots: string[]): string {
  if (mots.length <= 1) return mots.join('');
  return `${mots.slice(0, -1).join(', ')} ou ${mots[mots.length - 1]}`;
}

export function messagePush(c: CampagneAnnonce): { title: string; body: string } {
  const choix = enumererOu(c.options.map((o) => o.libelle.toLowerCase()));
  if (c.nouveaute) {
    return {
      title: `Nouveau dans Anecto : ${c.nouveaute.libelle.toLowerCase()}`,
      body: `Mets à jour l'app pour en profiter. Et choisis la suite : ${choix} ? Vote ouvert jusqu'au ${dernierJour(c.fin)}.`,
    };
  }
  return {
    title: 'À toi de choisir la prochaine nouveauté',
    body: `${choix.charAt(0).toUpperCase()}${choix.slice(1)} ? Le vote est ouvert jusqu'au ${dernierJour(c.fin)}.`,
  };
}

export function messageEmail(
  c: CampagneAnnonce,
  lienDesinscription: string
): { sujet: string; texte: string; html: string } {
  const jusquau = dernierJour(c.fin);
  const premier = c.numero === 1;
  const n = c.nouveaute;
  const sujet = n
    ? `Anecto : ${n.libelle.toLowerCase()}, c'est disponible ! Et un nouveau vote`
    : "Anecto : à toi de choisir la prochaine nouveauté";
  const titreNouveaute = n ? "C'est disponible !" : '';
  const texteNouveaute = n
    ? `« ${n.libelle} » est arrivé dans Anecto. Vous l'aviez choisi au vote n°${n.numeroVote} : merci !`
    : '';
  const miseAJour = "Pour en profiter, mets à jour Anecto depuis l'App Store ou Google Play.";
  const titre = premier ? 'Le premier vote est ouvert' : 'Un nouveau vote est ouvert';
  const intro =
    "Anecto grandit grâce à vous. Tous les 14 jours, vous choisissez la prochaine fonctionnalité. Celle qui arrive en tête est développée en priorité.";

  const texte = [
    ...(n
      ? [titreNouveaute, '', texteNouveaute, miseAJour, `App Store : ${LIEN_APP_STORE}`, `Google Play : ${LIEN_GOOGLE_PLAY}`, '', '']
      : []),
    titre,
    '',
    intro,
    '',
    ...c.options.map((o) => `- ${o.libelle}${o.description ? ` : ${o.description}` : ''}`),
    '',
    "Pour voter, ouvre Anecto et va dans l'onglet Communauté.",
    `Voter dans l'app : ${LIEN_OUVRIR_COMMUNAUTE}`,
    "Une autre idée ? Propose-la dans l'app, elle pourra figurer au prochain vote.",
    '',
    `Vote ouvert jusqu'au ${jusquau}.`,
    '',
    '--',
    "Tu reçois cet email car tu as un compte Anecto.",
    `Ne plus recevoir les annonces de vote : ${lienDesinscription}`,
  ].join('\n');

  const k = COULEURS;
  const options = c.options
    .map(
      (o) => `<tr><td style="background:${k.roseClair};border-left:4px solid ${k.terracotta};border-radius:8px;padding:12px 14px">
      <div style="font-size:15px;font-weight:700;color:${k.terracotta}">${echapper(o.libelle)}</div>${
        o.description
          ? `<div style="font-size:13px;color:#555;margin-top:2px">${echapper(o.description)}</div>`
          : ''
      }</td></tr><tr><td style="height:8px;line-height:8px;font-size:0">&nbsp;</td></tr>`
    )
    .join('\n');

  const bouton = (lien: string, libelle: string) =>
    `<a href="${lien}" style="display:inline-block;background:#ffffff;color:${k.terracotta};border:2px solid ${k.terracotta};font-size:14px;font-weight:700;text-decoration:none;border-radius:20px;padding:8px 16px;margin:0 6px 6px 0">${libelle}</a>`;
  const blocNouveaute = n
    ? `<div style="background:${k.terracotta};border-radius:12px;padding:18px 18px 14px;margin:0 0 26px;color:#ffffff">
    <div style="font-size:12px;letter-spacing:1px;text-transform:uppercase;color:${k.roseClair}">Nouveauté</div>
    <div style="font-size:20px;font-weight:700;margin:4px 0 8px">${titreNouveaute}</div>
    <p style="font-size:15px;line-height:1.55;margin:0 0 8px">${echapper(texteNouveaute)}</p>
    <p style="font-size:15px;line-height:1.55;margin:0 0 12px">${miseAJour}</p>
    ${bouton(LIEN_APP_STORE, 'App Store')}${bouton(LIEN_GOOGLE_PLAY, 'Google Play')}
  </div>
  <div style="font-size:20px;font-weight:700;line-height:1.3;margin:0 0 6px">${titre}</div>
  <div style="width:44px;height:4px;background:${k.terracotta};border-radius:2px;margin-bottom:16px"></div>`
    : '';
  const corps = `${blocNouveaute}<p style="font-size:15px;line-height:1.55;color:#333;margin:0 0 18px">${intro}</p>
  <table role="presentation" width="100%" cellspacing="0" cellpadding="0" style="border-collapse:separate">${options}</table>
  <p style="font-size:15px;line-height:1.55;color:#333;margin:10px 0 6px">Pour voter, ouvre Anecto et va dans l'onglet <strong style="color:${k.terracotta}">Communauté</strong>.</p>
  <p style="font-size:14px;line-height:1.55;color:#444;margin:0 0 18px">Une autre idée ? Propose-la dans l'app, elle pourra figurer au prochain vote.</p>
  <div style="margin:4px 0 10px">${boutonVoter("Voter dans l'app")}</div>
  <p style="font-size:13px;color:#555;margin:0">Vote ouvert jusqu'au ${jusquau}.</p>`;
  // Avec une nouveauté, le grand titre l'annonce ; celui du vote passe dans le corps.
  const html = gabarit(
    `Communauté · Vote n°${c.numero}`,
    n ? `${echapper(n.libelle)} : c'est là !` : titre,
    corps,
    lienDesinscription
  );

  return { sujet, texte, html };
}

/**
 * Rappel pour ceux qui n'ont pas encore voté, le jour de la clôture ou
 * quelques jours avant. Sans pourcentages : le résultat en cours ne doit pas orienter le vote.
 */
export function messageRappelEmail(
  c: CampagneAnnonce,
  lienDesinscription: string,
  maintenant: Date = new Date()
): { sujet: string; texte: string; html: string } {
  const ceSoir = finitAujourdhui(c.fin, maintenant);
  const jour = dernierJourSemaine(c.fin);
  // « 23 h 59 » et pas « minuit » : « lundi à minuit » se lit aussi comme la
  // nuit de dimanche à lundi.
  const quand = ceSoir ? 'ce soir à minuit' : `${jour} à 23 h 59`;
  const sujet = ceSoir
    ? 'Anecto : dernier jour pour voter'
    : `Anecto : tu as jusqu'au ${dernierJour(c.fin)} pour voter`;
  const titre = `Le vote se termine ${quand}`;
  const intro = `Tu n'as pas encore voté pour la prochaine nouveauté d'Anecto. Il te reste ${
    ceSoir ? "jusqu'à ce soir minuit" : `jusqu'au ${jour}, 23 h 59,`
  } pour choisir.`;
  const action = "Pour voter, ouvre Anecto et va dans l'onglet Communauté. Ça prend dix secondes.";

  const texte = [
    titre,
    '',
    intro,
    '',
    ...c.options.map((o) => `- ${o.libelle}${o.description ? ` : ${o.description}` : ''}`),
    '',
    action,
    `Voter dans l'app : ${LIEN_OUVRIR_COMMUNAUTE}`,
    '',
    '--',
    'Tu reçois cet email car tu as un compte Anecto.',
    `Ne plus recevoir les annonces de vote : ${lienDesinscription}`,
  ].join('\n');

  const k = COULEURS;
  const options = c.options
    .map(
      (o) => `<tr><td style="background:${k.roseClair};border-left:4px solid ${k.terracotta};border-radius:8px;padding:12px 14px">
      <div style="font-size:15px;font-weight:700;color:${k.terracotta}">${echapper(o.libelle)}</div>${
        o.description
          ? `<div style="font-size:13px;color:#555;margin-top:2px">${echapper(o.description)}</div>`
          : ''
      }</td></tr><tr><td style="height:8px;line-height:8px;font-size:0">&nbsp;</td></tr>`
    )
    .join('\n');

  const corps = `<p style="font-size:15px;line-height:1.55;color:#333;margin:0 0 18px">${echapper(intro)}</p>
  <table role="presentation" width="100%" cellspacing="0" cellpadding="0" style="border-collapse:separate">${options}</table>
  <p style="font-size:15px;line-height:1.55;color:#333;margin:10px 0 18px">Pour voter, ouvre Anecto et va dans l'onglet <strong style="color:${k.terracotta}">Communauté</strong>. Ça prend dix secondes.</p>
  <div style="margin:4px 0 10px">${boutonVoter("Voter dans l'app")}</div>
  <p style="font-size:13px;color:#555;margin:0">Clôture ${quand}.</p>`;

  const html = gabarit(`Communauté · Vote n°${c.numero}`, titre, corps, lienDesinscription);
  return { sujet, texte, html };
}

// Lien de désinscription ---------------------------------------------------
//
// HMAC-SHA256 de l'identifiant du compte : le lien ne peut pas être fabriqué
// pour un autre compte sans le secret. Le même code vit dans
// `desinscription-annonces/index.ts` (pas d'import partagé entre fonctions).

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
