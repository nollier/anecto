// Dans quel département se trouve la ville d'un lot.
//
// Les bases du ministère de la Culture se cherchent par nom de commune, et un
// nom ne suffit pas : La Rochelle est aussi un village de Haute-Saône. Faute de
// savoir laquelle était demandée, ses 2 651 notices étaient toutes écartées,
// comme celles de Saint-Paul, du Port et de Saint-Grégoire.

/** Une ligne de la table `communes` (référentiel geo.api.gouv.fr). */
export interface Commune {
  insee: string;
  departement: string | null;
  lat: number;
  lng: number;
}

export interface Centre {
  lat: number | null;
  lng: number | null;
}

// Le centre Google d'une ville et celui de sa commune ne coïncident pas :
// 7,9 km d'écart à Saint-Paul, 14,9 à Arles.
const ECART_MAX_KM = 30;

/** Distance approchée en kilomètres, bien assez juste pour départager deux homonymes. */
function distanceKm(a: Commune, lat: number, lng: number): number {
  const x = (a.lng - lng) * Math.cos((lat * Math.PI) / 180);
  return Math.hypot(x, a.lat - lat) * 111;
}

/**
 * Le département de la ville, ou null si rien ne départage les homonymes.
 *
 * @param homonymes toutes les communes de France qui portent ce nom ;
 * @param insee     code connu avec certitude, pour une ville voisine ;
 * @param centre    coordonnées de la ville, pour une ville qui a des lecteurs.
 */
export function choisirDepartement(
  homonymes: Commune[],
  insee: string | null,
  centre: Centre | null
): string | null {
  const certaine = homonymes.find((c) => c.insee === insee);
  if (certaine) return certaine.departement;
  if (homonymes.length === 1) return homonymes[0].departement;

  if (centre?.lat == null || centre.lng == null) return null;
  const { lat, lng } = centre;
  const proches = homonymes
    .map((c) => ({ c, km: distanceKm(c, lat, lng) }))
    .filter(({ km }) => km <= ECART_MAX_KM)
    .sort((a, b) => a.km - b.km);
  return proches[0]?.c.departement ?? null;
}
