// Jeton de désinscription de l'édition par email.
//
// HMAC-SHA256 de `edition:<user_id>` avec ANECTO_DESINSCRIPTION_SECRET. Le
// préfixe distingue ce lien de celui des relances : se désinscrire de l'un ne
// touche pas l'autre, et un jeton ne sert pas pour les deux.
//
// Même algorithme que `desinscription/jeton.ts` (`jetonEdition`) : le test
// compare leurs sorties. Pas d'import croisé, chaque fonction est déployée
// seule.

export async function jetonEdition(userId: string, secret: string): Promise<string> {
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
    new TextEncoder().encode(`edition:${userId}`),
  );
  return [...new Uint8Array(signature)].map((b) => b.toString(16).padStart(2, '0')).join('');
}

export async function lienDesinscriptionEdition(
  baseFonctions: string,
  userId: string,
  secret: string,
): Promise<string> {
  const url = new URL(`${baseFonctions.replace(/\/$/, '')}/desinscription`);
  url.searchParams.set('l', 'edition');
  url.searchParams.set('u', userId);
  url.searchParams.set('t', await jetonEdition(userId, secret));
  return url.toString();
}

/** En-têtes RFC 8058. Une seule ligne : denomailer refuse les retours chariot. */
export function entetesDesinscription(lien: string): Record<string, string> {
  if (/[\r\n]/.test(lien)) throw new Error('Lien de désinscription invalide.');
  return {
    'List-Unsubscribe': `<${lien}>`,
    'List-Unsubscribe-Post': 'List-Unsubscribe=One-Click',
  };
}
