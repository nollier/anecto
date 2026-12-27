import { supabase } from './supabase';
import { normaliserHeure } from './creneauxNotif';
import { nouveautesOuvertes } from './ouverture';

/** L'heure et les canaux choisis pour l'anecdote du jour. */
export interface ReglageEnvoi {
  /** HH:MM, ou null si le profil n'existe pas encore. */
  heure: string | null;
  /** Anecdote par email. Null : la base ne la propose pas (encore). */
  parEmail: boolean | null;
  /** Notifications voulues. Null : la base ne propose pas (encore) le choix. */
  parPush: boolean | null;
}

export async function chargerReglageEnvoi(userId: string): Promise<ReglageEnvoi> {
  // Une lecture par colonne : tant que l'une n'existe pas, les autres doivent
  // rester lisibles et l'option seulement masquée.
  const lire = (colonne: string) =>
    supabase.from('profiles').select(colonne).eq('id', userId).maybeSingle<Record<string, boolean>>();
  const [heure, email, push] = await Promise.all([
    supabase.from('profiles').select('notification_hour').eq('id', userId).maybeSingle(),
    lire('email_quotidien'),
    lire('push_quotidien'),
  ]);
  const ouvert = nouveautesOuvertes();
  return {
    heure: normaliserHeure(heure.data?.notification_hour),
    parEmail: email.error || !ouvert ? null : email.data?.email_quotidien ?? null,
    parPush: push.error || !ouvert ? null : push.data?.push_quotidien ?? null,
  };
}

async function modifier(userId: string, champs: Record<string, unknown>): Promise<void> {
  const { error } = await supabase
    .from('profiles')
    .update({ ...champs, updated_at: new Date().toISOString() })
    .eq('id', userId);
  if (error) throw new Error(error.message);
}

/** L'heure et les canaux en une écriture. Null : la base ne propose pas ce canal, on n'y touche pas. */
export function enregistrerEnvoi(
  userId: string,
  { heure, parEmail, parPush }: { heure: string; parEmail: boolean | null; parPush: boolean | null },
): Promise<void> {
  return modifier(userId, {
    notification_hour: `${heure}:00`,
    ...(parEmail === null ? {} : { email_quotidien: parEmail }),
    ...(parPush === null ? {} : { push_quotidien: parPush }),
  });
}

export function choisirEmail(userId: string, actif: boolean): Promise<void> {
  return modifier(userId, { email_quotidien: actif });
}

/**
 * Coupées, la base efface aussi le jeton et refuse le suivant : plus aucune
 * notification ne part. Remises, l'appelant doit réenregistrer le jeton
 * (`activerNotifications`).
 */
export function choisirPush(userId: string, actif: boolean): Promise<void> {
  return modifier(userId, { push_quotidien: actif });
}

/** « Plutôt par email » : l'email, pas de notification, à cette heure. En une écriture. */
export async function choisirEmailSeul(userId: string, heure: string): Promise<void> {
  const { parPush } = await chargerReglageEnvoi(userId);
  await modifier(userId, {
    email_quotidien: true,
    ...(parPush === null ? {} : { push_quotidien: false }),
    notification_hour: `${heure}:00`,
  });
}
