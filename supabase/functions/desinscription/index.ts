// Lien « Ne plus recevoir ces e-mails » : relances de retard, et anecdote du
// jour par email avec `l=edition`.
//
// GET ou POST ?u=<user_id>&t=<jeton>[&l=edition]. Le POST est le one-click RFC 8058
// (List-Unsubscribe-Post) : le jeton reste dans l'URL. Le jeton est un HMAC
// du compte (voir jeton.ts). Sans le secret, impossible de désinscrire un
// autre compte. Répond par une page HTML courte, en français.

import { createClient } from 'npm:@supabase/supabase-js@^2';
import { jetonEdition, jetonRelance } from './jeton.ts';

const SECRET = Deno.env.get('ANECTO_DESINSCRIPTION_SECRET');
const SUPABASE_URL = Deno.env.get('SUPABASE_URL')!;
const SERVICE_ROLE_KEY = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!;

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

function memesOctets(a: string, b: string): boolean {
  const enc = new TextEncoder();
  const x = enc.encode(a);
  const y = enc.encode(b);
  if (x.length !== y.length) return false;
  let diff = 0;
  for (let i = 0; i < x.length; i++) diff |= x[i] ^ y[i];
  return diff === 0;
}

function page(titre: string, texte: string, status = 200): Response {
  const html = `<!doctype html><html lang="fr"><head><meta charset="utf-8">
<meta name="viewport" content="width=device-width,initial-scale=1"><title>Anecto</title></head>
<body style="margin:0;background:#f3efeb;font-family:-apple-system,BlinkMacSystemFont,'Segoe UI',sans-serif;color:#1a1a1a">
<div style="max-width:440px;margin:48px auto;background:#fff;border-radius:12px;padding:28px 24px">
<div style="font-family:Georgia,serif;font-size:24px;color:#a8402f;margin-bottom:14px">Anecto</div>
<h1 style="font-size:20px;margin:0 0 10px">${titre}</h1>
<p style="font-size:15px;line-height:1.55;color:#444;margin:0">${texte}</p>
</div></body></html>`;
  return new Response(html, {
    status,
    headers: { 'Content-Type': 'text/html; charset=utf-8', 'Cache-Control': 'no-store' },
  });
}

Deno.serve(async (req) => {
  if (req.method !== 'GET' && req.method !== 'POST') {
    return page('Méthode refusée', 'Ouvre le lien depuis le message, ou utilise le bouton de désinscription de ta messagerie.', 405);
  }

  if (!SECRET) {
    return page('Indisponible', 'La désinscription est momentanément indisponible. Réessaie dans quelques minutes.', 500);
  }

  const url = new URL(req.url);
  const userId = url.searchParams.get('u') ?? '';
  const t = url.searchParams.get('t') ?? '';
  const edition = url.searchParams.get('l') === 'edition';
  const calculer = edition ? jetonEdition : jetonRelance;
  const attendu = UUID.test(userId) ? await calculer(userId, SECRET) : '';

  if (!UUID.test(userId) || t.length !== attendu.length || !memesOctets(t, attendu)) {
    return page('Lien invalide', "Ce lien de désinscription n'est pas valide.", 400);
  }

  const supabase = createClient(SUPABASE_URL, SERVICE_ROLE_KEY);
  const { error } = await supabase.from('profiles').update(edition ? { email_quotidien: false } : { relances_email: false }).eq('id', userId);
  if (error) {
    console.error('Désinscription', edition ? 'édition' : 'relance', error);
    return page('Oups', 'La désinscription a échoué. Réessaie dans quelques minutes.', 500);
  }

  if (edition) {
    return page(
      "C'est noté",
      "Tu ne recevras plus l'anecdote du jour par e-mail. Elle t'attend toujours dans l'application, et tu peux réactiver l'e-mail dans les Réglages.",
    );
  }

  return page(
    "C'est noté",
    "Tu ne recevras plus les e-mails de relance d'Anecto. Les notifications sur ton téléphone ne changent pas : tu les règles dans l'application.",
  );
});
