import React, { useEffect, useRef, useState } from 'react';
import { ScrollView, StyleSheet, Text, TouchableOpacity, Linking } from 'react-native';
import { useRoute, RouteProp } from '@react-navigation/native';
import { supabase } from '../lib/supabase';
import AvisAnecdote from '../components/AvisAnecdote';
import ChoixDemain from '../components/ChoixDemain';
import PartageAnecdote from '../components/PartageAnecdote';
import { usePlaceClavier } from '../components/usePlaceClavier';
import { chargerChoixDemain, type ChoixDemain as Choix } from '../lib/choixDemain';
import { Anecdote } from '../types';
import {
  AUTORISER_POLICE_SYSTEME,
  PADDING_LECTURE,
  mesureCorps,
  mesureTitre,
  texteDuTitre,
} from '../lib/tailleLecture';
import ReglageTaille, { useTailleLecture } from '../components/ReglageTaille';
import ImageAnecdote from '../components/ImageAnecdote';

/**
 * Relecture d'une anecdote déjà lue, ouverte depuis l'historique.
 *
 * L'anecdote est passée en paramètre de navigation plutôt que rechargée :
 * la liste la détient déjà entièrement, un aller-retour réseau n'apporterait
 * rien et ferait clignoter l'écran.
 */
type ParamsAnecdote = {
  Anecdote: {
    anecdote: Anecdote;
    luLe?: string;
    /** L'histoire du jour de la deuxième ville : on y choisit celle de demain. */
    ville2?: boolean;
  };
};

export default function AnecdoteScreen() {
  const { params } = useRoute<RouteProp<ParamsAnecdote, 'Anecdote'>>();
  const { anecdote, luLe, ville2 } = params;
  const { indice } = useTailleLecture();
  const scrollRef = useRef<ScrollView>(null);
  const [enSaisie, setEnSaisie] = useState(false);
  const placeClavier = usePlaceClavier(enSaisie);
  const [choix, setChoix] = useState<Choix | null>(null);

  useEffect(() => {
    setChoix(null);
    if (!ville2) return;
    let actif = true;
    chargerChoixDemain('ville2').then((c) => actif && setChoix(c));
    return () => {
      actif = false;
    };
  }, [anecdote.id, ville2]);

  // C'est ici que le rattrapage se constate : ouvrir une anecdote en retard
  // depuis l'historique la marque lue, au même titre que l'anecdote du jour
  // sur l'accueil. L'appel est idempotent côté base, une relecture ne déplace
  // donc pas la date et ne transforme pas une lecture du jour en rattrapage.
  useEffect(() => {
    supabase
      .rpc('marquer_anecdote_lue', { p_anecdote_id: anecdote.id })
      .then(({ error }) => {
        if (error) console.error(error);
      });
  }, [anecdote.id]);

  function ouvrirSource() {
    if (anecdote.source_url) Linking.openURL(anecdote.source_url);
  }

  return (
    <ScrollView
      ref={scrollRef}
      style={styles.container}
      // Comme à l'accueil : la place du clavier, seulement pendant la saisie.
      contentContainerStyle={[styles.content, { paddingBottom: MARGE_BAS + placeClavier }]}
      keyboardShouldPersistTaps="handled"
      keyboardDismissMode="interactive"
    >
      <ReglageTaille />
      <Text style={styles.eyebrow}>
        {anecdote.city}
        {anecdote.period ? ` · ${anecdote.period}` : ''}
        {luLe
          ? ` · lue le ${new Date(luLe).toLocaleDateString('fr-FR', {
              day: 'numeric',
              month: 'long',
              year: 'numeric',
            })}`
          : ''}
      </Text>

      {/* Comme sur l'écran du jour : l'accroche porte le titre, avec repli sur
          l'étiquette courte pour les anecdotes d'avant l'accroche. */}
      <Text
        style={[styles.title, mesureTitre(indice)]}
        allowFontScaling={AUTORISER_POLICE_SYSTEME}
      >
        {texteDuTitre(anecdote)}
      </Text>
      <Text
        style={[styles.body, mesureCorps(indice)]}
        allowFontScaling={AUTORISER_POLICE_SYSTEME}
        textBreakStrategy="highQuality"
      >
        {anecdote.body}
      </Text>

      {/* Comme à l'accueil : la photo en fin de texte, avant la source. */}
      <ImageAnecdote key={anecdote.id} anecdote={anecdote} />

      {anecdote.source_url ? (
        <TouchableOpacity onPress={ouvrirSource} accessibilityRole="link">
          <Text style={styles.sourceLink}>Source : {anecdote.source} ↗</Text>
        </TouchableOpacity>
      ) : (
        <Text style={styles.source}>Source : {anecdote.source}</Text>
      )}

      {/* Comme à l'accueil : l'histoire est finie, on choisit la suivante. */}
      {!!choix && <ChoixDemain choix={choix} pour="ville2" />}

      {/* Même geste qu'à l'accueil : une anecdote relue se partage aussi bien
          qu'une anecdote du jour, et c'est souvent en la relisant qu'on pense
          à quelqu'un à qui l'envoyer. */}
      <PartageAnecdote anecdote={anecdote} />

      {/* Une anecdote passée se note comme celle du jour, tant que rien n'a
          encore été dit dessus : celui qui la redécouvre dans l'historique
          n'a pas de raison d'avoir perdu son droit de vote. Un avis déjà
          donné laisse simplement le remerciement à la place des boutons. */}
      <AvisAnecdote anecdote={anecdote} scrollRef={scrollRef} onSaisie={setEnSaisie} />
    </ScrollView>
  );
}

const MARGE_BAS = 48;

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: '#fff' },
  content: { padding: PADDING_LECTURE },
  eyebrow: { fontSize: 13, color: '#888', marginBottom: 8, fontWeight: '600' },
  title: { fontWeight: '700', marginBottom: 18, color: '#1a1a1a' },
  // Justifié comme sur l'écran du jour : une anecdote relue doit se présenter
  // exactement comme à sa première lecture. Taille et interligne suivent le
  // même palier.
  body: { color: '#333', textAlign: 'justify' },
  source: { fontSize: 12, color: '#999', marginTop: 20, fontStyle: 'italic' },
  sourceLink: { fontSize: 12, color: '#007AFF', marginTop: 20 },
});
