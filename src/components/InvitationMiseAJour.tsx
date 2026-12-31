import React, { useCallback, useEffect, useRef, useState } from 'react';
import {
  Alert,
  AppState,
  BackHandler,
  Linking,
  ScrollView,
  StyleSheet,
  Text,
  TouchableOpacity,
  View,
} from 'react-native';
import { LIEN_MAGASIN, chercherMiseAJour, reporterMiseAJour, type Invitation } from '../lib/miseAJour';
import { noter } from '../lib/mesure';
import { t } from '../lib/textes';

/**
 * « Une nouvelle version est disponible », à la connexion et au retour dans
 * l'app. « Plus tard » la fait taire jusqu'au lendemain.
 *
 * Une vue posée sur l'écran, et pas un `Modal` : iOS n'affiche pas deux
 * fenêtres modales à la fois, et celle-ci peut arriver en même temps que
 * « Comment as-tu connu Anecto ? » ou la demande de notifications. Elle passe
 * alors dessous, et se découvre quand l'autre se ferme.
 */
export default function InvitationMiseAJour() {
  const [invitation, setInvitation] = useState<Invitation | null>(null);
  // Une mesure par version et par ouverture de l'app, pas une par retour.
  const mesuree = useRef<string | null>(null);

  const verifier = useCallback(async () => {
    const trouvee = await chercherMiseAJour();
    setInvitation(trouvee);
    if (trouvee && mesuree.current !== trouvee.version) {
      mesuree.current = trouvee.version;
      noter('maj_proposee', { version: trouvee.version });
    }
  }, []);

  useEffect(() => {
    void verifier();
    const abonnement = AppState.addEventListener('change', (etat) => {
      if (etat === 'active') void verifier();
    });
    return () => abonnement.remove();
  }, [verifier]);

  const plusTard = useCallback(() => {
    if (!invitation) return;
    noter('maj_plus_tard', { version: invitation.version });
    void reporterMiseAJour(invitation.version);
    setInvitation(null);
  }, [invitation]);

  // Le retour d'Android ferme l'invitation, pas l'app.
  useEffect(() => {
    if (!invitation) return;
    const abonnement = BackHandler.addEventListener('hardwareBackPress', () => {
      plusTard();
      return true;
    });
    return () => abonnement.remove();
  }, [invitation, plusTard]);

  if (!invitation) return null;

  async function ouvrirMagasin() {
    noter('maj_ouverte', { version: invitation!.version });
    try {
      // L'invitation reste : qui revient sans avoir mis à jour la retrouve.
      await Linking.openURL(LIEN_MAGASIN);
    } catch {
      Alert.alert(t('miseAJour.erreur'));
    }
  }

  return (
    <View style={styles.fond} accessibilityViewIsModal onAccessibilityEscape={plusTard}>
      <ScrollView style={styles.carte} contentContainerStyle={styles.contenu} bounces={false}>
        <Text style={styles.titre} accessibilityRole="header">
          {t('miseAJour.titre')}
        </Text>
        <Text style={styles.texte}>{invitation.nouveaute ?? t('miseAJour.texte')}</Text>
        <TouchableOpacity style={styles.oui} accessibilityRole="button" onPress={ouvrirMagasin}>
          <Text style={styles.ouiTexte}>{t('miseAJour.ouvrir')}</Text>
        </TouchableOpacity>
        <TouchableOpacity style={styles.non} accessibilityRole="button" onPress={plusTard}>
          <Text style={styles.nonTexte}>{t('miseAJour.plusTard')}</Text>
        </TouchableOpacity>
      </ScrollView>
    </View>
  );
}

const styles = StyleSheet.create({
  fond: {
    ...StyleSheet.absoluteFillObject,
    // Android range les vues par élévation : au-dessus des cartes et des onglets.
    zIndex: 10,
    elevation: 10,
    backgroundColor: 'rgba(0,0,0,0.45)',
    justifyContent: 'center',
    paddingHorizontal: 24,
    paddingVertical: 48,
  },
  carte: {
    flexGrow: 0,
    width: '100%',
    maxWidth: 420,
    alignSelf: 'center',
    borderRadius: 20,
    backgroundColor: '#fff',
  },
  contenu: { padding: 24, paddingBottom: 14 },
  titre: { fontSize: 22, lineHeight: 28, fontWeight: '800', color: '#1a1a1a', textAlign: 'center' },
  texte: { marginTop: 10, fontSize: 16, lineHeight: 23, color: '#4d4844', textAlign: 'center' },
  oui: {
    marginTop: 22,
    minHeight: 52,
    borderRadius: 12,
    backgroundColor: '#b3402f',
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: 16,
  },
  ouiTexte: { fontSize: 17, fontWeight: '700', color: '#fff' },
  non: { minHeight: 48, marginTop: 4, alignItems: 'center', justifyContent: 'center' },
  nonTexte: { fontSize: 16, fontWeight: '600', color: '#6a605b' },
});
