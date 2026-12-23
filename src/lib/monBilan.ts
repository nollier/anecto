import AsyncStorage from '@react-native-async-storage/async-storage';
import { supabase } from './supabase';
import { anneeDuBilan, bilanMontrable, phraseBilan, type Bilan } from './bilan';
import { LIEN_APP_STORE, lienGooglePlay, partagerMessage } from './partage';
import { monCodeParrainage } from './parrainage';
import { nouveautesOuvertes } from './ouverture';

export type BilanMontrable = Bilan & { ville: string };

/** Le bilan à montrer aujourd'hui. Null hors saison, sans demander à la base. */
export async function chargerBilan(): Promise<BilanMontrable | null> {
  const annee = anneeDuBilan(new Date());
  if (!annee || !nouveautesOuvertes()) return null;
  const { data, error } = await supabase.rpc('mon_bilan', { p_annee: annee });
  // Base pas encore migrée, ou réseau coupé : pas de bilan, rien d'autre.
  if (error) {
    console.warn('Bilan indisponible', error.message);
    return null;
  }
  const bilan = (data as Bilan[] | null)?.[0];
  return bilanMontrable(bilan) ? bilan : null;
}

const cleVu = (annee: number) => `anecto.bilan.vu.${annee}`;

/** L'accueil ne l'annonce qu'une fois. L'Historique le garde toute la période. */
export async function bilanDejaVu(annee: number): Promise<boolean> {
  try {
    return !!(await AsyncStorage.getItem(cleVu(annee)));
  } catch {
    return false;
  }
}

export async function marquerBilanVu(annee: number): Promise<void> {
  try {
    await AsyncStorage.setItem(cleVu(annee), '1');
  } catch {
    // Sans stockage, la carte reviendra à la prochaine ouverture.
  }
}

export async function envoyerBilan(bilan: BilanMontrable): Promise<void> {
  const code = await monCodeParrainage();
  const message = [
    phraseBilan(bilan),
    `📱 App Store : ${LIEN_APP_STORE}`,
    `🤖 Google Play : ${lienGooglePlay('bilan', code)}`,
  ].join('\n');
  await partagerMessage(message, 'bilan', { forme: 'texte', annee: bilan.annee });
}
