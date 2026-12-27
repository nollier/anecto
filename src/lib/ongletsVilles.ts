import type { VilleDuChoix } from './choixDemain';

/**
 * Les onglets des deux villes, en haut de l'accueil.
 *
 * Sans import à l'exécution : testé sous Node.
 */
export type StatutOnglet =
  /** L'histoire affichée. */
  | 'jour'
  | 'aLire'
  | 'lue'
  /** Plus rien de neuf dans cette ville aujourd'hui. */
  | 'vide';

export interface OngletVille {
  cle: VilleDuChoix;
  ville: string;
  statut: StatutOnglet;
}

export function ongletsDuJour(etat: {
  affichee: VilleDuChoix;
  /** Null : plus rien à lire dans la ville principale. */
  principale: { lue: boolean } | null;
  villePrincipale: string;
  ville2: { ville: string; lue: boolean };
}): OngletVille[] {
  const statut = (cle: VilleDuChoix, histoire: { lue: boolean } | null): StatutOnglet => {
    if (!histoire) return 'vide';
    if (cle === etat.affichee) return 'jour';
    return histoire.lue ? 'lue' : 'aLire';
  };
  return [
    { cle: 'principale', ville: etat.villePrincipale, statut: statut('principale', etat.principale) },
    { cle: 'ville2', ville: etat.ville2.ville, statut: statut('ville2', etat.ville2) },
  ];
}

/** « à Bordeaux », mais « au Mont-Saint-Michel » et « aux Sables-d'Olonne ». */
export function aLaVille(ville: string): string {
  if (/^Le\s/.test(ville)) return `au ${ville.slice(3)}`;
  if (/^Les\s/.test(ville)) return `aux ${ville.slice(4)}`;
  return `à ${ville}`;
}

/** « de Bordeaux », mais « d'Arles », « du Mont-Saint-Michel » et « des Sables-d'Olonne ». */
export function deLaVille(ville: string): string {
  if (/^Le\s/.test(ville)) return `du ${ville.slice(3)}`;
  if (/^Les\s/.test(ville)) return `des ${ville.slice(4)}`;
  // Devant un h, l'élision dépend du nom : on garde « de ».
  return /^[AEIOUYÀÂÄÉÈÊËÎÏÔÖÙÛÜŒ]/i.test(ville) ? `d'${ville}` : `de ${ville}`;
}
