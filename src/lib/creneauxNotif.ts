/** Un moment proposé pour recevoir l'anecdote. `heure` au format HH:MM. */
export interface Creneau {
  heure: string;
  cle: 'matin' | 'midi' | 'soir' | 'actuel';
}

export const CRENEAUX: readonly Creneau[] = [
  { heure: '08:00', cle: 'matin' },
  { heure: '12:30', cle: 'midi' },
  { heure: '21:00', cle: 'soir' },
];

/** « 21:00:00 » (base) ou « 8:5 » deviennent « 21:00 » et « 08:05 ». Null si illisible. */
export function normaliserHeure(brut: string | null | undefined): string | null {
  const m = /^(\d{1,2}):(\d{1,2})/.exec(brut ?? '');
  if (!m || Number(m[1]) > 23 || Number(m[2]) > 59) return null;
  return `${m[1].padStart(2, '0')}:${m[2].padStart(2, '0')}`;
}

/** « 08:00 » se lit « 8 h », « 12:30 » se lit « 12 h 30 ». Espaces insécables. */
export function libelleHeure(heure: string): string {
  const [h, m] = heure.split(':');
  return `${Number(h)}\u00a0h${m === '00' ? '' : `\u00a0${m}`}`;
}

/** La fin de « Anecdotes de Lyon : … », dans la confirmation des Réglages. */
export function phraseCanaux(push: boolean, email: boolean, heure: string): string {
  if (!push && !email) return "elles t'attendent chaque jour sur l'accueil.";
  const canaux = push && email ? 'en notification et par email' : push ? 'en notification' : 'par email';
  return `chaque jour à ${libelleHeure(heure)}, ${canaux}.`;
}

/** Par où l'histoire de demain arrivera vraiment, accord du téléphone compris. */
export interface CanauxReels {
  heure: string | null;
  push: boolean;
  email: boolean;
}

/** La carte « Ton choix, demain à 8 h », et ce qui se passera d'ici là. */
export function annonceDemain({ heure, push, email }: CanauxReels): { titre: string; note: string } {
  const titre =
    heure && (push || email) ? `Ton choix, demain à ${libelleHeure(heure)}` : 'Ton choix pour demain';
  const note =
    push && email
      ? "Elle arrive en notification, et par email si tu ne l'as pas encore lue."
      : push
        ? 'Elle arrive en notification.'
        : email
          ? "Elle arrive par email, si tu ne l'as pas encore lue."
          : "Elle t'attend demain sur l'accueil.";
  return { titre, note };
}

/**
 * Les créneaux à proposer. L'heure déjà réglée par le lecteur y figure
 * toujours : l'écran ne doit ni la cacher, ni la remplacer sans le dire.
 */
export function creneauxProposes(actuelle: string | null): Creneau[] {
  if (!actuelle || CRENEAUX.some((c) => c.heure === actuelle)) return [...CRENEAUX];
  return [...CRENEAUX, { heure: actuelle, cle: 'actuel' as const }].sort((a, b) =>
    a.heure.localeCompare(b.heure)
  );
}

/** Deux propositions au plus, à sept jours d'écart au moins après un refus. */
export const MAX_AFFICHAGES = 2;

export interface SuiviDemande {
  affichages: number;
  dernierRefus: number | null;
}

/**
 * Le suivi de l'ancien écran, repris par le nouveau. Qui avait épuisé ses deux
 * propositions en reçoit une dernière : l'ancien écran annonçait une heure
 * fausse et n'offrait pas l'email. Le délai après un refus reste dû.
 */
export function reprendreSuivi(ancien: SuiviDemande): SuiviDemande {
  return {
    affichages: Math.min(ancien.affichages, MAX_AFFICHAGES - 1),
    dernierRefus: ancien.dernierRefus,
  };
}
