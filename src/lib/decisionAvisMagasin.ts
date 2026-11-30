/**
 * Décision d'une demande de note, sans stockage ni magasin.
 *
 * Testée sous Node. `proposerAvisMagasin` l'applique après avoir lu le
 * profil, l'historique et les relances : aucun texte n'est montré ici, et
 * aucune question du type « Tu aimes Anecto ? » ne filtre qui on envoie
 * noter. Les deux magasins l'interdisent.
 */

export const FUSEAU_DEFAUT = 'Europe/Paris';

/** Jours civils minimum depuis la première lecture (ou la création du profil). */
export const JOURS_ANCIENNETE_MIN = 7;

/**
 * Trois mois entre deux demandes. Durée écoulée, pas un écart de calendrier :
 * une demande à 23 h ne redevient pas possible à 1 h, quatre-vingt-dix dates
 * plus tard. Apple plafonne de toute façon à trois affichages par an.
 */
export const INTERVALLE_MS = 90 * 24 * 60 * 60 * 1000;

/** La série de lecture ne déclenche qu'en atteignant ce seuil. */
export const SEUIL_SERIE = 5;

export interface ContexteAvis {
  maintenant: Date;
  /** Fuseau du profil. Null ou invalide : Europe/Paris. */
  fuseau: string | null;
  /** Min de `read_at`, ou à défaut `profiles.created_at`. */
  premiereActivite: Date | null;
  /** La plus récente des deux mémoires : téléphone et colonne. */
  derniereDemande: Date | null;
  /** Instants de relance (push, e-mail, journal). */
  relances: readonly Date[];
  /** Jours civils déjà écrits `AAAA-MM-JJ` (colonne date du journal). */
  joursRelance: readonly string[];
  erreurSession: boolean;
  /** `StoreReview.isAvailableAsync()`, et une action réellement possible. */
  magasinDisponible: boolean;
}

export function fuseauDuProfil(fuseau: string | null | undefined): string {
  const candidat = fuseau?.trim();
  if (!candidat) return FUSEAU_DEFAUT;
  try {
    Intl.DateTimeFormat('en-CA', { timeZone: candidat }).format(new Date(0));
    return candidat;
  } catch {
    return FUSEAU_DEFAUT;
  }
}

/** Jour civil `AAAA-MM-JJ` dans le fuseau donné, qui doit être valide. */
export function jourCivil(date: Date, fuseau: string): string {
  const parts = new Intl.DateTimeFormat('en-CA', {
    timeZone: fuseau,
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  }).formatToParts(date);
  const annee = parts.find((p) => p.type === 'year')?.value;
  const mois = parts.find((p) => p.type === 'month')?.value;
  const jour = parts.find((p) => p.type === 'day')?.value;
  if (!annee || !mois || !jour) throw new Error('Date illisible');
  return `${annee}-${mois}-${jour}`;
}

/** Écart de jours civils, dans le fuseau. Négatif si `depuis` est après `jusqua`. */
export function ecartJoursCivils(depuis: Date, jusqua: Date, fuseau: string): number {
  const [ay, am, ad] = jourCivil(depuis, fuseau).split('-').map(Number);
  const [by, bm, bd] = jourCivil(jusqua, fuseau).split('-').map(Number);
  return Math.round((Date.UTC(by, bm - 1, bd) - Date.UTC(ay, am - 1, ad)) / 86_400_000);
}

/** La première lecture si elle existe, sinon la création du profil. */
export function premiereActivite(lecture: Date | null, creation: Date | null): Date | null {
  return lecture ?? creation;
}

/** La plus récente des deux dates. Une seule des deux suffit. */
export function demandeLaPlusRecente(a: Date | null, b: Date | null): Date | null {
  if (!a) return b;
  if (!b) return a;
  return a.getTime() >= b.getTime() ? a : b;
}

/**
 * Vrai seulement au passage du seuil : une série déjà à 5, revue à
 * l'ouverture, ne redemande pas. `precedente` null : on n'a encore rien
 * observé, ce n'est pas un passage.
 */
export function serieVientDePasserLeSeuil(precedente: number | null, actuelle: number): boolean {
  if (precedente === null || !Number.isFinite(precedente) || !Number.isFinite(actuelle)) return false;
  return precedente < SEUIL_SERIE && actuelle >= SEUIL_SERIE;
}

const CLE_ENVOI = /envoye|relance|sent_at|^jour$/i;

/**
 * Dates lues dans `journal_relances`, dont le schéma est celui d'une autre
 * branche. On retient les instants d'envoi ; `created_at` ne sert que s'il
 * n'y a rien de plus précis.
 */
export function datesDuJournal(lignes: readonly Record<string, unknown>[]): {
  instants: Date[];
  jours: string[];
} {
  const instants: Date[] = [];
  const jours: string[] = [];
  for (const ligne of lignes) {
    const cles = Object.keys(ligne);
    const aUnEnvoi = cles.some((cle) => CLE_ENVOI.test(cle));
    for (const [cle, valeur] of Object.entries(ligne)) {
      if (typeof valeur !== 'string') continue;
      const utile = aUnEnvoi ? CLE_ENVOI.test(cle) : cle === 'created_at';
      if (!utile) continue;
      if (/^\d{4}-\d{2}-\d{2}T/.test(valeur)) {
        const date = new Date(valeur);
        if (!Number.isNaN(date.getTime())) instants.push(date);
      } else if (/^\d{4}-\d{2}-\d{2}$/.test(valeur)) {
        jours.push(valeur);
      }
    }
  }
  return { instants, jours };
}

/**
 * La table n'existe pas encore, ou pas sous cette forme. Une erreur réseau
 * ne compte pas : on ne peut pas alors savoir si une relance est partie.
 */
export function journalRelancesIgnorable(message: string, code?: string): boolean {
  if (code === 'PGRST205' || code === '42P01' || code === '42703' || code === 'PGRST204') return true;
  return /schema cache|journal_relances|does not exist|could not find the/i.test(message);
}

/** La colonne n'est pas encore migrée : le téléphone reste la mémoire. */
export function colonneDemandeAbsente(message: string, code?: string): boolean {
  if (!message.includes('derniere_demande_avis')) return false;
  if (code === '42703' || code === 'PGRST204' || code === 'PGRST205') return true;
  return /schema cache|does not exist|could not find the/i.test(message);
}

/** Faut-il ouvrir la fenêtre du système ? Aucun texte n'accompagne ce oui. */
export function peutDemanderAvis(ctx: ContexteAvis): boolean {
  if (ctx.erreurSession || !ctx.magasinDisponible) return false;
  if (!ctx.premiereActivite || Number.isNaN(ctx.premiereActivite.getTime())) return false;

  const fuseau = fuseauDuProfil(ctx.fuseau);
  if (ecartJoursCivils(ctx.premiereActivite, ctx.maintenant, fuseau) < JOURS_ANCIENNETE_MIN) {
    return false;
  }

  if (ctx.derniereDemande && !Number.isNaN(ctx.derniereDemande.getTime())) {
    if (ctx.maintenant.getTime() - ctx.derniereDemande.getTime() < INTERVALLE_MS) return false;
  }

  const aujourdhui = jourCivil(ctx.maintenant, fuseau);
  for (const relance of ctx.relances) {
    if (!Number.isNaN(relance.getTime()) && jourCivil(relance, fuseau) === aujourdhui) return false;
  }
  if (ctx.joursRelance.some((jour) => jour === aujourdhui)) return false;
  return true;
}
