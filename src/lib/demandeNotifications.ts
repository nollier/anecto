import AsyncStorage from '@react-native-async-storage/async-storage';
import * as Device from 'expo-device';
import { supabase } from './supabase';
import { etatPermission, syncPushToken } from './notifications';
import { MAX_AFFICHAGES, SuiviDemande, reprendreSuivi } from './creneauxNotif';
import { chargerReglageEnvoi } from './reglageEnvoi';
import { nouveautesOuvertes } from './ouverture';

const DELAI_APRES_REFUS_MS = 7 * 24 * 60 * 60 * 1000;

const VIDE: SuiviDemande = { affichages: 0, dernierRefus: null };

// `v2` : l'écran avec choix de l'heure et email. L'ancienne clé est lue une
// fois, pour reprendre le suivi là où il en était.
const cle = (userId: string) => `anecto.demande-notif.v2.${userId}`;
const ancienneCle = (userId: string) => `anecto.demande-notif.${userId}`;

async function lireSuivi(userId: string): Promise<SuiviDemande> {
  try {
    const brut = await AsyncStorage.getItem(cle(userId));
    if (brut) return { ...VIDE, ...JSON.parse(brut) };
    const ancien = await AsyncStorage.getItem(ancienneCle(userId));
    if (ancien) return reprendreSuivi({ ...VIDE, ...JSON.parse(ancien) });
  } catch {
    // Illisible : on repart de zéro plutôt que de bloquer.
  }
  return { ...VIDE };
}

async function ecrireSuivi(userId: string, suivi: SuiviDemande): Promise<void> {
  try {
    await AsyncStorage.setItem(cle(userId), JSON.stringify(suivi));
  } catch {
    // Sans stockage, on reproposera peut-être : sans gravité.
  }
}

/**
 * Faut-il proposer les notifications, maintenant qu'une lecture complète
 * vient de se terminer ?
 *
 * Non si un jeton est déjà en base, si la permission est déjà accordée (on
 * enregistre alors le jeton sans rien demander), si le lecteur a coupé les
 * notifications (dans les Réglages, ou en préférant l'email), après deux
 * propositions, ou moins de sept jours après un refus.
 */
export async function doitProposerNotifications(userId: string): Promise<boolean> {
  if (!Device.isDevice) return false;

  if ((await etatPermission()) === 'accordee') {
    await syncPushToken();
    return false;
  }

  const { data: profil } = await supabase
    .from('profiles')
    .select('expo_push_token')
    .eq('id', userId)
    .maybeSingle();
  if (profil?.expo_push_token) return false;
  // Le nouvel écran attend l'ouverture : proposé dès la prochaine lecture.
  if (!nouveautesOuvertes()) return false;

  const suivi = await lireSuivi(userId);
  if (suivi.affichages >= MAX_AFFICHAGES) return false;
  if (suivi.dernierRefus && Date.now() - suivi.dernierRefus < DELAI_APRES_REFUS_MS) return false;

  return (await chargerReglageEnvoi(userId)).parPush !== false;
}

export async function noterAffichage(userId: string): Promise<void> {
  const suivi = await lireSuivi(userId);
  await ecrireSuivi(userId, { ...suivi, affichages: suivi.affichages + 1 });
}

export async function noterRefus(userId: string): Promise<void> {
  const suivi = await lireSuivi(userId);
  await ecrireSuivi(userId, { ...suivi, dernierRefus: Date.now() });
}
