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

/** `joker` : manqué mais pardonné. `attente` : aujourd'hui pas encore lu, ou à venir. */
export type EtatJour = 'lu' | 'joker' | 'manque' | 'attente';

export interface JourSemaine {
  /** AAAA-MM-JJ */
  date: string;
  lettre: string;
  nom: string;
  etat: EtatJour;
}

const SEMAINE = ['lundi', 'mardi', 'mercredi', 'jeudi', 'vendredi', 'samedi', 'dimanche'];

/** Le lundi de la semaine en cours, au format AAAA-MM-JJ. */
export function lundi(maintenant: Date = new Date()): string {
  return dateLocale(maintenant, -((maintenant.getDay() + 6) % 7));
}

/**
 * Les jours lus d'après l'historique. Comme dans `mes_statistiques`, seule une
 * lecture faite le jour de l'envoi compte : rattraper ne répare pas la série.
 */
export function joursLus(lignes: { sent_on: string | null; read_at: string | null }[]): string[] {
  return lignes
    .filter((l) => l.sent_on && l.read_at && dateLocale(new Date(l.read_at)) === l.sent_on)
    .map((l) => l.sent_on!);
}

/** Les sept jours, du lundi au dimanche. */
export function semaineEnCours(
  lus: string[],
  joker: string | null | undefined,
  maintenant: Date = new Date(),
): JourSemaine[] {
  const aujourdhui = dateLocale(maintenant);
  const depuisLundi = (maintenant.getDay() + 6) % 7;
  return SEMAINE.map((nom, i) => {
    const date = dateLocale(maintenant, i - depuisLundi);
    const etat: EtatJour = lus.includes(date)
      ? 'lu'
      : date === joker
        ? 'joker'
        : date < aujourdhui
          ? 'manque'
          : 'attente';
    return { date, nom, lettre: nom[0].toUpperCase(), etat };
  });
}

/** La semaine dite d'une phrase, pour un lecteur d'écran. */
export function semaineEnMots(jours: JourSemaine[]): string {
  const noms = (etat: EtatJour) => jours.filter((j) => j.etat === etat).map((j) => j.nom).join(', ');
  const lus = noms('lu');
  const joker = noms('joker');
  return `Cette semaine, ${lus ? `lu : ${lus}` : 'rien de lu'}${joker ? `. Sauvé par le joker : ${joker}` : ''}.`;
}
