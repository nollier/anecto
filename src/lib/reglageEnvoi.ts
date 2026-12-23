import { supabase } from './supabase';
import { normaliserHeure } from './creneauxNotif';
import { nouveautesOuvertes } from './ouverture';

/** L'heure et le canal choisis pour l'anecdote du jour. */
export interface ReglageEnvoi {
  /** HH:MM, ou null si le profil n'existe pas encore. */
  heure: string | null;
  /** Anecdote par email. Null : la base ne la propose pas (encore). */
  parEmail: boolean | null;
}

export async function chargerReglageEnvoi(userId: string): Promise<ReglageEnvoi> {
  // Deux lectures : tant que la colonne de l'email n'existe pas, l'heure doit
  // rester lisible et l'option seulement masquée.
  const [heure, email] = await Promise.all([
    supabase.from('profiles').select('notification_hour').eq('id', userId).maybeSingle(),
    supabase.from('profiles').select('email_quotidien').eq('id', userId).maybeSingle(),
  ]);
  return {
    heure: normaliserHeure(heure.data?.notification_hour),
    parEmail: email.error || !nouveautesOuvertes() ? null : email.data?.email_quotidien ?? null,
  };
}

async function modifier(userId: string, champs: Record<string, unknown>): Promise<void> {
  const { error } = await supabase
    .from('profiles')
    .update({ ...champs, updated_at: new Date().toISOString() })
    .eq('id', userId);
  if (error) throw new Error(error.message);
}

export function enregistrerHeure(userId: string, heure: string): Promise<void> {
  return modifier(userId, { notification_hour: `${heure}:00` });
}

/** `heure` facultative : le choix de l'écran part avec l'accord, en une écriture. */
export function choisirEmail(userId: string, actif: boolean, heure?: string): Promise<void> {
  return modifier(userId, {
    email_quotidien: actif,
    ...(heure ? { notification_hour: `${heure}:00` } : {}),
  });
}
