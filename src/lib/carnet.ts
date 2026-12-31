import AsyncStorage from '@react-native-async-storage/async-storage';
import { CARNET_VIDE, lireCarnet, type Carnet } from './macarons';
import { supabase } from './supabase';

/** Un carnet par compte : un téléphone prêté ne mélange pas les macarons. */
async function cle(): Promise<string | null> {
  const { data } = await supabase.auth.getSession();
  return data.session ? `anecto.autour.carnet.${data.session.user.id}` : null;
}

/**
 * Le carnet dit où le lecteur est allé : il ne quitte pas le téléphone. Null :
 * illisible pour l'instant, à ne surtout pas remplacer par un carnet vide.
 */
export async function relireCarnet(): Promise<Carnet | null> {
  try {
    const k = await cle();
    return k ? lireCarnet(await AsyncStorage.getItem(k)) : CARNET_VIDE;
  } catch {
    return null;
  }
}

export async function garderCarnet(carnet: Carnet): Promise<void> {
  try {
    const k = await cle();
    if (k) await AsyncStorage.setItem(k, JSON.stringify(carnet));
  } catch (erreur) {
    // Le macaron reste à l'écran jusqu'à la fermeture de l'app.
    console.error(erreur);
  }
}
