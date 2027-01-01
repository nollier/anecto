// Encodage du corps des e-mails de relance.
//
// denomailer plie le HTML/texte en lignes, et une ligne repliée peut
// commencer par « . » (comme dans « .supabase.co »). En SMTP, ce point
// initial est retiré (dot-stuffing) : le lien de désinscription arrive
// cassé (« supabaseco »). Un corps en base64, comme dans resultat-vote,
// n'a jamais de point : le lien reste intact.

/** Corps MIME en base64, plié à 76 caractères (RFC 2045). */
export function encoderCorpsBase64(texte: string): string {
  const octets = new TextEncoder().encode(texte);
  let binaire = '';
  for (const o of octets) binaire += String.fromCharCode(o);
  return (btoa(binaire).match(/.{1,76}/g) ?? []).join('\r\n');
}

export function partiesMime(texte: string, html: string) {
  return [
    { mimeType: 'text/plain; charset="utf-8"', content: encoderCorpsBase64(texte), transferEncoding: 'base64' },
    { mimeType: 'text/html; charset="utf-8"', content: encoderCorpsBase64(html), transferEncoding: 'base64' },
  ];
}
