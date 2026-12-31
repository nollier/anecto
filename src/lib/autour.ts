// « Autour de moi » : distances, tri et regroupement, sur le téléphone. La
// position du lecteur ne sort pas de ce fichier. Seulement des types importés :
// testé sous Node.

import type { PhotoAnecdote } from '../types';

export interface Position {
  lat: number;
  lng: number;
}

/** Une ligne de `lieux_autour()` : une anecdote et l'endroit où elle se passe. */
export interface LieuAnecdote extends Position {
  id: string;
  lieu: string;
  titre: string;
  accroche: string | null;
  ville: string;
  photo: PhotoAnecdote | null;
  lue: boolean;
}

export type Histoire = Pick<LieuAnecdote, 'id' | 'titre' | 'accroche' | 'photo' | 'lue'>;

/** Un endroit, et les histoires qui s'y passent. */
export interface Endroit extends Position {
  cle: string;
  nom: string;
  ville: string;
  metres: number;
  histoires: Histoire[];
}

/**
 * Mètres à vol d'oiseau parcourus par minute de marche : 80 m par minute, et
 * des rues qui font environ un quart de détour.
 */
const METRES_PAR_MINUTE = 65;
/** « Quelques minutes à pied » : un quart d'heure au plus. */
export const MINUTES_MAX = 15;
/** Deux points aussi proches, au même nom, sont le même endroit. */
const MEME_ENDROIT_M = 60;
/** Au-delà, le téléphone ne sait pas assez où il est pour annoncer des minutes. */
export const PRECISION_MAX_M = 400;
/** Sans rien à portée de marche, les plus proches, si on peut encore y aller. */
const PLUS_PROCHES = 5;
const LOIN_MAX_M = 50_000;

export function distanceM(a: Position, b: Position): number {
  const r = (x: number) => (x * Math.PI) / 180;
  const h =
    Math.sin(r(b.lat - a.lat) / 2) ** 2 +
    Math.cos(r(a.lat)) * Math.cos(r(b.lat)) * Math.sin(r(b.lng - a.lng) / 2) ** 2;
  return 2 * 6_371_000 * Math.asin(Math.min(1, Math.sqrt(h)));
}

export function minutesAPied(metres: number): number {
  return Math.max(1, Math.round(metres / METRES_PAR_MINUTE));
}

/** « Tu y es », « À 6 min à pied », « À 3,4 km », « À 12 km ». */
export function libelleDistance(metres: number, precise = true): string {
  if (precise) {
    if (metres < 50) return 'Tu y es';
    if (minutesAPied(metres) <= MINUTES_MAX) return `À ${minutesAPied(metres)} min à pied`;
  }
  const km = metres / 1000;
  if (km < 1) return precise ? `À ${Math.round(metres / 100) * 100} m` : 'À moins de 1 km';
  return `À ${km < 10 ? (Math.round(km * 10) / 10).toString().replace('.', ',') : Math.round(km)} km`;
}

/** Les endroits, du plus proche au plus lointain. */
export function endroits(lieux: LieuAnecdote[], ici: Position): Endroit[] {
  const parNom = new Map<string, Endroit[]>();
  const tous: Endroit[] = [];
  for (const l of lieux) {
    const memeNom = parNom.get(l.lieu) ?? [];
    let endroit = memeNom.find((e) => distanceM(e, l) <= MEME_ENDROIT_M);
    if (!endroit) {
      endroit = { cle: l.id, nom: l.lieu, ville: l.ville, lat: l.lat, lng: l.lng, metres: distanceM(ici, l), histoires: [] };
      parNom.set(l.lieu, [...memeNom, endroit]);
      tous.push(endroit);
    }
    endroit.histoires.push({ id: l.id, titre: l.titre, accroche: l.accroche, photo: l.photo, lue: l.lue });
  }
  return tous.sort((a, b) => a.metres - b.metres);
}

/**
 * Ce que l'écran montre : tout ce qui est à un quart d'heure de marche, ou à
 * défaut les endroits les plus proches.
 */
export function autour(lieux: LieuAnecdote[], ici: Position): { aPied: boolean; endroits: Endroit[] } {
  const tries = endroits(lieux, ici);
  const proches = tries.filter((e) => minutesAPied(e.metres) <= MINUTES_MAX);
  if (proches.length > 0) return { aPied: true, endroits: proches };
  return { aPied: false, endroits: tries.filter((e) => e.metres <= LOIN_MAX_M).slice(0, PLUS_PROCHES) };
}

