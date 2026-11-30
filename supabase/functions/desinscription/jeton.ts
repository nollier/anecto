// Copie de relance-retard/jeton.ts. Les deux doivent rester identiques :
// le test `jeton.test.ts` compare leurs sorties. Pas d'import croisé, chaque
// fonction Edge est déployée seule.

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
