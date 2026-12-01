import { Dimensions, PixelRatio, Platform } from 'react-native';
import AsyncStorage from '@react-native-async-storage/async-storage';
import * as Application from 'expo-application';
import * as Device from 'expo-device';
import { CLE_TAILLE_LECTURE } from './tailleLecture';

export type Appareil = {
  plateforme: string;
  marque: string | null;
  modele: string | null;
  os: string | null;
  version_os: string | null;
  echelle_police: number;
  largeur: number;
  hauteur: number;
  palier_lecture: string | null;
  version_app: string | null;
  build: string | null;
};

/**
 * Ce qu'il faut pour reproduire un problème d'affichage signalé dans un
 * retour. Ne bloque jamais l'envoi : en cas d'échec, le retour part sans.
 */
export async function decrireAppareil(): Promise<Appareil | null> {
  try {
    const { width, height } = Dimensions.get('window');
    let palier: string | null = null;
    try {
      palier = await AsyncStorage.getItem(CLE_TAILLE_LECTURE);
    } catch {
      // Le palier est un plus, pas une condition.
    }
    return {
      plateforme: Platform.OS,
      marque: Device.brand,
      modele: Device.modelName,
      os: Device.osName,
      version_os: Device.osVersion,
      echelle_police: PixelRatio.getFontScale(),
      largeur: Math.round(width),
      hauteur: Math.round(height),
      palier_lecture: palier,
      version_app: Application.nativeApplicationVersion,
      build: Application.nativeBuildVersion,
    };
  } catch {
    return null;
  }
}
