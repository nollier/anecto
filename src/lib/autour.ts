// « Autour de moi » : distances, tri et regroupement, sur le téléphone. La
// position du lecteur ne sort pas de ce fichier. Sans import : testé sous Node.

export interface Position {
  lat: number;
  lng: number;
}

/** Une ligne de `lieux_autour()` : une anecdote et l'endroit où elle se passe. */
export interface LieuAnecdote extends Position {
  id: string;
  lieu: string;
  titre: string;
  ville: string;
  lue: boolean;
}

/** Un endroit, et les histoires qui s'y passent. */
export interface Endroit extends Position {
  cle: string;
  nom: string;
  ville: string;
  metres: number;
  histoires: { id: string; titre: string; lue: boolean }[];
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
    endroit.histoires.push({ id: l.id, titre: l.titre, lue: l.lue });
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
