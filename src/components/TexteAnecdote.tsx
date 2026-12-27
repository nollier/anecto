import React from 'react';
import { Linking, StyleSheet, Text, View, useWindowDimensions } from 'react-native';
import { Anecdote } from '../types';
import type { RenduImage } from '../lib/imageAnecdote';
import { espacesInsecables, ligneDuLieu, paragraphes } from '../lib/lecture';
import {
  AUTORISER_POLICE_SYSTEME,
  alignementCorps,
  mesureCorps,
  mesureTitre,
  mesureTitreSeul,
  texteDuTitre,
} from '../lib/tailleLecture';
import { useTailleLecture } from './ReglageTaille';

/**
 * L'anecdote telle qu'elle se lit, à l'accueil comme depuis l'historique : une
 * anecdote relue se présente exactement comme à sa première lecture.
 */

/**
 * « Bordeaux · 1791-1990 · 2 min », puis l'accroche. `title` reste l'étiquette
 * courte de la notification : elle ne sert de titre que si l'accroche manque.
 */
export function TitreAnecdote({
  anecdote,
  avecPhoto,
  complement,
}: {
  anecdote: Anecdote;
  avecPhoto: boolean;
  /** Suite de la ligne du lieu, « lue le 3 mars ». */
  complement?: string;
}) {
  const { indice } = useTailleLecture();
  const titre = texteDuTitre(anecdote);
  return (
    <>
      <Text style={styles.lieu}>
        {ligneDuLieu(anecdote)}
        {complement ? ` · ${complement}` : ''}
      </Text>
      <Text
        style={[styles.titre, avecPhoto ? mesureTitre(indice) : mesureTitreSeul(indice, titre)]}
        accessibilityRole="header"
        allowFontScaling={AUTORISER_POLICE_SYSTEME}
      >
        {espacesInsecables(titre)}
      </Text>
    </>
  );
}

/**
 * Le corps, justifié sauf en grande taille (`alignementCorps`).
 *
 * Sur une colonne étroite, la justification creuse des blancs si le moteur
 * coupe les lignes au plus court. Android sait optimiser le paragraphe entier
 * (« highQuality ») et couper les mots ; iOS n'offre ni l'un ni l'autre.
 */
export function CorpsAnecdote({ corps }: { corps: string }) {
  const { indice } = useTailleLecture();
  const { fontScale } = useWindowDimensions();
  const mesure = mesureCorps(indice);
  const textAlign = alignementCorps(indice, fontScale);
  return (
    <View>
      {paragraphes(corps).map((p, i) => (
        <Text
          key={i}
          style={[styles.corps, mesure, { textAlign, marginBottom: mesure.lineHeight * 0.7 }]}
          allowFontScaling={AUTORISER_POLICE_SYSTEME}
          textBreakStrategy="highQuality"
          android_hyphenationFrequency={textAlign === 'justify' ? 'full' : 'none'}
        >
          {espacesInsecables(p)}
        </Text>
      ))}
    </View>
  );
}

/**
 * La source cliquable est ce qui rend « vérifiée » contrôlable par le lecteur,
 * au lieu d'être une promesse à croire sur parole. La légende et le crédit de
 * la photo la suivent, quand la photo est affichée.
 */
export function SourceAnecdote({ anecdote, photo }: { anecdote: Anecdote; photo: RenduImage | null }) {
  return (
    <View>
      <Lien url={anecdote.source_url} texte={`Source : ${anecdote.source}`} />
      {!!photo?.legende && <Text style={styles.source}>{photo.legende}</Text>}
      {!!photo && <Lien url={photo.urlSource} texte={photo.credit} />}
    </View>
  );
}

function Lien({ url, texte }: { url: string | null; texte: string }) {
  if (!url) return <Text style={styles.source}>{texte}</Text>;
  return (
    <Text style={[styles.source, styles.lien]} accessibilityRole="link" onPress={() => Linking.openURL(url)}>
      {texte}
    </Text>
  );
}

const styles = StyleSheet.create({
  lieu: { fontSize: 14, lineHeight: 20, color: '#6a605b', marginBottom: 6 },
  // Taille et interligne viennent du palier de lecture.
  titre: { fontWeight: '800', letterSpacing: -0.2, marginBottom: 14, color: '#1a1a1a' },
  corps: { color: '#2f2a28' },
  source: { fontSize: 13, lineHeight: 19, color: '#6a605b', paddingVertical: 4 },
  lien: { textDecorationLine: 'underline' },
});
