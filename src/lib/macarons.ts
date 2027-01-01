// Les macarons : un par lieu où le lecteur est allé. Ils disent où il a été :
// ils restent donc sur le téléphone. Seulement des types et du calcul ici,
// testés sous Node.

import type { Endroit, Position } from './autour';

export interface Macaron {
  /** Les histoires de l'endroit : sa clé change quand on en ajoute une. */
  ids: string[];
  nom: string;
  ville: string;
  le: number;
}

export interface MacaronBalade {
  ville: string;
  depart: string;
  arrivee: string;
  etapes: number;
  le: number;
}

export interface Carnet {
  macarons: Macaron[];
  balades: MacaronBalade[];
}

export const CARNET_VIDE: Carnet = { macarons: [], balades: [] };

/** Relit le carnet gardé. Illisible : un carnet vide plutôt qu'un écran cassé. */
export function lireCarnet(json: string | null): Carnet {
  if (!json) return CARNET_VIDE;
  try {
    const c = JSON.parse(json) as Partial<Carnet>;
    return {
      macarons: (Array.isArray(c.macarons) ? c.macarons : []).filter((m) => Array.isArray(m?.ids)),
      balades: (Array.isArray(c.balades) ? c.balades : []).filter((b) => typeof b?.ville === 'string'),
    };
  } catch {
    return CARNET_VIDE;
  }
}

type AvecHistoires = Pick<Endroit, 'histoires'>;

/** Dit si un endroit a son macaron, sans relire le carnet à chaque point. */
export function testeurMacaron(carnet: Carnet): (e: AvecHistoires) => boolean {
  const gagnes = new Set(carnet.macarons.flatMap((m) => m.ids));
  return (e) => e.histoires.some((h) => gagnes.has(h.id));
}

export function ajouterMacaron(carnet: Carnet, e: Endroit, le: number): Carnet {
  if (testeurMacaron(carnet)(e)) return carnet;
  return {
    ...carnet,
    macarons: [...carnet.macarons, { ids: e.histoires.map((h) => h.id), nom: e.nom, ville: e.ville, le }],
  };
}

/** Le macaron spécial, une fois par départ et arrivée. */
export function ajouterBalade(carnet: Carnet, etapes: Endroit[], le: number): Carnet {
  const depart = etapes[0];
  const arrivee = etapes[etapes.length - 1];
  if (!depart || !arrivee) return carnet;
  if (carnet.balades.some((b) => b.ville === depart.ville && b.depart === depart.nom && b.arrivee === arrivee.nom)) {
    return carnet;
  }
  return {
    ...carnet,
    balades: [
      ...carnet.balades,
      { ville: depart.ville, depart: depart.nom, arrivee: arrivee.nom, etapes: etapes.length, le },
    ],
  };
}

/** À cette distance, on y est. */
export const PORTEE_M = 100;
/** Ce qu'on pardonne au GPS entre des immeubles. */
const MARGE_MAX_M = 50;
/** Au-delà, le téléphone ne sait pas assez où il est. */
const PRECISION_UTILE_M = 150;

/** `precision` : le rayon d'incertitude du relevé, nul s'il est inconnu. */
export function aPortee(metres: number, precision: number | null): boolean {
  const flou = precision ?? 0;
  if (flou > PRECISION_UTILE_M) return false;
  return metres <= PORTEE_M + Math.min(flou, MARGE_MAX_M);
}

/** Le tour de la portée, à dessiner sur la carte. */
export function cercle(centre: Position, metres = PORTEE_M): [number, number][] {
  const lat = metres / 111_195;
  const lng = lat / Math.cos((centre.lat * Math.PI) / 180);
  return Array.from({ length: 49 }, (_, i) => {
    const a = (i / 48) * 2 * Math.PI;
    return [centre.lng + lng * Math.cos(a), centre.lat + lat * Math.sin(a)];
  });
}

export const PALIERS = [5, 15, 30] as const;

/** Les badges d'une ville : pas de badge impossible à gagner. */
export function paliers(total: number): number[] {
  return PALIERS.filter((p) => p <= total);
}

export function prochainPalier(compte: number, total: number): number | null {
  return paliers(total).find((p) => p > compte) ?? null;
}

export type TypeLieu =
  | 'tour' | 'cloche' | 'colonne' | 'theatre' | 'eglise' | 'pont' | 'fontaine' | 'maison' | 'tombe' | 'gare' | 'stade'
  | 'bateau' | 'arbre';

// Sans accents. Synagogues, temples et mosquées ne prennent pas le clocher.
const MOTS: [TypeLieu, string][] = [
  ['cloche', 'cloches?'],
  ['eglise', 'eglises?|basilique|cathedrale|chapelle|collegiale|abbaye|abbatiale|couvent|prieure|cloitre|seminaire'],
  ['theatre', 'theatre|opera|musee|museon|museum|palais|capitole|temple|synagogue|mosquee|faculte|bourse|casino|cinema|forum'],
  ['tombe', 'cimetieres?|necropole|tombe|tombeau|catacombes'],
  ['pont', 'pont|viaduc|passerelle'],
  ['fontaine', 'fontaine|puits|thermes'],
  ['gare', 'gare|ferroviaire'],
  ['stade', 'stade|arenes|amphitheatre|velodrome|hippodrome|piscine'],
  ['bateau', 'port|vieux-port|bassins?|canal|ecluse|quai|nautique|radoub|lac|aquarium|station marine'],
  ['arbre', 'jardins?|parc|serres|foret|bois'],
  ['tour', 'tour|beffroi|fort|forteresse|citadelle|phare|chateau|donjon|remparts|porte|moulin|observatoire|aubette'],
  ['colonne', 'place|monument|obelisque|colonne|statue'],
  ['maison', 'hotel|maison|manoir|villa|immeuble|logis|ecole|lycee|college|hopital|clinique|caserne|usine|atelier'],
];
const MOTIFS = MOTS.map(([type, mots]) => [type, new RegExp(`(?<![a-z])(?:${mots})(?![a-z])`)] as const);

/** Le dessin d'un lieu, d'après le premier mot parlant de son nom. */
export function typeLieu(nom: string): TypeLieu {
  const simple = nom.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase();
  let trouve: { type: TypeLieu; place: number } | null = null;
  for (const [type, motif] of MOTIFS) {
    const place = simple.search(motif);
    if (place >= 0 && (!trouve || place < trouve.place)) trouve = { type, place };
  }
  return trouve?.type ?? 'maison';
}
