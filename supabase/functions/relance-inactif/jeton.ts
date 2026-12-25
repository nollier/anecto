// Jeton de désinscription des e-mails de relance.
//
// HMAC-SHA256 de `relance:<user_id>` avec le secret d'environnement
// ANNECTO_DESINSCRIPTION_SECRET. Le secret n'est jamais écrit dans ce
// fichier : l'appelant le passe. Le préfixe `relance:` empêche de réutiliser
// un jeton d'annonce de vote, même si les deux secrets étaient identiques.
//
// Le même algorithme est recopié dans `desinscription/jeton.ts` et
// `relance-retard/jeton.ts`. Pas d'import
// croisé : chaque fonction Edge est déployée seule.

export async function jetonRelance(userId: string, secret: string): Promise<string> {
  if (!secret) throw new Error('Secret de désinscription manquant.');
  const cle = await crypto.subtle.importKey(
    'raw',
    new TextEncoder().encode(secret),
    { name: 'HMAC', hash: 'SHA-256' },
    false,
    ['sign'],
  );
  const signature = await crypto.subtle.sign(
    'HMAC',
    cle,
    new TextEncoder().encode(`relance:${userId}`),
  );
  return [...new Uint8Array(signature)].map((b) => b.toString(16).padStart(2, '0')).join('');
}

export async function lienDesinscriptionRelance(
  baseFonctions: string,
  userId: string,
  secret: string,
): Promise<string> {
  const jeton = await jetonRelance(userId, secret);
  const base = baseFonctions.replace(/\/$/, '');
  const url = new URL(`${base}/desinscription`);
  url.searchParams.set('u', userId);
  url.searchParams.set('t', jeton);
  return url.toString();
}

/** En-têtes RFC 8058. Une seule ligne : denomailer refuse les retours chariot. */
export function entetesDesinscription(lien: string): Record<string, string> {
  if (/[\r\n]/.test(lien)) {
    throw new Error('Lien de désinscription invalide.');
  }
  return {
    'List-Unsubscribe': `<${lien}>`,
    'List-Unsubscribe-Post': 'List-Unsubscribe=One-Click',
  };
}
