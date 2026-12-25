import React, { useEffect, useState } from 'react';
import {
  ActivityIndicator,
  Alert,
  Linking,
  Modal,
  ScrollView,
  StyleSheet,
  Text,
  TouchableOpacity,
  View,
} from 'react-native';
import { activerNotifications, etatPermission } from '../lib/notifications';
import { noterAffichage, noterRefus } from '../lib/demandeNotifications';
import { creneauxProposes, libelleHeure } from '../lib/creneauxNotif';
import { chargerReglageEnvoi, choisirEmailSeul, enregistrerHeure } from '../lib/reglageEnvoi';
import { noter } from '../lib/mesure';
import { t } from '../lib/textes';

type Props = {
  userId: string;
  ville: string | null;
  onFerme: () => void;
};

/**
 * demandable : la fenêtre du système peut encore s'afficher.
 * reglages   : refus antérieur, seuls les réglages du téléphone restent.
 * email      : la notification vient d'être refusée, et l'email est coupé : on
 *              le propose.
 * confirme   : l'histoire arrivera par email. Dit dans la carte, pas dans une alerte :
 *              sur iOS, une alerte lancée pendant la fermeture d'une fenêtre
 *              modale peut ne jamais s'afficher.
 */
type Etat = 'demandable' | 'reglages' | 'email' | 'confirme';

/** L'heure par défaut des nouveaux comptes, si le profil est illisible. */
const HEURE_PAR_DEFAUT = '21:00';

/**
 * L'écran qui précède la demande système de notifications.
 *
 * La fenêtre du système ne s'affiche qu'une fois sur iOS : un refus réflexe à
 * l'ouverture, avant même d'avoir lu une anecdote, coupe les notifications
 * pour de bon. On demande donc d'abord un moment, après une première lecture,
 * quand le lecteur sait ce qu'il recevrait.
 *
 * L'heure affichée est la vraie : celle du profil est présélectionnée, et le
 * choix est enregistré avant la demande système. Qui refuse la notification
 * garde un canal, l'email, s'il le veut.
 */
