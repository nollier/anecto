import * as Location from 'expo-location';
import type { Position } from './autour';

/**
 * demander : la fenêtre du système peut s'afficher.
 * reglages : refus antérieur, seuls les réglages du téléphone restent.
 */
export type AccesPosition = 'accorde' | 'demander' | 'reglages';

function lireAcces(p: Location.LocationPermissionResponse): AccesPosition {
  if (p.granted) return 'accorde';
  return p.canAskAgain ? 'demander' : 'reglages';
}

export async function accesPosition(): Promise<AccesPosition> {
  return lireAcces(await Location.getForegroundPermissionsAsync());
}

export async function demanderPosition(): Promise<AccesPosition> {
  return lireAcces(await Location.requestForegroundPermissionsAsync());
}

export interface Releve extends Position {
  /** Rayon d'incertitude en mètres. Nul : inconnu. */
  precision: number | null;
}

export type ResultatReleve = { releve: Releve } | { probleme: 'coupee' | 'introuvable' };

const DELAI_MAX_MS = 15_000;
/** Une position plus vieille n'est plus celle d'un marcheur. */
const AGE_MAX_MS = 60_000;

function enReleve(p: Location.LocationObject): Releve {
  return { lat: p.coords.latitude, lng: p.coords.longitude, precision: p.coords.accuracy };
}

/**
 * Où est le téléphone, une fois, sans suivi. `getCurrentPositionAsync` n'a pas
 * de délai : en intérieur elle peut ne jamais répondre. On rend alors la
 * dernière position connue, si elle est récente.
 */
export async function releverPosition(): Promise<ResultatReleve> {
  if (!(await Location.hasServicesEnabledAsync())) return { probleme: 'coupee' };

  let minuteur: ReturnType<typeof setTimeout> | undefined;
  try {
    const actuelle = await Promise.race([
      Location.getCurrentPositionAsync({ accuracy: Location.Accuracy.High }).catch(() => null),
      new Promise<null>((resolve) => {
        minuteur = setTimeout(() => resolve(null), DELAI_MAX_MS);
      }),
    ]);
    if (actuelle) return { releve: enReleve(actuelle) };
  } finally {
    clearTimeout(minuteur);
  }

  const derniere = await Location.getLastKnownPositionAsync({ maxAge: AGE_MAX_MS }).catch(() => null);
  return derniere ? { releve: enReleve(derniere) } : { probleme: 'introuvable' };
}

/**
 * Suit le lecteur tant que l'écran est ouvert, pour savoir quand il arrive à un
 * lieu. L'accès doit être déjà accordé. Rend de quoi arrêter.
 */
export function suivrePosition(surReleve: (r: Releve) => void): () => void {
  let fini = false;
  let abonnement: Location.LocationSubscription | null = null;
  Location.watchPositionAsync({ accuracy: Location.Accuracy.High, distanceInterval: 10 }, (p) => {
    if (!fini) surReleve(enReleve(p));
  })
    .then((a) => {
      if (fini) a.remove();
      else abonnement = a;
    })
    .catch(() => undefined);
  return () => {
    fini = true;
    abonnement?.remove();
  };
}
