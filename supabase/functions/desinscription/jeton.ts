// Copie de relance-retard/jeton.ts. Les deux doivent rester identiques :
// le test `jeton.test.ts` compare leurs sorties. Pas d'import croisé, chaque
// fonction Edge est déployée seule.

export function jetonRelance(userId: string, secret: string): Promise<string> {
  return jeton('relance', userId, secret);
}

/** Copie de edition-email/jeton.ts : l'anecdote du jour par email. */
export function jetonEdition(userId: string, secret: string): Promise<string> {
  return jeton('edition', userId, secret);
}

async function jeton(usage: 'relance' | 'edition', userId: string, secret: string): Promise<string> {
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
    new TextEncoder().encode(`${usage}:${userId}`),
  );
  return [...new Uint8Array(signature)].map((b) => b.toString(16).padStart(2, '0')).join('');
}
