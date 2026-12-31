import AsyncStorage from '@react-native-async-storage/async-storage';
import * as Application from 'expo-application';
import { Platform } from 'react-native';
import { supabase } from './supabase';
import { LIEN_APP_STORE, LIEN_GOOGLE_PLAY } from './partage';
import { doitInviter, lireReport } from './versionApp';

const CLE_REPORT = 'anecto.mise-a-jour.report';

export interface Invitation {
  version: string;
  nouveaute: string | null;
}

export const LIEN_MAGASIN = Platform.OS === 'ios' ? LIEN_APP_STORE : LIEN_GOOGLE_PLAY;

/**
 * La nouvelle version à proposer, ou null. Hors ligne, avant la migration ou
 * sans version publiée dans ce magasin : null, et rien ne s'affiche.
 */
export async function chercherMiseAJour(): Promise<Invitation | null> {
  try {
    const { data, error } = await supabase
      .from('versions_app')
      .select('version, nouveaute')
      .eq('plateforme', Platform.OS)
      .maybeSingle<Invitation>();
    if (error || !data) return null;
    const report = lireReport(await AsyncStorage.getItem(CLE_REPORT));
    return doitInviter(Application.nativeApplicationVersion, data.version, report) ? data : null;
  } catch {
    return null;
  }
}

export async function reporterMiseAJour(version: string): Promise<void> {
  try {
    await AsyncStorage.setItem(CLE_REPORT, JSON.stringify({ version, le: Date.now() }));
  } catch {
    // Sans gravité : l'invitation reviendra à la prochaine ouverture.
  }
}
