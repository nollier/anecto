// Lire un email de retour (« Undelivered Mail Returned to Sender ») : quelle
// adresse a refusé, et pourquoi.
//
// Seule la partie `message/delivery-status` compte (RFC 3464) : elle a le même
// format chez tous les serveurs, contrairement au texte qui l'accompagne.

export type MotifRefus = 'inexistante' | 'reputation' | 'autre';

export interface Refus {
  adresse: string;
  /** Code RFC 3463, comme 5.7.1. */
  code: string;
  motif: MotifRefus;
  diagnostic: string;
}

const CODES_INEXISTANTE = new Set(['5.1.1', '5.1.2', '5.1.3', '5.1.6', '5.1.10', '5.2.1', '5.4.4']);
const TEXTE_REPUTATION = /\b(spam|policy|blocked|block ?list|blacklist(ed)?|reputation)\b/i;
const TEXTE_INEXISTANTE =
  /user unknown|unknown user|no such (user|recipient|mailbox)|mailbox (not found|unavailable|is disabled)|does not exist|(account|recipient|address)( has been| is)? (disabled|not found)/i;

/** En cas de doute, jamais « inexistante » : c'est le seul motif qui coupe tout de suite. */
export function motifRefus(code: string, diagnostic: string): MotifRefus {
  if (code.startsWith('5.7.') || TEXTE_REPUTATION.test(diagnostic)) return 'reputation';
  if (CODES_INEXISTANTE.has(code)) return 'inexistante';
  if (code.startsWith('5.') && !code.startsWith('5.2.') && TEXTE_INEXISTANTE.test(diagnostic)) return 'inexistante';
  return 'autre';
}

function champ(bloc: string, nom: string): string {
  return bloc.match(new RegExp(`^${nom}:[ \\t]*(.*)$`, 'im'))?.[1].trim() ?? '';
}

/**
 * Les adresses en échec définitif ; vide pour tout autre email, et pour un
 * simple avis de retard. L'email renvoyé doit venir de nous : un faux retour,
 * envoyé au hasard, ne coupe pas les emails d'un lecteur.
 */
export function lireRefus(brut: Uint8Array, notreAdresse: string): Refus[] {
  // Les en-têtes repliés sur plusieurs lignes sont remis sur une seule.
  const texte = new TextDecoder().decode(brut).replace(/\r\n/g, '\n').replace(/\n[ \t]+(?=\S)/g, ' ');
  const debut = texte.search(/^Content-Type:[ \t]*message\/(global-)?delivery-status/im);
  if (debut < 0) return [];
  const corps = texte.indexOf('\n\n', debut);
  if (corps < 0) return [];
  const suite = texte.slice(corps + 2);
  const fin = suite.search(/^--\S/m);
  if (fin < 0) return [];

  const expediteurs = suite.slice(fin).match(/^From:.*$/gim) ?? [];
  if (!expediteurs.some((l) => l.toLowerCase().includes(notreAdresse.toLowerCase()))) return [];

  const refus: Refus[] = [];
  for (const bloc of suite.slice(0, fin).split(/\n\s*\n/)) {
    if (champ(bloc, 'Action').toLowerCase() !== 'failed') continue;
    // Original-Recipient d'abord : après une redirection, l'adresse finale
    // n'est pas celle à qui nous avons écrit.
    const adresse = (champ(bloc, 'Original-Recipient') || champ(bloc, 'Final-Recipient'))
      .replace(/^[^;]*;/, '')
      .trim()
      .replace(/^<|>$/g, '')
      .toLowerCase();
    if (!/^[^\s@]+@[^\s@]+$/.test(adresse)) continue;
    const code = champ(bloc, 'Status').match(/^\d\.\d{1,3}\.\d{1,3}/)?.[0] ?? '';
    const diagnostic = champ(bloc, 'Diagnostic-Code');
    refus.push({ adresse, code, motif: motifRefus(code, diagnostic), diagnostic });
  }
  return refus;
}
