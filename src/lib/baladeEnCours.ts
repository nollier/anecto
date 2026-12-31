import AsyncStorage from '@react-native-async-storage/async-storage';
import { lireBalade, type BaladeEnCours } from './autour';

const CLE = 'anecto.autour.balade';

/**
 * La balade commencée. Le téléphone peut fermer Anecto pendant que le lecteur
 * suit le plan : il la retrouve en revenant. Elle ne quitte pas le téléphone.
 */
export async function relireBalade(): Promise<BaladeEnCours | null> {
  try {
    return lireBalade(await AsyncStorage.getItem(CLE), Date.now());
  } catch {
    return null;
  }
}

export async function garderBalade(balade: BaladeEnCours | null): Promise<void> {
  try {
    if (balade) await AsyncStorage.setItem(CLE, JSON.stringify(balade));
    else await AsyncStorage.removeItem(CLE);
  } catch {
    // Sans gravité : la balade continue tant que l'app reste ouverte.
  }
}