/** Une histoire qu'on vient d'ouvrir, marquée lue sans recharger la liste. */
export function marquerLue(lieux: LieuAnecdote[], id: string): LieuAnecdote[] {
  return lieux.map((l) => (l.id === id ? { ...l, lue: true } : l));
}

/** Le lieu dans l'app de cartes du téléphone, avec son nom. */
export function lienPlan(e: Pick<Endroit, 'lat' | 'lng' | 'nom'>, plateforme: string): string {
  const point = `${e.lat},${e.lng}`;
  const nom = encodeURIComponent(e.nom);
  if (plateforme === 'ios') return `https://maps.apple.com/?ll=${point}&q=${nom}`;
  // Les parenthèses délimitent le nom dans une adresse geo:.
  return `geo:${point}?q=${point}(${nom.replace(/[()]/g, '')})`;
}

/** Le trajet à pied jusqu'au lieu, dans l'app de cartes du téléphone. */
export function lienTrajet(e: Position, plateforme: string): string {
  const point = `${e.lat},${e.lng}`;
  if (plateforme === 'ios') return `https://maps.apple.com/?daddr=${point}&dirflg=w`;
  return `https://www.google.com/maps/dir/?api=1&destination=${encodeURIComponent(point)}&travelmode=walking`;
}

/** Le rectangle qui contient tous les points : [ouest, sud, est, nord]. */
export function cadre(points: Position[]): [number, number, number, number] {
  const lats = points.map((p) => p.lat);
  const lngs = points.map((p) => p.lng);
  return [Math.min(...lngs), Math.min(...lats), Math.max(...lngs), Math.max(...lats)];
}

const RANG_VUE = { actuel: 0, inconnu: 1, epoque: 2 } as const;

/** Les photos de l'endroit, celle qui aide à le reconnaître d'abord : la vue actuelle. */
export function photosEndroit(e: Pick<Endroit, 'histoires'>): PhotoAnecdote[] {
  const rang = (p: PhotoAnecdote) => RANG_VUE[p.type_vue ?? 'inconnu'] ?? 1;
  return e.histoires.flatMap((h) => (h.photo ? [h.photo] : [])).sort((a, b) => rang(a) - rang(b));
}

export interface VilleAExplorer {
  ville: string;
  /** Endroits acquis : une histoire lue, ou le critère donné à `villes`. */
  decouverts: number;
  total: number;
}

const decouvert = (e: Endroit) => e.histoires.some((h) => h.lue);

/** Les villes qui ont des lieux, par ordre alphabétique, avec leur compteur. */
export function villes(lieux: LieuAnecdote[], acquis: (e: Endroit) => boolean = decouvert): VilleAExplorer[] {
  const parVille = new Map<string, LieuAnecdote[]>();
  for (const l of lieux) {
    const deja = parVille.get(l.ville);
    if (deja) deja.push(l);
    else parVille.set(l.ville, [l]);
  }
  return [...parVille]
    .map(([ville, siens]) => {
      const tous = endroits(siens, siens[0]);
      return { ville, decouverts: tous.filter(acquis).length, total: tous.length };
    })
    .sort((a, b) => a.ville.localeCompare(b.ville, 'fr'));
}

const mediane = (valeurs: number[]) => [...valeurs].sort((a, b) => a - b)[Math.floor(valeurs.length / 2)];

/** Les endroits d'une ville, en partant du cœur de ses lieux. */
export function endroitsDeVille(lieux: LieuAnecdote[], ville: string): Endroit[] {
  const siens = lieux.filter((l) => l.ville === ville);
  if (siens.length === 0) return [];
  return endroits(siens, { lat: mediane(siens.map((l) => l.lat)), lng: mediane(siens.map((l) => l.lng)) });
}

/** Durées proposées, et le nombre d'étapes à ne pas dépasser. */
export const DUREES_BALADE = [30, 60] as const;
export type DureeBalade = (typeof DUREES_BALADE)[number];
const ETAPES_MAX: Record<DureeBalade, number> = { 30: 5, 60: 9 };
/** En dessous, ce n'est pas une balade. */
const ETAPES_MIN = 3;
/** Le temps de regarder et de lire, à chaque étape. */
const MINUTES_PAR_ETAPE = 3;

