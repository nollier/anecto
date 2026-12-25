export type FeedbackType = 'adore' | 'incomplete' | 'propose';

/** Photo facultative d'une anecdote. Seul le statut `publiee` est montré. */
export interface PhotoAnecdote {
  url: string;
  largeur: number;
  hauteur: number;
  auteur: string;
  licence: string;
  url_source: string;
  texte_alternatif: string;
  statut: 'proposee' | 'a_verifier' | 'publiee' | 'rejetee';
  /**
   * Légende écrite à la main (« Vue d'époque, 1910 », « État actuel »).
   * Absente ou nulle : on n'affiche rien à la place.
   */
  legende?: string | null;
  /** epoque, actuel, ou inconnu. L'app ne déduit pas ce champ. */
  type_vue?: 'epoque' | 'actuel' | 'inconnu' | null;
}

/** Une ligne de suggestion renvoyée par l'autocomplétion Google Places. */
export interface CitySuggestion {
  placeId: string;
  name: string;
  secondary: string;
}

/**
 * Une ville qu'Anecto sait servir. Le catalogue se déduit des anecdotes
 * validées, il ne comporte donc jamais de ville vide — et n'expose aucun
 * compteur, la taille du stock restant hors de vue.
 */
export interface VilleCouverte {
  ville: string;
  place_id: string;
}

/** La ville résolue, telle qu'on la stocke sur le profil. */
export interface CityDetails {
  placeId: string;
  name: string;
  formattedAddress: string;
  latitude: number;
  longitude: number;
  countryCode: string | null;
}

export interface Profile {
  id: string;
  city: string;
  city_place_id: string | null;
  city_lat: number | null;
  city_lng: number | null;
  country_code: string | null;
  timezone: string | null;
  notification_hour: string; // format HH:mm:ss
  expo_push_token: string | null;
  /** Anecdote du jour par email. Actif au départ. */
  email_quotidien?: boolean;
  /** Faux : aucune notification, et la base refuse le jeton. Actif au départ. */
  push_quotidien?: boolean;
  /** Deuxième ville suivie (facultative). */
  ville2?: string | null;
  ville2_place_id?: string | null;
  created_at: string;
  updated_at: string;
}

export interface AnecdoteSource {
  url: string;
  titre: string;
  editeur: string;
}

export interface Anecdote {
  id: string;
  city: string;
  city_place_id: string | null;
  /** Étiquette courte : notification quotidienne et file de relecture. */
  title: string;
  /** Phrase d'accroche affichée en titre. Nul sur les anecdotes d'avant. */
  hook: string | null;
  body: string;
  period: string | null;
  source: string;
  source_url: string | null;
  sources: AnecdoteSource[] | null;
  confidence: 'haute' | 'moyenne' | 'faible' | null;
  verification_notes: string | null;
  generated_by: string | null;
  status: 'draft' | 'validated' | 'rejected';
  reuse_count: number;
  created_at: string;
  validated_at: string | null;
  /** « Vrai ou faux ? » montré avant le texte. Nul : pas de quiz. */
  quiz_affirmation?: string | null;
  quiz_reponse?: boolean | null;
  /** Jour de l'événement (AAAA-MM-JJ), quand il est connu avec certitude. */
  date_evenement?: string | null;
  /** Années écoulées, le jour anniversaire seulement. Calculé à l'envoi. */
  anniversaire?: number | null;
  /**
   * Image publiée, ou null. Absente tant que la migration n'est pas appliquée
   * ou qu'aucune photo n'a été retenue : l'écran n'affiche alors rien de plus.
   */
  image?: PhotoAnecdote | null;
}

/** Scores du quiz, calculés en base depuis `quiz_reponses`. */
export interface ScoresQuiz {
  repondus: number;
  bonnes: number;
  serie: number;
  record: number;
}

/**
 * Série et carnet, calculés à la volée depuis l'historique de lecture.
 * Rien n'est stocké : ces chiffres se déduisent tous de `user_anecdote_history`.
 */
export interface Statistiques {
  /**
   * Jours consécutifs où l'anecdote a été lue le jour même de son envoi.
   * Reste vivante si la dernière lecture date d'hier — la journée en cours
   * est une occasion de la poursuivre, pas une rupture déjà consommée. Un jour
   * manqué par semaine est pardonné (joker) : il relie, il n'allonge pas.
   */
  serie: number;
  record: number;
  /** Anecdotes distinctes réellement ouvertes, toutes villes confondues. */
  total_lues: number;
  ville: string | null;
  lues_ville: number;
  total_ville: number;
  /** Reçues et jamais ouvertes, journée en cours exclue : le retard. */
  non_lues: number;
  /** Lues après leur jour d'envoi. Ne répare pas la série, complète le carnet. */
  rattrapees: number;
  /** Le joker couvrirait un prochain jour manqué. Absent avant sa migration. */
  joker_disponible?: boolean;
  /** Dernier jour pardonné de la série en cours (AAAA-MM-JJ). */
  joker_jour?: string | null;
  /** Premier jour de nouveau couvert, quand le joker a servi. */
  joker_retour?: string | null;
  /** Hier est manqué : lire aujourd'hui sauve la série. */
  joker_en_jeu?: boolean;
}

export interface HistoryEntry {
  id: string;
  user_id: string;
  anecdote_id: string;
  sent_at: string;
  /** Jour d'envoi dans le fuseau du lecteur, au format AAAA-MM-JJ. */
  sent_on: string | null;
  /** Null tant que l'anecdote n'a pas été ouverte. */
  read_at: string | null;
  anecdote?: Anecdote;
}

/** Une commune à moins de 30 km de la ville du lecteur. */
export interface Voisine {
  place_id: string;
  ville: string;
  distance_km: number;
}

/**
 * Ce que l'app sait des villes voisines du lecteur : son accord (nul tant
 * qu'il n'a pas été demandé), ce qu'il lui reste à lire chez lui, et les
 * voisines, de la plus proche à la plus lointaine.
 */
export interface Voisinage {
  place_id: string | null;
  ville: string | null;
  accepte: boolean | null;
  restantes: number;
  voisines: Voisine[];
}
