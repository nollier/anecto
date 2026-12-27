import React, { useCallback, useEffect, useRef, useState } from 'react';
import {
  AppState,
  View,
  Text,
  StyleSheet,
  TouchableOpacity,
  Alert,
  ScrollView,
  Linking,
  Switch,
} from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import * as Application from 'expo-application';
import * as Updates from 'expo-updates';
import { useFocusEffect, useNavigation } from '@react-navigation/native';
import { supabase } from '../lib/supabase';
import {
  activerNotifications,
  etatPermission,
  oublierJetonPush,
  registerForPushNotificationsAsync,
} from '../lib/notifications';
import { connuParEnAttente, oublierConnuParEnAttente } from '../lib/connuPar';
import { deviceTimezone } from '../lib/places';
import CityPicker from '../components/CityPicker';
import BlocParrainage from '../components/BlocParrainage';
import CanalEnvoi, { COULEURS_INTERRUPTEUR } from '../components/CanalEnvoi';
import ChoixHeure from '../components/ChoixHeure';
import { POLITIQUE_CONFIDENTIALITE } from '../lib/legal';
import { repondreVoisines } from '../lib/voisinage';
import { VilleCouverte } from '../types';
import { alerteReseau } from '../lib/avisMagasin';
import { champsVille2 } from '../lib/ville2';
import { ReglageEnvoi, chargerReglageEnvoi, choisirEmail, choisirPush } from '../lib/reglageEnvoi';
import { libelleHeure, normaliserHeure, phraseCanaux } from '../lib/creneauxNotif';

