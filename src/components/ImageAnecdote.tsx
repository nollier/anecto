import React, { useState } from 'react';
import { Image, Linking, StyleSheet, Text, View } from 'react-native';
import { Anecdote } from '../types';
import { renduImage } from '../lib/imageAnecdote';

/**
 * Photo en fin d'anecdote, sous le texte, si une image est publiée.
 *
 * Rien n'est réservé quand il n'y en a pas : la page ne bouge pas. Quand il
 * y en a une, le cadre a un ratio fixe avant même le chargement, le texte
 * alternatif est celui de la base, et le crédit sous la photo ouvre la page
 * du fichier. `Image` vient de React Native : `expo-image` n'est pas dans le
 * binaire publié, et l'ajouter exigerait un build des magasins.
 */
export default function ImageAnecdote({ anecdote }: { anecdote: Anecdote }) {
  const rendu = renduImage(anecdote);
  const [echec, setEchec] = useState(false);
  if (!rendu) return null;

  return (
    <View style={styles.bloc}>
      <View style={[styles.cadre, { aspectRatio: rendu.ratio }]}>
        {echec ? (
          <View style={styles.secours}>
            <Text style={styles.secoursTexte}>Image indisponible</Text>
          </View>
        ) : (
          <Image
            source={{ uri: rendu.url, cache: 'force-cache' }}
            style={styles.image}
            resizeMode="cover"
            accessible
            accessibilityRole="image"
            accessibilityLabel={rendu.alt}
            progressiveRenderingEnabled
            fadeDuration={200}
            onError={() => setEchec(true)}
          />
        )}
      </View>
      {rendu.legende ? <Text style={styles.legende}>{rendu.legende}</Text> : null}
      <Text
        style={styles.credit}
        accessibilityRole="link"
        onPress={() => Linking.openURL(rendu.urlSource)}
      >
        {rendu.credit}
      </Text>
    </View>
  );
}

const styles = StyleSheet.create({
  bloc: { marginTop: 20 },
  // Largeur et ratio posés tout de suite : le texte ne descend pas quand
  // la vignette arrive. Le fond tient lieu de placeholder.
  cadre: {
    width: '100%',
    borderRadius: 12,
    overflow: 'hidden',
    backgroundColor: '#f3f0eb',
  },
  // Position absolue : la hauteur vient du ratio du cadre, pas du fichier,
  // donc le texte ne bouge pas pendant le chargement.
  image: { ...StyleSheet.absoluteFillObject },
  secours: {
    ...StyleSheet.absoluteFillObject,
    alignItems: 'center',
    justifyContent: 'center',
    padding: 16,
  },
  secoursTexte: { fontSize: 15, color: '#666' },
  legende: {
    marginTop: 8,
    fontSize: 14,
    lineHeight: 20,
    color: '#666',
  },
  credit: {
    marginTop: 8,
    paddingVertical: 6,
    fontSize: 14,
    lineHeight: 20,
    color: '#007AFF',
  },
});
