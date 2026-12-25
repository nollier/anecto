import type { Statistiques } from '../types';

const JOURS = ['dimanche', 'lundi', 'mardi', 'mercredi', 'jeudi', 'vendredi', 'samedi'];

/** Date locale au format AAAA-MM-JJ, décalée de `jours`. */
export function dateLocale(maintenant: Date, jours = 0): string {
  const d = new Date(maintenant.getFullYear(), maintenant.getMonth(), maintenant.getDate() + jours);
  const mois = String(d.getMonth() + 1).padStart(2, '0');
  const jour = String(d.getDate()).padStart(2, '0');
  return `${d.getFullYear()}-${mois}-${jour}`;
}

/** Une date de la base (AAAA-MM-JJ) en toutes lettres : « lundi », ou « demain ». */
function nommerJour(date: string, maintenant: Date): string {
  if (date === dateLocale(maintenant, 1)) return 'demain';
  return JOURS[new Date(`${date}T00:00:00Z`).getUTCDay()];
}

/**
 * La ligne du joker, sous la série. Null : rien à dire.
 *
 * Le joker ne se découvre pas en le perdant : on l'annonce dès que la série a
 * deux jours, puis on dit quand il a servi et quand il revient. Avant la
 * migration du joker, les champs manquent et la ligne n'apparaît pas.
 */
export function libelleJoker(
  stats: Pick<
    Statistiques,
    'serie' | 'joker_disponible' | 'joker_jour' | 'joker_retour' | 'joker_en_jeu'
  >,
  maintenant: Date = new Date()
): string | null {
  if (stats.serie === 0 || stats.joker_disponible === undefined) return null;

  if (stats.joker_en_jeu) {
    return "Hier manqué. Lis l'anecdote du jour : ton joker sauvera ta série.";
  }

  if (stats.joker_retour) {
    const retour = `Il revient ${nommerJour(stats.joker_retour, maintenant)}.`;
    // Le joker a pu servir dans une série déjà terminée : il recharge encore,
    // mais il n'a pas sauvé celle-ci.
    if (!stats.joker_jour) return `Joker déjà utilisé. ${retour}`;
    return stats.joker_jour === dateLocale(maintenant, -1)
      ? `Hier manqué : ton joker a sauvé ta série. ${retour}`
      : `Joker utilisé ${nommerJour(stats.joker_jour, maintenant)}. ${retour}`;
  }

  return stats.joker_disponible && stats.serie >= 2
    ? '1 joker en réserve : un jour manqué ne casse pas ta série.'
    : null;
}