export default function DemandeNotifications({ userId, ville, onFerme }: Props) {
  const [etat, setEtat] = useState<Etat | null>(null);
  const [enCours, setEnCours] = useState(false);
  const [heureProfil, setHeureProfil] = useState<string | null>(null);
  const [heure, setHeure] = useState(HEURE_PAR_DEFAUT);
  // Null : l'email n'est pas proposé. Il est actif au départ.
  const [parEmail, setParEmail] = useState<boolean | null>(null);

  useEffect(() => {
    let actif = true;
    (async () => {
      const [permission, reglage] = await Promise.all([
        etatPermission(),
        chargerReglageEnvoi(userId).catch(() => ({ heure: null, parEmail: null, parPush: null })),
      ]);
      if (!actif) return;
      setHeureProfil(reglage.heure);
      setHeure(reglage.heure ?? HEURE_PAR_DEFAUT);
      setParEmail(reglage.parEmail);
      setEtat(permission === 'reglages' ? 'reglages' : 'demandable');
      noterAffichage(userId);
      noter('demande_notif_affichee', {
        reglages: permission === 'reglages',
        heure: reglage.heure,
        version: 2,
      });
    })();
    return () => {
      actif = false;
    };
  }, [userId]);

  /** Vrai si le profil porte bien l'heure choisie. Sinon l'écran reste ouvert. */
  async function garderHeure(): Promise<boolean> {
    if (heure === heureProfil) return true;
    try {
      await enregistrerHeure(userId, heure);
      setHeureProfil(heure);
      return true;
    } catch {
      Alert.alert(t('demandeNotif.erreur'));
      return false;
    }
  }

  async function accepter() {
    setEnCours(true);
    if (!(await garderHeure())) {
      setEnCours(false);
      return;
    }
    if (etat === 'reglages') {
      Linking.openSettings();
      onFerme();
      return;
    }
    const ok = await activerNotifications();
    setEnCours(false);
    if (ok) {
      noter('demande_notif_acceptee', { heure });
      onFerme();
      return;
    }
    noter('demande_notif_refusee', { via: 'systeme' });
    noterRefus(userId);
    if (parEmail === null) onFerme();
    else setEtat(parEmail ? 'confirme' : 'email');
  }

  async function accepterEmail() {
    const via = etat === 'email' ? 'apres_refus' : 'ecran';
    setEnCours(true);
    try {
      await choisirEmailSeul(userId, heure);
    } catch {
      setEnCours(false);
      Alert.alert(t('demandeNotif.erreur'));
      return;
    }
    noter('demande_notif_email', { via, heure });
    setEnCours(false);
    setEtat('confirme');
  }

  function refuser() {
    if (enCours) return;
    // Email choisi, ou refus système déjà noté : on ferme seulement.
    if (etat !== 'email' && etat !== 'confirme') {
      noter('demande_notif_refusee', { via: 'ecran' });
      noterRefus(userId);
    }
    onFerme();
  }

  const heureLisible = libelleHeure(heure);

  return (
    <Modal visible animationType="slide" transparent onRequestClose={refuser}>
      <View style={styles.fond}>
        <View style={styles.carte}>
          {etat === null ? (
            <ActivityIndicator size="large" style={styles.attente} />
          ) : etat === 'confirme' ? (
            <View style={styles.contenu}>
              <Text style={styles.titre}>{t('demandeNotif.emailTitre')}</Text>
              <Text style={styles.texte}>
                {t('demandeNotif.emailConfirme', { heure: heureLisible })}
              </Text>
              <TouchableOpacity style={styles.oui} accessibilityRole="button" onPress={onFerme}>
                <Text style={styles.ouiTexte}>{t('demandeNotif.fermer')}</Text>
              </TouchableOpacity>
            </View>
          ) : (
            <ScrollView contentContainerStyle={styles.contenu} bounces={false}>
              {etat === 'email' ? (
                <>
                  <Text style={styles.titre}>{t('demandeNotif.titreEmail')}</Text>
                  <Text style={styles.texte}>
                    {t('demandeNotif.texteEmail', { heure: heureLisible })}
                  </Text>
                </>
              ) : (
                <>
                  <Text style={styles.titre}>
                    {ville ? t('demandeNotif.titre', { ville }) : t('demandeNotif.titreSansVille')}
                  </Text>
                  <Text style={styles.texte}>{t('demandeNotif.texte')}</Text>
                  <View style={styles.creneaux} accessibilityRole="radiogroup">
                    {creneauxProposes(heureProfil).map((c) => {
                      const choisi = c.heure === heure;
                      return (
                        <TouchableOpacity
                          key={c.heure}
                          style={[styles.creneau, choisi && styles.creneauChoisi]}
                          accessibilityRole="radio"
                          accessibilityState={{ checked: choisi }}
                          onPress={() => setHeure(c.heure)}
                          disabled={enCours}
                        >
                          <Text style={[styles.creneauTexte, choisi && styles.creneauTexteChoisi]}>
                            {t(`demandeNotif.${c.cle}`)}
                          </Text>
                          <Text style={[styles.creneauHeure, choisi && styles.creneauTexteChoisi]}>
                            {libelleHeure(c.heure)}
                          </Text>
                        </TouchableOpacity>
                      );
                    })}
                  </View>
                  {etat === 'reglages' && (
                    <Text style={styles.aide}>{t('demandeNotif.aideReglages')}</Text>
                  )}
                </>
              )}

              {enCours ? (
                <ActivityIndicator size="large" style={styles.attente} />
              ) : (
                <>
                  <TouchableOpacity
                    style={styles.oui}
                    accessibilityRole="button"
                    onPress={etat === 'email' ? accepterEmail : accepter}
                  >
                    <Text style={styles.ouiTexte}>
                      {etat === 'reglages'
                        ? t('demandeNotif.reglages')
                        : t(etat === 'email' ? 'demandeNotif.ouiEmail' : 'demandeNotif.oui', {
                            heure: heureLisible,
                          })}
                    </Text>
                  </TouchableOpacity>
                  {etat !== 'email' && parEmail !== null && (
                    <TouchableOpacity
                      style={styles.lien}
                      accessibilityRole="button"
                      onPress={accepterEmail}
                    >
                      <Text style={styles.lienFort}>{t('demandeNotif.email')}</Text>
                    </TouchableOpacity>
                  )}
                  <TouchableOpacity style={styles.lien} accessibilityRole="button" onPress={refuser}>
                    <Text style={styles.lienTexte}>
                      {t(etat === 'email' ? 'demandeNotif.nonEmail' : 'demandeNotif.non')}
                    </Text>
                  </TouchableOpacity>
                </>
              )}
            </ScrollView>
          )}
        </View>
      </View>
    </Modal>
  );
}

const styles = StyleSheet.create({
  fond: { flex: 1, backgroundColor: 'rgba(0,0,0,0.45)', justifyContent: 'flex-end' },
  carte: {
    backgroundColor: '#fff',
    borderTopLeftRadius: 20,
    borderTopRightRadius: 20,
    // En très gros caractères, la carte défile au lieu de cacher ses boutons.
    maxHeight: '92%',
  },
  contenu: { padding: 24, paddingBottom: 32 },
  titre: { fontSize: 22, lineHeight: 28, fontWeight: '700', color: '#1a1a1a' },
  texte: { fontSize: 16, lineHeight: 23, color: '#555', marginTop: 6 },
  creneaux: { marginTop: 20, gap: 10 },
  creneau: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    gap: 12,
    borderWidth: 1.5,
    borderColor: '#ddd',
    borderRadius: 12,
    paddingVertical: 15,
    paddingHorizontal: 16,
  },
  creneauChoisi: { borderColor: '#b3402f', backgroundColor: '#fbeeeb' },
  creneauTexte: { flexShrink: 1, fontSize: 17, color: '#333' },
  creneauHeure: { fontSize: 17, color: '#333' },
  creneauTexteChoisi: { color: '#1a1a1a', fontWeight: '700' },
  aide: { fontSize: 15, lineHeight: 22, color: '#666', marginTop: 16 },
  attente: { marginVertical: 40 },
  oui: {
    backgroundColor: '#b3402f',
    paddingVertical: 18,
    borderRadius: 12,
    alignItems: 'center',
    marginTop: 24,
  },
  ouiTexte: { color: '#fff', fontSize: 18, fontWeight: '700', textAlign: 'center' },
  lien: { alignItems: 'center', paddingVertical: 13, marginTop: 4 },
  lienFort: { color: '#b3402f', fontSize: 17, fontWeight: '700' },
  lienTexte: { color: '#666', fontSize: 17 },
});