export interface Balade {
  duree: DureeBalade;
  /** Marche et arrêts, retour au départ compris. */
  minutes: number;
  etapes: Endroit[];
}

/** Marche et arrêts d'une boucle qui part d'ici et y revient. */
function minutesBoucle(ici: Position, etapes: Position[]): number {
  let metres = 0;
  let avant = ici;
  for (const e of etapes) {
    metres += distanceM(avant, e);
    avant = e;
  }
  return (metres + distanceM(avant, ici)) / METRES_PAR_MINUTE + etapes.length * MINUTES_PAR_ETAPE;
}

/** Défait les croisements : retourner un tronçon tant que cela raccourcit. */
function demeler(ici: Position, etapes: Endroit[]): Endroit[] {
  let meilleure = etapes;
  for (let mieux = true; mieux; ) {
    mieux = false;
    for (let i = 0; i < meilleure.length - 1; i++) {
      for (let j = i + 1; j < meilleure.length; j++) {
        const essai = [...meilleure.slice(0, i), ...meilleure.slice(i, j + 1).reverse(), ...meilleure.slice(j + 1)];
        if (minutesBoucle(ici, essai) < minutesBoucle(ici, meilleure) - 0.01) {
          meilleure = essai;
          mieux = true;
        }
      }
    }
  }
  return meilleure;
}

function tracer(candidats: Endroit[], ici: Position, duree: DureeBalade): Endroit[] {
  let etapes: Endroit[] = [];
  const reste = new Set(candidats);
  while (etapes.length < ETAPES_MAX[duree]) {
    // L'ajout qui allonge le moins la boucle, à la meilleure place.
    let ajout: { endroit: Endroit; etapes: Endroit[]; minutes: number } | null = null;
    for (const endroit of reste) {
      for (let i = 0; i <= etapes.length; i++) {
        const essai = [...etapes.slice(0, i), endroit, ...etapes.slice(i)];
        const minutes = minutesBoucle(ici, essai);
        if (minutes <= duree && (!ajout || minutes < ajout.minutes)) ajout = { endroit, etapes: essai, minutes };
      }
    }
    if (!ajout) break;
    reste.delete(ajout.endroit);
    etapes = demeler(ici, ajout.etapes);
  }
  return etapes;
}

/**
 * Une boucle à pied qui tient dans la durée. Les lieux déjà acquis ne
 * servent que s'il n'y a pas assez de nouveaux. Null : pas assez de lieux.
 */
export function proposerBalade(
  lieux: LieuAnecdote[],
  ici: Position,
  duree: DureeBalade,
  acquis: (e: Endroit) => boolean = decouvert,
): Balade | null {
  const aPortee = endroits(lieux, ici).filter((e) => minutesBoucle(ici, [e]) <= duree);
  let etapes = tracer(aPortee.filter((e) => !acquis(e)), ici, duree);
  if (etapes.length < ETAPES_MIN) etapes = tracer(aPortee, ici, duree);
  if (etapes.length < ETAPES_MIN) return null;
  return { duree, minutes: Math.round(minutesBoucle(ici, etapes)), etapes };
}

/** La balade commencée, gardée sur le téléphone le temps d'ouvrir le plan. */
export interface BaladeEnCours {
  duree: DureeBalade;
  minutes: number;
  /** Les clés des endroits, dans l'ordre. */
  etapes: string[];
  /** L'étape en cours ; égale au nombre d'étapes une fois la balade finie. */
  index: number;
  debut: number;
}

const BALADE_MAX_MS = 4 * 3_600_000;

/** Relit une balade gardée. Null : illisible, ou commencée il y a trop longtemps. */
export function lireBalade(json: string | null, maintenant: number): BaladeEnCours | null {
  if (!json) return null;
  try {
    const b = JSON.parse(json) as BaladeEnCours;
    const valide =
      Array.isArray(b.etapes) && b.etapes.length > 0 &&
      Number.isInteger(b.index) && b.index >= 0 && b.index <= b.etapes.length &&
      maintenant >= b.debut && maintenant - b.debut < BALADE_MAX_MS;
    return valide ? b : null;
  } catch {
    return null;
  }
}
