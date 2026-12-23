let apercu = false;

/**
 * Compte en avant-première : `apercu: true` dans ses `app_metadata`, que seul
 * le serveur peut écrire. À appeler à chaque changement de session, avant
 * l'affichage. Déconnecté, l'accès se referme.
 */
export function reglerApercu(compte: { app_metadata?: Record<string, unknown> } | null | undefined): void {
  apercu = compte?.app_metadata?.apercu === true;
}

/**
 * Le jour où les nouveautés de Noël apparaissent : le 24 décembre 2026 à
 * minuit, à l'heure du téléphone. La mise à jour s'installe avant, sans rien
 * changer à l'écran : tout le monde les découvre le même jour, sauf les
 * comptes en avant-première.
 *
 * Même date dans `supabase/functions/send-daily-notifications/amorce.ts`.
 */
export function nouveautesOuvertes(maintenant: Date = new Date()): boolean {
  return apercu || maintenant.getTime() >= new Date(2026, 11, 24).getTime();
}
