// Ce qu'on garde d'un email reçu : est-ce une personne qui écrit, et que dit-elle.

const MESSAGE_MAX = 8000;

export interface EmailLu {
  de: string;
  /** Noms d'en-têtes en minuscules. */
  entetes: Record<string, string>;
}

/** Pourquoi l'email est automatique, ou null si une personne l'a écrit. */
export function motifAutomatique(email: EmailLu, notreAdresse: string): string | null {
  const de = email.de.trim().toLowerCase();
  if (!de) return 'expéditeur absent';
  if (de === notreAdresse.toLowerCase()) return 'envoyé par Anecto';
  if (/^(mailer-daemon|postmaster|no-?reply|do-?not-?reply|ne-?pas-?repondre|notifications?)([+\-_.].*)?@/.test(de)) {
    return 'adresse automatique';
  }
  const auto = email.entetes['auto-submitted'];
  if (auto && !/^no\b/i.test(auto.trim())) return 'réponse automatique';
  if (email.entetes['x-autoreply'] || email.entetes['x-autorespond']) return 'réponse automatique';
  if (/^(bulk|list|junk)$/i.test((email.entetes['precedence'] ?? '').trim())) return 'envoi en masse';
  if (email.entetes['list-unsubscribe'] || email.entetes['list-id']) return 'envoi en masse';
  return null;
}

function texteDepuisHtml(html: string): string {
  return html
    .replace(/<(style|script|head)\b[\s\S]*?<\/\1>/gi, '')
    .replace(/<br\s*\/?>|<\/(p|div|tr|li|h[1-6])>/gi, '\n')
    .replace(/<[^>]+>/g, '')
    .replace(/&nbsp;/g, ' ')
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/&quot;/g, '"')
    .replace(/&#39;/g, "'")
    .replace(/&amp;/g, '&');
}

export function corpsLisible(texte: string | undefined, html: string | undefined): string {
  const brut = texte?.trim() ? texte : texteDepuisHtml(html ?? '');
  const propre = brut.replace(/\r\n/g, '\n').replace(/\n{3,}/g, '\n\n').trim();
  return propre.length > MESSAGE_MAX ? `${propre.slice(0, MESSAGE_MAX)}\n[message coupé]` : propre;
}
