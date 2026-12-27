import React, { useEffect, useRef, useState } from 'react';
import {
  View,
  Text,
  StyleSheet,
  TouchableOpacity,
  TextInput,
  Alert,
  Keyboard,
  ScrollView,
} from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { supabase } from '../lib/supabase';
import { alerteReseau, planifierAvisMagasin } from '../lib/avisMagasin';
import { Anecdote, FeedbackType } from '../types';
import { partagerApresAdore } from '../lib/partage';
import { reserverPropositionDuJour } from '../lib/propositionPartage';
import { noter } from '../lib/mesure';
import { t } from '../lib/textes';

/** Le champ libre sert aux corrections comme aux propositions. */
type SaisieLibre = 'incomplete' | 'propose' | null;

type Props = {
  anecdote: Anecdote;
  /**
   * Le ScrollView qui contient ce bloc. Fourni, le champ de saisie remonte
   * au-dessus du clavier ; absent, le bloc fonctionne quand même.
   */
  scrollRef?: React.RefObject<ScrollView | null>;
  /** Le champ de saisie s'ouvre ou se ferme : l'écran fait place au clavier. */
  onSaisie?: (enCours: boolean) => void;
};

/**
 * Donner son avis sur une anecdote : j'adore, signaler un manque, proposer.
 *
 * Le même bloc sert à l'accueil et à la relecture depuis l'historique. Une
 * anecdote passée sur laquelle on n'a rien dit reste ouverte au vote : c'est
 * souvent en la relisant qu'on se décide, et rien ne justifie que l'avis ne
 * soit possible que le jour de l'envoi.
 */