export default function SettingsScreen() {
  const navigation = useNavigation<any>();
  const [city, setCity] = useState<VilleCouverte | null>(null);
  const [ville2, setVille2] = useState<VilleCouverte | null>(null);
  const [legacyCity, setLegacyCity] = useState<string | null>(null);
  // HH:MM, l'heure choisie ici, enregistrée ou non.
  const [heure, setHeure] = useState('21:00');
  const [showPicker, setShowPicker] = useState(false);
  const [saving, setSaving] = useState(false);
  const [suppression, setSuppression] = useState(false);
  // Nul tant que l'accueil ne l'a pas demandé : l'interrupteur montre alors
  // « non », et le basculer vaut réponse.
  const [voisines, setVoisines] = useState<boolean | null>(true);
  // Vrai tant que le profil n'a jamais eu de ville : le premier
  // enregistrement mène directement à l'anecdote du jour, déjà disponible.
  const [premiereConfig, setPremiereConfig] = useState(true);
  // Nul : pas de profil, ou base sans l'édition par email. L'option est cachée.
  const [parEmail, setParEmail] = useState<boolean | null>(null);
  const [parPush, setParPush] = useState<boolean | null>(null);
  // Le choix enregistré ne suffit pas : sans l'accord du téléphone, rien ne
  // s'affiche. L'interrupteur montre ce que le lecteur reçoit vraiment.
  const [permission, setPermission] = useState<'accordee' | 'demandable' | 'reglages' | null>(null);
  // L'heure telle qu'en base (HH:MM), pour voir si elle a changé ailleurs.
  const heureEnBase = useRef<string | null>(null);

  useEffect(() => {
    loadProfile();
  }, []);

  // Les notifications se coupent aussi dans les réglages du téléphone : relu
  // au retour dans l'app.
  useEffect(() => {
    const lire = () => etatPermission().then(setPermission);
    lire();
    const abonnement = AppState.addEventListener('change', (etat) => {
      if (etat === 'active') lire();
    });
    return () => abonnement.remove();
  }, []);

  function afficherCanaux(reglage: ReglageEnvoi) {
    setParEmail(reglage.parEmail);
    setParPush(reglage.parPush);
  }

  // L'écran de demande de notification change l'heure et les canaux, et cet
  // onglet reste monté : sans relecture, il afficherait l'ancienne heure, et
  // « Enregistrer » la remettrait en base. L'heure n'est reprise que si elle a
  // changé en base, pour ne pas effacer un choix pas encore enregistré ici.
  useFocusEffect(
    useCallback(() => {
      let actif = true;
      (async () => {
        const { data } = await supabase.auth.getUser();
        if (!data.user) return;
        const [reglage, etat] = await Promise.all([
          chargerReglageEnvoi(data.user.id),
          etatPermission(),
        ]);
        if (!actif) return;
        afficherCanaux(reglage);
        setPermission(etat);
        if (heureEnBase.current && reglage.heure && reglage.heure !== heureEnBase.current) {
          heureEnBase.current = reglage.heure;
          setHeure(reglage.heure);
        }
      })().catch((err) => console.warn('Réglage d\'envoi non relu', err));
      return () => {
        actif = false;
      };
    }, [])
  );

  async function loadProfile() {
    const { data: userData } = await supabase.auth.getUser();
    if (!userData.user) return;

    const { data } = await supabase
      .from('profiles')
      .select('city, city_place_id, notification_hour, villes_voisines, ville2, ville2_place_id')
      .eq('id', userData.user.id)
      .maybeSingle();

    if (!data) return;

    setPremiereConfig(!data.city);

    if (data.city_place_id) {
      setCity({ ville: data.city, place_id: data.city_place_id });
    } else if (data.city) {
      // Profil d'avant le rattachement à un identifiant de lieu : la ville
      // était du texte libre. On demande de la resélectionner au catalogue.
      setLegacyCity(data.city);
    }

    if (data.ville2 && data.ville2_place_id) {
      setVille2({ ville: data.ville2, place_id: data.ville2_place_id });
    }

    // Activé par défaut : seul un « non » explicite le coupe.
    setVoisines(data.villes_voisines ?? true);

    const enBase = normaliserHeure(data.notification_hour);
    if (enBase) {
      setHeure(enBase);
      heureEnBase.current = enBase;
    }
  }

  async function saveProfile() {
    if (!city) {
      Alert.alert('Ville manquante', 'Choisis une ville dans la liste pour recevoir tes anecdotes.');
      return;
    }

    setSaving(true);

    // try/finally : sans lui, la moindre exception laisse le bouton bloqué sur
    // « Enregistrement… » sans le moindre message.
    try {
      const { data: userData } = await supabase.auth.getUser();
      if (!userData.user) {
        Alert.alert('Session expirée', 'Reconnecte-toi pour enregistrer.');
        return;
      }

      // À la toute première configuration, pas de fenêtre système : elle sera
      // proposée après la première lecture, précédée d'une explication
      // (DemandeNotifications). Ensuite, enregistrer ses réglages reste un
      // geste explicite qui peut la déclencher, comme avant. Jamais si le
      // lecteur a coupé les notifications.
      const pushToken =
        parPush === false
          ? null
          : await registerForPushNotificationsAsync({ demander: !premiereConfig });

      // La réponse à « Comment as-tu connu Anecto ? », si elle attendait que
      // le profil existe.
      const connuPar = premiereConfig ? await connuParEnAttente(userData.user.id) : {};

      const { error } = await supabase.from('profiles').upsert({
        ...connuPar,
        id: userData.user.id,
        city: city.ville,
        city_place_id: city.place_id,
        ...champsVille2(ville2, city),
        timezone: deviceTimezone(),
        notification_hour: `${heure}:00`,
        // À la création du profil, le choix affiché (activé par défaut) est
        // enregistré avec le reste. Ensuite, l'interrupteur s'enregistre seul.
        ...(premiereConfig ? { villes_voisines: voisines ?? true } : {}),
        updated_at: new Date().toISOString(),
      });

      if (error) {
        alerteReseau('Erreur', error.message);
        return;
      }
      heureEnBase.current = heure;
      if ('connu_par_le' in connuPar) oublierConnuParEnAttente(userData.user.id);

      // Après l'enregistrement du profil, et jamais dans le même payload : la
      // fonction retire d'abord le jeton aux autres comptes de cet appareil,
      // ce qu'un upsert ne peut pas faire, et elle a besoin que la ligne
      // existe. Sans jeton — Expo Go, permission refusée — on ne touche à
      // rien : celui déjà en base doit survivre à un test depuis Expo Go.
      if (pushToken) {
        const { error: erreurJeton } = await supabase.rpc('enregistrer_jeton_push', {
          p_token: pushToken,
        });
        if (erreurJeton) console.warn('Jeton push non enregistré', erreurJeton.message);
      }

      // Relu : à la création du profil, les deux canaux viennent d'être activés
      // par la base.
      const reglage = await chargerReglageEnvoi(userData.user.id);
      afficherCanaux(reglage);
      setPermission(await etatPermission());

      setLegacyCity(null);
      if (ville2 && ville2.place_id === city.place_id) setVille2(null);

      // La première anecdote est servie tout de suite : sans cette bascule,
      // le lecteur attend la notification du soir alors que la première
      // n'arrivera que le lendemain.
      if (premiereConfig) {
        setPremiereConfig(false);
        navigation.navigate("Aujourd'hui");
        Alert.alert(
          'Ta première anecdote est prête',
          pushToken
            ? `La voici ! Les suivantes arriveront chaque jour à ${libelleHeure(heure)}, dès demain.`
            : reglage.parEmail
              ? `La voici ! Les suivantes arriveront chaque jour par email à ${libelleHeure(heure)}, dès demain.`
              : `La voici ! Les suivantes seront prêtes chaque jour dans l'onglet Aujourd'hui.`
        );
        return;
      }

      const villes =
        ville2 && ville2.place_id !== city.place_id ? `${city.ville} et ${ville2.ville}` : city.ville;
      Alert.alert(
        'Enregistré',
        reglage.parEmail !== null
          ? `Anecdotes de ${villes} : ${phraseCanaux(!!pushToken, reglage.parEmail, heure)}`
          : pushToken
          ? `Anecdotes de ${villes} tous les jours à ${libelleHeure(heure)}.`
          : `Anecdotes de ${villes} tous les jours à ${libelleHeure(heure)}.\n\nLes notifications ne sont pas disponibles ici (Expo Go, ou projectId EAS manquant) : l'anecdote reste consultable dans l'onglet Aujourd'hui.`
      );
    } catch (err) {
      alerteReseau('Erreur', err instanceof Error ? err.message : "L'enregistrement a échoué.");
    } finally {
      setSaving(false);
    }
  }

  async function seDeconnecter() {
    // Avant la déconnexion : après, il n'y a plus de session pour autoriser
    // l'appel, et le compte continuerait de faire sonner ce téléphone.
    await oublierJetonPush();

    const { error } = await supabase.auth.signOut();
    if (error) alerteReseau('Erreur', error.message);
    // Le changement de session est capté par App.tsx, qui rebascule sur
    // l'écran de connexion.
  }

  // Enregistré sur-le-champ, sans passer par « Enregistrer » : c'est une
  // préférence de lecture, pas un réglage de compte à valider en bloc.
  async function basculerVoisines(valeur: boolean) {
    const avant = voisines;
    setVoisines(valeur);
    // Pas encore de profil : le choix part avec « Enregistrer ».
    if (premiereConfig) return;
    try {
      await repondreVoisines(valeur);
    } catch (err) {
      setVoisines(avant);
      alerteReseau('Erreur', err instanceof Error ? err.message : "Le réglage n'a pas été enregistré.");
    }
  }

  // Enregistré sur-le-champ, comme les villes voisines.
  async function basculerEmail(valeur: boolean) {
    const avant = parEmail;
    setParEmail(valeur);
    try {
      const { data } = await supabase.auth.getUser();
      if (!data.user) throw new Error('Reconnecte-toi pour enregistrer.');
      await choisirEmail(data.user.id, valeur);
    } catch (err) {
      setParEmail(avant);
      alerteReseau('Erreur', err instanceof Error ? err.message : "Le réglage n'a pas été enregistré.");
    }
  }

  // Remettre les notifications demande aussi l'accord du téléphone : fenêtre
  // du système si elle peut encore s'afficher, sinon ses réglages.
  async function basculerPush(valeur: boolean) {
    const avant = parPush;
    setParPush(valeur);
    try {
      const { data } = await supabase.auth.getUser();
      if (!data.user) throw new Error('Reconnecte-toi pour enregistrer.');
      await choisirPush(data.user.id, valeur);
    } catch (err) {
      setParPush(avant);
      alerteReseau('Erreur', err instanceof Error ? err.message : "Le réglage n'a pas été enregistré.");
      return;
    }
    if (!valeur) return;
    if ((await etatPermission()) === 'reglages') {
      Linking.openSettings();
      return;
    }
    await activerNotifications();
    setPermission(await etatPermission());
  }

  function supprimerCompte() {
    Alert.alert(
      'Supprimer ton compte ?',
      'Ton profil, ton historique et tes retours seront effacés définitivement. Cette action est irréversible.',
      [
        { text: 'Annuler', style: 'cancel' },
        {
          text: 'Supprimer',
          style: 'destructive',
          onPress: async () => {
            setSuppression(true);
            const { error } = await supabase.functions.invoke('delete-account', { body: {} });
            setSuppression(false);

            if (error) {
              alerteReseau('Erreur', "La suppression n'a pas abouti. Réessaie plus tard.");
              return;
            }
            await supabase.auth.signOut();
          },
        },
      ]
    );
  }

  return (
    <ScrollView style={styles.container} contentContainerStyle={styles.content} keyboardShouldPersistTaps="handled">
      <Text style={styles.section} accessibilityRole="header">Mes villes</Text>
      <Text style={styles.label}>Ta ville</Text>
      {legacyCity && !city && (
        <Text style={styles.hint}>
          Ta ville était enregistrée en texte libre ({legacyCity}). Resélectionne-la ci-dessous pour
          la rattacher précisément.
        </Text>
      )}
      <CityPicker value={city} onChange={setCity} />

      <Text style={styles.label}>Deuxième ville (facultatif)</Text>
      <Text style={styles.aide}>
        Une anecdote de plus chaque jour, d'une autre ville de ton choix : là où tu as grandi, où
        tu pars en vacances… Elle t'attend sur l'accueil, à côté de celle de ta ville.
      </Text>
      <CityPicker value={ville2} onChange={setVille2} />

      <View style={[styles.interrupteur, styles.voisines]}>
        <View style={styles.interrupteurTextes}>
          <Text style={styles.interrupteurNom}>Villes voisines</Text>
          <Text style={styles.interrupteurTexte}>
            Quand tu as tout lu sur ta ville, recevoir des anecdotes des villes à moins de 30 km.
            Ta ville reste toujours prioritaire.
          </Text>
        </View>
        <Switch
          value={voisines === true}
          onValueChange={basculerVoisines}
          accessibilityLabel="Anecdotes des villes voisines"
          {...COULEURS_INTERRUPTEUR}
        />
      </View>

      <Text style={[styles.section, styles.sectionSuivante]} accessibilityRole="header">
        Mon histoire du jour
      </Text>
      <TouchableOpacity
        style={styles.heure}
        accessibilityRole="button"
        accessibilityLabel={`Heure de l'histoire du jour, ${libelleHeure(heure)}`}
        accessibilityState={{ expanded: showPicker }}
        onPress={() => setShowPicker((ouvert) => !ouvert)}
      >
        <Ionicons name="time-outline" size={23} color="#b3402f" />
        <Text style={styles.heureNom}>Heure</Text>
        <Text style={styles.heureValeur}>{libelleHeure(heure)}</Text>
        <Ionicons name={showPicker ? 'chevron-up' : 'chevron-down'} size={18} color="#6a605b" />
      </TouchableOpacity>
      {showPicker && (
        <ChoixHeure heure={heure} onChange={setHeure} onFerme={() => setShowPicker(false)} />
      )}

      {parPush !== null && parEmail !== null && (
        <>
          <CanalEnvoi
            canal="push"
            texte={
              parPush && permission === 'reglages'
                ? 'Coupée dans les réglages de ton téléphone.'
                : "Sur ce téléphone, à l'heure choisie."
            }
            actif={parPush && permission === 'accordee'}
            onChange={basculerPush}
          />
          <CanalEnvoi
            canal="email"
            texte="L'histoire complète, à la même heure, si tu ne l'as pas encore lue."
            actif={parEmail}
            onChange={basculerEmail}
          />
          {!parEmail && !(parPush && permission === 'accordee') && (
            <Text style={styles.aide}>
              Tout est coupé. Ton histoire t'attend quand même chaque jour sur l'accueil.
            </Text>
          )}
        </>
      )}

      {/* La ville et l'heure s'enregistrent ici ; les interrupteurs, sur-le-champ. */}
      <TouchableOpacity style={styles.saveBtn} onPress={saveProfile} disabled={saving}>
        <Text style={styles.saveBtnText}>{saving ? 'Enregistrement...' : 'Enregistrer'}</Text>
      </TouchableOpacity>

      <BlocParrainage />

      <Text style={[styles.section, styles.sectionSuivante]} accessibilityRole="header">
        Compte
      </Text>
      <TouchableOpacity style={styles.secondaryBtn} onPress={seDeconnecter}>
        <Text style={styles.secondaryBtnText}>Se déconnecter</Text>
      </TouchableOpacity>
      <TouchableOpacity onPress={supprimerCompte} disabled={suppression}>
        <Text style={styles.dangerText}>
          {suppression ? 'Suppression…' : 'Supprimer mon compte'}
        </Text>
      </TouchableOpacity>

      {/* Google Play exige ce lien dans l'application, et pas seulement dans
          la fiche du magasin, dès lors qu'on collecte une adresse e-mail. */}
      <TouchableOpacity
        onPress={() => Linking.openURL(POLITIQUE_CONFIDENTIALITE)}
        accessibilityRole="link"
      >
        <Text style={styles.lienLegal}>Politique de confidentialité ↗</Text>
      </TouchableOpacity>

      <Text style={styles.version} selectable>
        {libelleVersion()}
      </Text>
    </ScrollView>
  );
}

