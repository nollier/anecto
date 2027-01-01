import * as Location from 'expo-location';
import { PRECISION_MAX_M, type Position } from './autour';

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
  /** Dernière position connue : bonne pour trier les lieux, pas pour dire « tu y es ». */
  provisoire?: boolean;
}

export type ResultatReleve = { releve: Releve } | { probleme: 'coupee' | 'introuvable' };

const DELAI_MAX_MS = 15_000;
/** Une position plus vieille n'est plus celle d'un marcheur. */
const AGE_MAX_MS = 60_000;
/** Assez récente pour ouvrir la carte au bon endroit, le temps d'en avoir une neuve. */
const AGE_MAX_PROVISOIRE_MS = 10 * 60_000;
/** Une première mesure aussi bonne suffit : le suivi l'affine ensuite. */
const PRECISION_SUFFISANTE_M = 100;

function enReleve(p: Location.LocationObject): Releve {
  return { lat: p.coords.latitude, lng: p.coords.longitude, precision: p.coords.accuracy };
}

/** La dernière position connue du téléphone, sans rien mesurer. Null : trop vieille ou trop vague. */
export async function dernierePosition(): Promise<Releve | null> {
  const p = await Location.getLastKnownPositionAsync({
    maxAge: AGE_MAX_PROVISOIRE_MS,
    requiredAccuracy: PRECISION_MAX_M,
  }).catch(() => null);
  return p && { ...enReleve(p), provisoire: true };
}

/** La première mesure récente et assez précise du suivi. `arreter` le coupe dans tous les cas. */
function premiereMesure(): { mesure: Promise<Location.LocationObject>; arreter: () => void } {
  let arreter = () => {};
  const mesure = new Promise<Location.LocationObject>((resolve) => {
    arreter = suivre(0, (p) => {
      // Le système peut commencer par rendre une vieille position.
      if (Date.now() - p.timestamp > AGE_MAX_MS) return;
      if (p.coords.accuracy != null && p.coords.accuracy <= PRECISION_SUFFISANTE_M) resolve(p);
    });
  });
  return { mesure, arreter };
}

/**
 * Où est le téléphone, une fois. Sur iPhone, `getCurrentPositionAsync` attend
 * la précision demandée, jusqu'à une dizaine de secondes : la première mesure
 * correcte du suivi répond avant. En intérieur, aucune des deux ne répond
 * toujours : on rend alors la dernière position connue, si elle est récente.
 */
export async function releverPosition(): Promise<ResultatReleve> {
  if (!(await Location.hasServicesEnabledAsync())) return { probleme: 'coupee' };

  let minuteur: ReturnType<typeof setTimeout> | undefined;
  const premiere = premiereMesure();
  try {
    const actuelle = await Promise.race([
      premiere.mesure,
      Location.getCurrentPositionAsync({ accuracy: Location.Accuracy.High }).catch(() => null),
      new Promise<null>((resolve) => {
        minuteur = setTimeout(() => resolve(null), DELAI_MAX_MS);
      }),
    ]);
    if (actuelle) return { releve: enReleve(actuelle) };
  } finally {
    clearTimeout(minuteur);
    premiere.arreter();
  }

  const derniere = await Location.getLastKnownPositionAsync({ maxAge: AGE_MAX_MS }).catch(() => null);
  return derniere ? { releve: enReleve(derniere) } : { probleme: 'introuvable' };
}

/**
 * Suit le lecteur tant que l'écran est ouvert, pour savoir quand il arrive à un
 * lieu. L'accès doit être déjà accordé. Rend de quoi arrêter.
 */
export function suivrePosition(surReleve: (r: Releve) => void): () => void {
  return suivre(10, (p) => surReleve(enReleve(p)));
}

function suivre(metres: number, surMesure: (p: Location.LocationObject) => void): () => void {
  let fini = false;
  let abonnement: Location.LocationSubscription | null = null;
  Location.watchPositionAsync({ accuracy: Location.Accuracy.High, distanceInterval: metres }, (p) => {
    if (!fini) surMesure(p);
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
