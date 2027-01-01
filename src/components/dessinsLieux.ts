import type { ImageSourcePropType } from 'react-native';
import type { TypeLieu } from '../lib/macarons';

/** Dessinés par scripts/dessiner-lieux.mjs. */
type Dessins = Record<TypeLieu, ImageSourcePropType>;

export const MACARONS: Dessins = {
  tour: require('../../assets/lieux/macaron-tour.png'),
  cloche: require('../../assets/lieux/macaron-cloche.png'),
  colonne: require('../../assets/lieux/macaron-colonne.png'),
  theatre: require('../../assets/lieux/macaron-theatre.png'),
  eglise: require('../../assets/lieux/macaron-eglise.png'),
  pont: require('../../assets/lieux/macaron-pont.png'),
  fontaine: require('../../assets/lieux/macaron-fontaine.png'),
  maison: require('../../assets/lieux/macaron-maison.png'),
  tombe: require('../../assets/lieux/macaron-tombe.png'),
  gare: require('../../assets/lieux/macaron-gare.png'),
  stade: require('../../assets/lieux/macaron-stade.png'),
  bateau: require('../../assets/lieux/macaron-bateau.png'),
  arbre: require('../../assets/lieux/macaron-arbre.png'),
};

/** Pas encore gagnés. */
export const MACARONS_VIDES: Dessins = {
  tour: require('../../assets/lieux/macaron-tour-vide.png'),
  cloche: require('../../assets/lieux/macaron-cloche-vide.png'),
  colonne: require('../../assets/lieux/macaron-colonne-vide.png'),
  theatre: require('../../assets/lieux/macaron-theatre-vide.png'),
  eglise: require('../../assets/lieux/macaron-eglise-vide.png'),
  pont: require('../../assets/lieux/macaron-pont-vide.png'),
  fontaine: require('../../assets/lieux/macaron-fontaine-vide.png'),
  maison: require('../../assets/lieux/macaron-maison-vide.png'),
  tombe: require('../../assets/lieux/macaron-tombe-vide.png'),
  gare: require('../../assets/lieux/macaron-gare-vide.png'),
  stade: require('../../assets/lieux/macaron-stade-vide.png'),
  bateau: require('../../assets/lieux/macaron-bateau-vide.png'),
  arbre: require('../../assets/lieux/macaron-arbre-vide.png'),
};

export const MACARON_BALADE: ImageSourcePropType = require('../../assets/lieux/macaron-balade.png');
export const MACARON_BALADE_VIDE: ImageSourcePropType = require('../../assets/lieux/macaron-balade-vide.png');

export type EtatLieu = 'decouvrir' | 'portee' | 'gagne';

/** Les épingles de la carte, par type de lieu et état. */
export const EPINGLES: Record<`${TypeLieu}-${EtatLieu}`, number> = {
  'tour-decouvrir': require('../../assets/lieux/tour-decouvrir.png'),
  'tour-portee': require('../../assets/lieux/tour-portee.png'),
  'tour-gagne': require('../../assets/lieux/tour-gagne.png'),
  'cloche-decouvrir': require('../../assets/lieux/cloche-decouvrir.png'),
  'cloche-portee': require('../../assets/lieux/cloche-portee.png'),
  'cloche-gagne': require('../../assets/lieux/cloche-gagne.png'),
  'colonne-decouvrir': require('../../assets/lieux/colonne-decouvrir.png'),
  'colonne-portee': require('../../assets/lieux/colonne-portee.png'),
  'colonne-gagne': require('../../assets/lieux/colonne-gagne.png'),
  'theatre-decouvrir': require('../../assets/lieux/theatre-decouvrir.png'),
  'theatre-portee': require('../../assets/lieux/theatre-portee.png'),
  'theatre-gagne': require('../../assets/lieux/theatre-gagne.png'),
  'eglise-decouvrir': require('../../assets/lieux/eglise-decouvrir.png'),
  'eglise-portee': require('../../assets/lieux/eglise-portee.png'),
  'eglise-gagne': require('../../assets/lieux/eglise-gagne.png'),
  'pont-decouvrir': require('../../assets/lieux/pont-decouvrir.png'),
  'pont-portee': require('../../assets/lieux/pont-portee.png'),
  'pont-gagne': require('../../assets/lieux/pont-gagne.png'),
  'fontaine-decouvrir': require('../../assets/lieux/fontaine-decouvrir.png'),
  'fontaine-portee': require('../../assets/lieux/fontaine-portee.png'),
  'fontaine-gagne': require('../../assets/lieux/fontaine-gagne.png'),
  'maison-decouvrir': require('../../assets/lieux/maison-decouvrir.png'),
  'maison-portee': require('../../assets/lieux/maison-portee.png'),
  'maison-gagne': require('../../assets/lieux/maison-gagne.png'),
  'tombe-decouvrir': require('../../assets/lieux/tombe-decouvrir.png'),
  'tombe-portee': require('../../assets/lieux/tombe-portee.png'),
  'tombe-gagne': require('../../assets/lieux/tombe-gagne.png'),
  'gare-decouvrir': require('../../assets/lieux/gare-decouvrir.png'),
  'gare-portee': require('../../assets/lieux/gare-portee.png'),
  'gare-gagne': require('../../assets/lieux/gare-gagne.png'),
  'stade-decouvrir': require('../../assets/lieux/stade-decouvrir.png'),
  'stade-portee': require('../../assets/lieux/stade-portee.png'),
  'stade-gagne': require('../../assets/lieux/stade-gagne.png'),
  'bateau-decouvrir': require('../../assets/lieux/bateau-decouvrir.png'),
  'bateau-portee': require('../../assets/lieux/bateau-portee.png'),
  'bateau-gagne': require('../../assets/lieux/bateau-gagne.png'),
  'arbre-decouvrir': require('../../assets/lieux/arbre-decouvrir.png'),
  'arbre-portee': require('../../assets/lieux/arbre-portee.png'),
  'arbre-gagne': require('../../assets/lieux/arbre-gagne.png'),
};