/**
 * « Version 1.2.1 (42) · mise à jour 01a1f32e du 19/11 » ou « · version
 * d'origine ». Dit d'un coup d'œil si une mise à jour à distance tourne,
 * ou si l'app est revenue au code du magasin (mise à jour en échec).
 */
function libelleVersion(): string {
  const version = `Version ${Application.nativeApplicationVersion ?? '?'} (${Application.nativeBuildVersion ?? '?'})`;
  if (!Updates.isEnabled) return `${version} · développement`;
  if (Updates.isEmbeddedLaunch || !Updates.updateId) return `${version} · version d'origine`;
  const date = Updates.createdAt
    ? ` du ${Updates.createdAt.toLocaleDateString('fr-FR', { day: '2-digit', month: '2-digit' })}`
    : '';
  return `${version} · mise à jour ${Updates.updateId.slice(0, 8)}${date}`;
}

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: '#fff' },
  content: { padding: 20, paddingTop: 60, paddingBottom: 40 },
  label: { fontSize: 14, fontWeight: '600', marginTop: 16, marginBottom: 8, color: '#333' },
  aide: { fontSize: 13, color: '#666', marginBottom: 8, lineHeight: 18 },
  hint: { fontSize: 13, color: '#8a6417', marginBottom: 8, lineHeight: 18 },
  section: { fontSize: 20, lineHeight: 26, fontWeight: '800', color: '#1a1a1a' },
  sectionSuivante: { marginTop: 28, paddingTop: 24, borderTopWidth: 1, borderTopColor: '#e6e1db', marginBottom: 8 },
  heure: { flexDirection: 'row', alignItems: 'center', gap: 13, minHeight: 56 },
  heureNom: { flex: 1, fontSize: 16, lineHeight: 21, fontWeight: '700', color: '#1a1a1a' },
  heureValeur: { fontSize: 18, lineHeight: 24, fontWeight: '700', color: '#b3402f' },
  voisines: { marginTop: 20 },
  interrupteur: { flexDirection: 'row', alignItems: 'center', gap: 12 },
  interrupteurTextes: { flex: 1, minWidth: 0 },
  interrupteurNom: { fontSize: 16, lineHeight: 21, fontWeight: '700', color: '#1a1a1a' },
  interrupteurTexte: { fontSize: 13, lineHeight: 18, color: '#6a605b', marginTop: 1 },
  saveBtn: { backgroundColor: '#b3402f', padding: 16, borderRadius: 14, alignItems: 'center', marginTop: 24 },
  saveBtnText: { color: '#fff', fontSize: 16, fontWeight: '600' },
  secondaryBtn: {
    borderWidth: 1,
    borderColor: '#ddd',
    borderRadius: 10,
    padding: 14,
    alignItems: 'center',
  },
  secondaryBtnText: { fontSize: 15, fontWeight: '600', color: '#1a1a1a' },
  dangerText: { textAlign: 'center', color: '#b3402f', fontSize: 14, marginTop: 20 },
  lienLegal: { textAlign: 'center', color: '#888', fontSize: 13, marginTop: 28 },
  version: { textAlign: 'center', color: '#888', fontSize: 12, marginTop: 16 },
});
