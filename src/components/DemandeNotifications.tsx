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
import { Ionicons } from '@expo/vector-icons';
import { activerNotifications, etatPermission } from '../lib/notifications';
import { noterAffichage, noterRefus } from '../lib/demandeNotifications';
import { creneauxProposes, libelleHeure } from '../lib/creneauxNotif';
import { chargerReglageEnvoi, choisirEmailSeul, enregistrerEnvoi } from '../lib/reglageEnvoi';
import { noter } from '../lib/mesure';
import { t } from '../lib/textes';
import CanalEnvoi from './CanalEnvoi';
import ChoixHeure from './ChoixHeure';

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
 * choix est enregistré avant la demande système. Elle vaut pour les deux
 * canaux, notification et email, qui se choisissent ici aussi. Qui refuse la
 * notification garde l'email, s'il le veut.
 */
export default function DemandeNotifications({ userId, ville, onFerme }: Props) {
  const [etat, setEtat] = useState<Etat | null>(null);
  const [enCours, setEnCours] = useState(false);
  const [heureProfil, setHeureProfil] = useState<string | null>(null);
  const [heure, setHeure] = useState(HEURE_PAR_DEFAUT);
  const [roueOuverte, setRoueOuverte] = useState(false);
  // Null : la base ne propose pas ce canal. Les deux sont actifs au départ.
  const [parEmail, setParEmail] = useState<boolean | null>(null);
  const [parPush, setParPush] = useState<boolean | null>(null);
  const veutPush = parPush !== false;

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
      setParPush(reglage.parPush);
      setEtat(permission === 'reglages' ? 'reglages' : 'demandable');
      noterAffichage(userId);
      noter('demande_notif_affichee', {
        reglages: permission === 'reglages',
        heure: reglage.heure,
        version: 3,
      });
    })();
    return () => {
      actif = false;
    };
  }, [userId]);

  /** Vrai si le profil porte bien l'heure et les canaux choisis. Sinon l'écran reste ouvert. */
  async function garderChoix(): Promise<boolean> {
    try {
      await enregistrerEnvoi(userId, { heure, parEmail, parPush });
      return true;
    } catch {
      Alert.alert(t('demandeNotif.erreur'));
      return false;
    }
  }

  async function accepter() {
    setEnCours(true);
    if (!(await garderChoix())) {
      setEnCours(false);
      return;
    }
    if (!veutPush) {
      setEnCours(false);
      if (parEmail) {
        noter('demande_notif_email', { via: 'ecran', heure });
        setEtat('confirme');
        return;
      }
      noter('demande_notif_refusee', { via: 'ecran' });
      noterRefus(userId);
      onFerme();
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

  /** Après un refus du système, qui n'avait gardé aucun canal. */
  async function accepterEmail() {
    setEnCours(true);
    try {
      await choisirEmailSeul(userId, heure);
    } catch {
      setEnCours(false);
      Alert.alert(t('demandeNotif.erreur'));
      return;
    }
    noter('demande_notif_email', { via: 'apres_refus', heure });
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

  function choisirHeure(h: string) {
    setHeure(h);
    setRoueOuverte(false);
  }

  const heureLisible = libelleHeure(heure);
  const creneaux = creneauxProposes(heureProfil);
  const autreHeure = !creneaux.some((c) => c.heure === heure);
  const bouton =
    etat === 'email'
      ? t('demandeNotif.ouiEmail', { heure: heureLisible })
      : !veutPush
        ? parEmail
          ? t('demandeNotif.ouiEmailSeul', { heure: heureLisible })
          : t('demandeNotif.ouiRien')
        : etat === 'reglages'
          ? t('demandeNotif.reglages')
          : t('demandeNotif.oui', { heure: heureLisible });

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
                  <View style={styles.creneaux} accessibilityRole="radiogroup">
                    {creneaux.map((c) => {
                      const choisi = c.heure === heure;
                      return (
                        <TouchableOpacity
                          key={c.heure}
                          style={[styles.creneau, choisi && styles.creneauChoisi]}
                          accessibilityRole="radio"
                          accessibilityState={{ checked: choisi }}
                          onPress={() => choisirHeure(c.heure)}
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
                    <TouchableOpacity
                      style={[styles.creneau, autreHeure && styles.creneauChoisi]}
                      accessibilityRole="button"
                      accessibilityState={{ selected: autreHeure, expanded: roueOuverte }}
                      onPress={() => setRoueOuverte((o) => !o)}
                      disabled={enCours}
                    >
                      <Text style={[styles.creneauTexte, autreHeure && styles.creneauTexteChoisi]}>
                        {t(autreHeure ? 'demandeNotif.monHeure' : 'demandeNotif.autre')}
                      </Text>
                      {autreHeure ? (
                        <Text style={[styles.creneauHeure, styles.creneauTexteChoisi]}>{heureLisible}</Text>
                      ) : (
                        <Ionicons name="time-outline" size={22} color="#b3402f" />
                      )}
                    </TouchableOpacity>
                  </View>
                  {roueOuverte && (
                    <ChoixHeure heure={heure} onChange={setHeure} onFerme={() => setRoueOuverte(false)} />
                  )}
                  {(parPush !== null || parEmail !== null) && (
                    <View style={styles.canaux}>
                      {parPush !== null && (
                        <CanalEnvoi
                          canal="push"
                          texte={t('demandeNotif.canalPush')}
                          actif={parPush}
                          onChange={setParPush}
                          disabled={enCours}
                        />
                      )}
                      {parEmail !== null && (
                        <CanalEnvoi
                          canal="email"
                          texte={t('demandeNotif.canalEmail')}
                          actif={parEmail}
                          onChange={setParEmail}
                          disabled={enCours}
                        />
                      )}
                    </View>
                  )}
                  {etat === 'reglages' && veutPush && (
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
                    <Text style={styles.ouiTexte}>{bouton}</Text>
                  </TouchableOpacity>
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
  titre: { fontSize: 24, lineHeight: 30, fontWeight: '800', color: '#1a1a1a' },
  texte: { fontSize: 16, lineHeight: 23, color: '#555', marginTop: 6 },
  creneaux: { marginTop: 20, gap: 10 },
  creneau: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    gap: 12,
    borderWidth: 1.5,
    borderColor: '#e6e1db',
    borderRadius: 14,
    paddingVertical: 15,
    paddingHorizontal: 16,
  },
  creneauChoisi: { borderColor: '#b3402f', backgroundColor: '#fbeeeb' },
  creneauTexte: { flexShrink: 1, fontSize: 17, color: '#333' },
  creneauHeure: { fontSize: 17, color: '#333' },
  creneauTexteChoisi: { color: '#1a1a1a', fontWeight: '700' },
  canaux: { marginTop: 18, paddingTop: 8, borderTopWidth: 1, borderTopColor: '#e6e1db' },
  aide: { fontSize: 15, lineHeight: 22, color: '#666', marginTop: 16 },
  attente: { marginVertical: 40 },
  oui: {
    backgroundColor: '#b3402f',
    paddingVertical: 17,
    paddingHorizontal: 16,
    borderRadius: 14,
    alignItems: 'center',
    marginTop: 20,
  },
  ouiTexte: { color: '#fff', fontSize: 18, fontWeight: '700', textAlign: 'center' },
  lien: { alignItems: 'center', paddingVertical: 13, marginTop: 4 },
  lienTexte: { color: '#666', fontSize: 17 },
});
