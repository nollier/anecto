import React, { useEffect, useState } from 'react';
import { Image, Linking, StyleSheet, Text, View } from 'react-native';
import { Anecdote } from '../types';
import { renduImage } from '../lib/imageAnecdote';

/**
 * Photo en fin d'anecdote, sous le texte, si une image est publiée.
 *
 * Rien n'est affiché tant que la vignette n'a pas été obtenue : ni cadre
 * vide, ni crédit sans photo. Si le téléchargement échoue, le bloc entier
 * disparaît. Le texte alternatif est celui de la base, et le crédit sous la
 * photo ouvre la page du fichier.
 *
 * Wikimedia répond 403 aux clients sans User-Agent identifiable (celui
 * d'okhttp sur Android est refusé) : on envoie le même que les fonctions.
 * `Image` vient de React Native : `expo-image` n'est pas dans le binaire
 * publié, et l'ajouter exigerait un build des magasins.
 */
export const ENTETES_IMAGE = {
  'User-Agent': 'Anecto/1.0 (https://github.com/nollier/anecto)',
};

type Etat = 'chargement' | 'prete' | 'echec';

export default function ImageAnecdote({ anecdote }: { anecdote: Anecdote }) {
  const rendu = renduImage(anecdote);
  const url = rendu?.url ?? null;
  const [etat, setEtat] = useState<Etat>('chargement');

  // On vérifie que la vignette répond avant de montrer quoi que ce soit.
  useEffect(() => {
    if (!url) return;
    let actif = true;
    setEtat('chargement');
    Image.getSizeWithHeaders(
      url,
      ENTETES_IMAGE,
      () => actif && setEtat('prete'),
      () => actif && setEtat('echec'),
    );
    return () => {
      actif = false;
    };
  }, [url]);

  if (!rendu || etat !== 'prete') return null;

  return (
    <View style={styles.bloc}>
      <View style={[styles.cadre, { aspectRatio: rendu.ratio }]}>
        <Image
          source={{
            uri: rendu.url,
            headers: ENTETES_IMAGE,
            cache: 'force-cache',
          }}
          style={styles.image}
          resizeMode='cover'
          accessible
          accessibilityRole='image'
          accessibilityLabel={rendu.alt}
          progressiveRenderingEnabled
          fadeDuration={200}
          onError={() => setEtat('echec')}
        />
      </View>
      {rendu.legende ? (
        <Text style={styles.legende}>{rendu.legende}</Text>
      ) : null}
      <Text
        style={styles.credit}
        accessibilityRole='link'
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
