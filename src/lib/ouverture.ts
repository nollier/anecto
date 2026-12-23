/**
 * Le jour où les nouveautés de Noël apparaissent : le 24 décembre 2026 à
 * minuit, à l'heure du téléphone. La mise à jour s'installe avant, sans rien
 * changer à l'écran : tout le monde les découvre le même jour.
 *
 * Même date dans `supabase/functions/send-daily-notifications/amorce.ts`.
 */
export function nouveautesOuvertes(maintenant: Date = new Date()): boolean {
  return maintenant.getTime() >= new Date(2026, 11, 24).getTime();
}