export default function AvisAnecdote({ anecdote, scrollRef, onSaisie }: Props) {
  const [avisDonne, setAvisDonne] = useState<FeedbackType | null>(null);
  // Tant que la base n'a pas répondu, on n'affiche rien : montrer les boutons
  // puis les retirer donnerait l'impression d'un vote perdu.
  const [charge, setCharge] = useState(false);
  const [saisie, setSaisie] = useState<SaisieLibre>(null);
  const [texteLibre, setTexteLibre] = useState('');
  const envoiEnCours = useRef(false);
  const enSaisie = saisie !== null;

  useEffect(() => {
    onSaisie?.(enSaisie);
  }, [enSaisie, onSaisie]);
  // Quitter l'écran en pleine saisie rend aussi la place.
  useEffect(() => () => onSaisie?.(false), [onSaisie]);

  // Après un « J'adore » : proposer d'envoyer l'histoire à un proche, en
  // douceur, une fois par jour au plus.
  const [propositionPartage, setPropositionPartage] = useState(false);
  // Fermeture du remerciement ou de « Plus tard ». La note se demande
  // ensuite, pas dans le geste : voir l'effet plus bas.
  const [apresFermeture, setApresFermeture] = useState(0);

  useEffect(() => {
    if (apresFermeture === 0) return;
    planifierAvisMagasin();
  }, [apresFermeture]);

  // L'avis vit en base, pas dans l'état du composant : relancer l'app ne doit
  // pas permettre de voter une seconde fois sur la même anecdote.
  useEffect(() => {
    let vivant = true;
    setCharge(false);
    setPropositionPartage(false);
    setSaisie(null);
    setTexteLibre('');

    (async () => {
      const { data: userData } = await supabase.auth.getUser();
      if (!userData.user) {
        if (vivant) setCharge(true);
        return;
      }

      const { data: avis } = await supabase
        .from('feedback')
        .select('type')
        .eq('user_id', userData.user.id)
        .eq('anecdote_id', anecdote.id)
        .limit(1)
        .maybeSingle();

      if (!vivant) return;
      setAvisDonne((avis?.type as FeedbackType) ?? null);
      setCharge(true);
    })();

    return () => {
      vivant = false;
    };
  }, [anecdote.id]);

  // Le champ de saisie est en bas d'une anecdote de 300 à 450 mots : à
  // l'ouverture du clavier il se retrouve dessous, et on écrit à l'aveugle.
  // On attend `keyboardDidShow` plutôt que `onFocus` — à cet instant seulement
  // la hauteur disponible est connue, donc `scrollToEnd` vise juste.
  useEffect(() => {
    if (!saisie || !scrollRef) return;
    const sub = Keyboard.addListener('keyboardDidShow', () => {
      scrollRef.current?.scrollToEnd({ animated: true });
    });
    return () => sub.remove();
  }, [saisie, scrollRef]);

  async function envoyer(type: FeedbackType, commentaire?: string) {
    // Un double appui sur « J'adore » insérerait deux lignes : la contrainte
    // d'unicité n'existe pas en base, c'est ici que le garde-fou se pose.
    if (envoiEnCours.current) return;
    envoiEnCours.current = true;

    try {
      const { data: userData } = await supabase.auth.getUser();
      if (!userData.user) return;

      // `reuse_count` n'est pas touché ici : RLS interdit toute écriture du
      // client sur `anecdotes`, et le compteur appartient à
      // get_daily_anecdote(), qui l'incrémente à l'envoi.
      const { error } = await supabase.from('feedback').insert({
        user_id: userData.user.id,
        anecdote_id: anecdote.id,
        type,
        comment: commentaire?.trim() || null,
      });

      if (error) {
        alerteReseau('Retour non enregistré', 'Réessaie dans un instant.');
        return;
      }

      setAvisDonne(type);
      setSaisie(null);
      setTexteLibre('');

      // Le remerciement prend alors la forme de la carte de partage. Si elle
      // a déjà été proposée aujourd'hui, on garde le remerciement habituel.
      if (type === 'adore' && (await reserverPropositionDuJour())) {
        setPropositionPartage(true);
        noter('partage_propose', { origine: 'adore', anecdote_id: anecdote.id });
        return;
      }

      Alert.alert(
        'Merci !',
        type === 'propose'
          ? 'Ta proposition part en relecture.'
          : 'Ton retour a bien été enregistré.',
        [
          {
            text: 'OK',
            // Le bouton ne demande pas la note. Il ferme le remerciement ;
            // la demande part deux secondes après, hors du geste.
            onPress: type === 'adore' ? () => setApresFermeture((n) => n + 1) : undefined,
          },
        ]
      );
    } finally {
      envoiEnCours.current = false;
    }
  }

  if (!charge) return null;

  if (propositionPartage) {
    return (
      <View style={styles.partageCarte}>
        <Text style={styles.partageTitre}>{t('partageAdore.titre')}</Text>
        <Text style={styles.partageTexte}>{t('partageAdore.texte', { ville: anecdote.city })}</Text>
        <TouchableOpacity
          style={styles.partageBouton}
          accessibilityRole="button"
          onPress={async () => {
            setPropositionPartage(false);
            await partagerApresAdore(anecdote);
          }}
        >
          <Text style={styles.partageBoutonTexte}>{t('partageAdore.envoyer')}</Text>
        </TouchableOpacity>
        <TouchableOpacity
          style={styles.partagePlusTard}
          accessibilityRole="button"
          onPress={() => {
            setPropositionPartage(false);
            setApresFermeture((n) => n + 1);
          }}
        >
          <Text style={styles.partagePlusTardTexte}>{t('partageAdore.plusTard')}</Text>
        </TouchableOpacity>
      </View>
    );
  }

  if (avisDonne) return <Text style={styles.thanksText}>Merci pour ton retour 🙌</Text>;

  const question =
    saisie === 'propose'
      ? 'Quelle anecdote connais-tu sur ta ville ?'
      : "Qu'est-ce qui manque ou est incorrect ?";

  if (saisie) {
    return (
      <View style={styles.feedbackBlock}>
        <Text style={styles.feedbackQuestion}>{question}</Text>
        <TextInput
          style={styles.input}
          multiline
          // Ouvre le clavier dès le choix du bouton : une frappe de moins,
          // et c'est ce qui déclenche la remontée du champ.
          autoFocus
          value={texteLibre}
          onChangeText={setTexteLibre}
          placeholder={
            saisie === 'propose'
              ? 'Raconte-la, avec sa source si tu la connais…'
              : 'Décris la correction…'
          }
        />
        <TouchableOpacity
          style={[styles.submitBtn, !texteLibre.trim() && styles.submitBtnDisabled]}
          disabled={!texteLibre.trim()}
          onPress={() => envoyer(saisie, texteLibre)}
        >
          <Text style={styles.submitBtnText}>Envoyer</Text>
        </TouchableOpacity>
        <TouchableOpacity onPress={() => setSaisie(null)}>
          <Text style={styles.cancel}>Annuler</Text>
        </TouchableOpacity>
      </View>
    );
  }

  return (
    <View style={styles.feedbackBlock}>
      <Text style={styles.feedbackQuestion}>{t('avis.question')}</Text>
      <View style={styles.feedbackRow}>
        <TouchableOpacity style={styles.feedbackBtn} accessibilityRole="button" onPress={() => envoyer('adore')}>
          <Ionicons name="heart-outline" size={21} color="#b3402f" />
          <Text style={styles.feedbackBtnText}>J'adore</Text>
        </TouchableOpacity>
        <TouchableOpacity style={styles.feedbackBtn} accessibilityRole="button" onPress={() => setSaisie('incomplete')}>
          <Ionicons name="create-outline" size={21} color="#b3402f" />
          <Text style={styles.feedbackBtnText}>Incomplète</Text>
        </TouchableOpacity>
        <TouchableOpacity style={styles.feedbackBtn} accessibilityRole="button" onPress={() => setSaisie('propose')}>
          <Ionicons name="bulb-outline" size={21} color="#b3402f" />
          <Text style={styles.feedbackBtnText}>Proposer</Text>
        </TouchableOpacity>
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  feedbackBlock: { marginTop: 16, paddingTop: 20, borderTopWidth: 1, borderTopColor: '#e6e1db' },
  feedbackQuestion: { fontSize: 15, lineHeight: 21, fontWeight: '700', color: '#1a1a1a', marginBottom: 10 },
  // Les boutons prennent la largeur de leur libellé et passent à la ligne
  // suivante quand la police système grandit. Une ellipse couperait
  // « Incomplète » dès qu'un tiers d'écran ne suffit plus.
  feedbackRow: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
  feedbackBtn: {
    flexGrow: 1,
    maxWidth: '100%',
    minHeight: 62,
    gap: 5,
    backgroundColor: '#faf6f1',
    paddingVertical: 9,
    paddingHorizontal: 10,
    borderRadius: 14,
    alignItems: 'center',
    justifyContent: 'center',
  },
  feedbackBtnText: { fontSize: 13, lineHeight: 18, fontWeight: '600', textAlign: 'center' },
  input: { borderWidth: 1, borderColor: '#ddd', borderRadius: 10, padding: 12, minHeight: 80, textAlignVertical: 'top' },
  submitBtn: { backgroundColor: '#b3402f', padding: 14, borderRadius: 14, alignItems: 'center', marginTop: 12 },
  submitBtnDisabled: { backgroundColor: '#bbb' },
  submitBtnText: { color: '#fff', fontSize: 15, fontWeight: '700' },
  cancel: { textAlign: 'center', color: '#888', marginTop: 12, fontSize: 14 },
  thanksText: { marginTop: 24, textAlign: 'center', color: '#666' },
  partageCarte: {
    marginTop: 32,
    padding: 20,
    borderRadius: 14,
    backgroundColor: '#faf6f2',
    borderLeftWidth: 4,
    borderLeftColor: '#b3402f',
  },
  partageTitre: { fontSize: 19, fontWeight: '700', color: '#1a1a1a', lineHeight: 26 },
  partageTexte: { fontSize: 16, color: '#444', lineHeight: 23, marginTop: 8 },
  partageBouton: {
    backgroundColor: '#b3402f',
    paddingVertical: 16,
    borderRadius: 12,
    alignItems: 'center',
    marginTop: 18,
  },
  partageBoutonTexte: { color: '#fff', fontSize: 17, fontWeight: '700' },
  partagePlusTard: { paddingVertical: 14, alignItems: 'center' },
  partagePlusTardTexte: { color: '#666', fontSize: 16, fontWeight: '600' },
});
