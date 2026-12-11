// Export en lecture seule pour l'agent Muse (Meta) : anecdotes validées sans
// image, avec leur consigne d'image. Rien n'est écrit.
//
// GET /functions/v1/export-images-muse?token=...&page=1
// Le jeton est le secret MUSE_EXPORT_TOKEN. Le changer coupe l'accès.
// Les résultats de Muse repassent par un humain avant tout import.

import { createClient } from 'npm:@supabase/supabase-js@^2';

const SUPABASE_URL = Deno.env.get('SUPABASE_URL')!;
const SERVICE_ROLE_KEY = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!;
const TOKEN = Deno.env.get('MUSE_EXPORT_TOKEN');
const PAR_PAGE = 20;

function json(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body, null, 2), {
    status,
    headers: { 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-store' },
  });
}

function egal(a: string, b: string): boolean {
  if (a.length !== b.length) return false;
  let diff = 0;
  for (let i = 0; i < a.length; i++) diff |= a.charCodeAt(i) ^ b.charCodeAt(i);
  return diff === 0;
}

Deno.serve(async (req) => {
  if (req.method !== 'GET') return json({ error: 'Méthode non supportée.' }, 405);
  const url = new URL(req.url);
  const fourni = url.searchParams.get('token') ?? req.headers.get('x-muse-token') ?? '';
  if (!TOKEN || TOKEN.length < 24 || !egal(fourni, TOKEN)) {
    return json({ error: 'Non autorisé.' }, 401);
  }

  const page = Math.max(1, Math.min(1000, Number.parseInt(url.searchParams.get('page') ?? '1', 10) || 1));
  const supabase = createClient(SUPABASE_URL, SERVICE_ROLE_KEY);
  const { data, error } = await supabase.rpc('export_images_muse', {
    p_limite: PAR_PAGE,
    p_offset: (page - 1) * PAR_PAGE,
  });
  if (error) return json({ error: 'Lecture impossible.' }, 500);

  const total = Number((data as { total?: number })?.total ?? 0);
  const pages = Math.max(1, Math.ceil(total / PAR_PAGE));
  return json({
    page,
    pages,
    total,
    page_suivante: page < pages ? page + 1 : null,
    anecdotes: (data as { anecdotes?: unknown[] })?.anecdotes ?? [],
  });
});
