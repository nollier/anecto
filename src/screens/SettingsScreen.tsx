import React, { useCallback, useEffect, useRef, useState } from 'react';
import {
  AppState,
  View,
  Text,
  StyleSheet,
  TouchableOpacity,
  Platform,
  Alert,
  ScrollView,
  Linking,
  Switch,
} from 'react-native';
import DateTimePicker from '@react-native-community/datetimepicker';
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
import { POLITIQUE_CONFIDENTIALITE } from '../lib/legal';
import { repondreVoisines } from '../lib/voisinage';
import { VilleCouverte } from '../types';
import { alerteReseau } from '../lib/avisMagasin';
import { champsVille2 } from '../lib/ville2';
import { ReglageEnvoi, chargerReglageEnvoi, choisirEmail, choisirPush } from '../lib/reglageEnvoi';
import { normaliserHeure, phraseCanaux } from '../lib/creneauxNotif';

export default function SettingsScreen() {
  const navigation = useNavigation<any>();
  const [city, setCity] = useState<VilleCouverte | null>(null);
  const [ville2, setVille2] = useState<VilleCouverte | null>(null);
  const [legacyCity, setLegacyCity] = useState<string | null>(null);
  const [notifTime, setNotifTime] = useState(new Date(new Date().setHours(21, 0, 0, 0)));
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
          const [h, m] = reglage.heure.split(':').map(Number);
          setNotifTime(new Date(new Date().setHours(h, m, 0, 0)));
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

    if (data.notification_hour) {
      const [h, m] = data.notification_hour.split(':').map(Number);
      setNotifTime(new Date(new Date().setHours(h, m, 0, 0)));
      heureEnBase.current = normaliserHeure(data.notification_hour);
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
      const hh = String(notifTime.getHours()).padStart(2, '0');
      const mm = String(notifTime.getMinutes()).padStart(2, '0');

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
        notification_hour: `${hh}:${mm}:00`,
        // À la création du profil, le choix affiché (activé par défaut) est
        // enregistré avec le reste. Ensuite, l'interrupteur s'enregistre seul.
        ...(premiereConfig ? { villes_voisines: voisines ?? true } : {}),
        updated_at: new Date().toISOString(),
      });

      if (error) {
        alerteReseau('Erreur', error.message);
        return;
      }
      heureEnBase.current = `${hh}:${mm}`;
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
            ? `La voici ! Les suivantes arriveront chaque jour à ${hh}:${mm}, dès demain.`
            : reglage.parEmail
              ? `La voici ! Les suivantes arriveront chaque jour par email à ${hh}:${mm}, dès demain.`
              : `La voici ! Les suivantes seront prêtes chaque jour dans l'onglet Aujourd'hui.`
        );
        return;
      }

      const villes =
        ville2 && ville2.place_id !== city.place_id ? `${city.ville} et ${ville2.ville}` : city.ville;
      Alert.alert(
        'Enregistré',
        reglage.parEmail !== null
          ? `Anecdotes de ${villes} : ${phraseCanaux(!!pushToken, reglage.parEmail, `${hh}:${mm}`)}`
          : pushToken
          ? `Anecdotes de ${villes} tous les jours à ${hh}:${mm}.`
          : `Anecdotes de ${villes} tous les jours à ${hh}:${mm}.\n\nLes notifications ne sont pas disponibles ici (Expo Go, ou projectId EAS manquant) : l'anecdote reste consultable dans l'onglet Aujourd'hui.`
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
        tu pars en vacances… Elle t'attend sur l'accueil, sous celle de ta ville.
      </Text>
      <CityPicker value={ville2} onChange={setVille2} />

      <Text style={styles.label}>
        {parPush === null ? 'Heure de notification quotidienne' : 'Heure de ton histoire du jour'}
      </Text>
      <TouchableOpacity style={styles.timeBtn} onPress={() => setShowPicker(true)}>
        <Text style={styles.timeBtnText}>
          {String(notifTime.getHours()).padStart(2, '0')}:{String(notifTime.getMinutes()).padStart(2, '0')}
        </Text>
      </TouchableOpacity>

      {showPicker && (
        <DateTimePicker
          value={notifTime}
          mode="time"
          is24Hour
          display={Platform.OS === 'ios' ? 'spinner' : 'default'}
          onChange={(_, selected) => {
            setShowPicker(Platform.OS === 'ios');
            if (selected) setNotifTime(selected);
          }}
        />
      )}

      {parPush !== null && parEmail !== null && (
        <>
          <Text style={styles.label}>Comment la recevoir</Text>
          <Text style={styles.aide}>
            {parEmail || (parPush && permission === 'accordee')
              ? "L'un, l'autre ou les deux : coupe ce que tu ne veux plus."
              : "Tout est coupé. Ton histoire t'attend quand même chaque jour sur l'accueil."}
          </Text>
          <View style={styles.voisinesLigne}>
            <View style={styles.canal}>
              <Text style={styles.canalNom}>Notification</Text>
              <Text style={styles.canalTexte}>
                {parPush && permission === 'reglages'
                  ? 'Coupée dans les réglages de ton téléphone.'
                  : "Sur ce téléphone, à l'heure choisie."}
              </Text>
            </View>
            <Switch
              value={parPush && permission === 'accordee'}
              onValueChange={basculerPush}
              accessibilityLabel="Histoire du jour par notification"
            />
          </View>
          <View style={[styles.voisinesLigne, styles.canalSuivant]}>
            <View style={styles.canal}>
              <Text style={styles.canalNom}>Email</Text>
              <Text style={styles.canalTexte}>
                Le début de l'histoire, à la même heure, si tu ne l'as pas déjà lue.
              </Text>
            </View>
            <Switch
              value={parEmail}
              onValueChange={basculerEmail}
              accessibilityLabel="Histoire du jour par email"
            />
          </View>
        </>
      )}

      <Text style={styles.label}>Villes voisines</Text>
      <View style={styles.voisinesLigne}>
        <Text style={styles.voisinesTexte}>
          Quand tu as tout lu sur ta ville, recevoir des anecdotes des villes à moins de 30 km.
          Ta ville reste toujours prioritaire.
        </Text>
        <Switch
          value={voisines === true}
          onValueChange={basculerVoisines}
          accessibilityLabel="Anecdotes des villes voisines"
        />
      </View>

      <TouchableOpacity style={styles.saveBtn} onPress={saveProfile} disabled={saving}>
        <Text style={styles.saveBtnText}>{saving ? 'Enregistrement...' : 'Enregistrer'}</Text>
      </TouchableOpacity>

      <BlocParrainage />

      <Text style={styles.label}>Compte</Text>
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
  label: { fontSize: 14, fontWeight: '600', marginTop: 24, marginBottom: 8, color: '#333' },
  aide: { fontSize: 13, color: '#666', marginBottom: 8, lineHeight: 18 },
  hint: { fontSize: 13, color: '#8a6417', marginBottom: 8, lineHeight: 18 },
  timeBtn: { borderWidth: 1, borderColor: '#ddd', borderRadius: 10, padding: 14, alignItems: 'center' },
  timeBtnText: { fontSize: 22, fontWeight: '700' },
  voisinesLigne: { flexDirection: 'row', alignItems: 'center', gap: 12 },
  voisinesTexte: { flex: 1, fontSize: 14, color: '#555', lineHeight: 20 },
  canal: { flex: 1 },
  canalNom: { fontSize: 16, fontWeight: '600', color: '#1a1a1a' },
  canalTexte: { fontSize: 14, color: '#555', lineHeight: 20, marginTop: 2 },
  canalSuivant: { marginTop: 14, paddingTop: 14, borderTopWidth: 1, borderTopColor: '#eee' },
  saveBtn: { backgroundColor: '#222', padding: 16, borderRadius: 10, alignItems: 'center', marginTop: 40 },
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
