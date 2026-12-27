import React, { useEffect, useState } from 'react';
import { Image, StyleSheet, View, useWindowDimensions } from 'react-native';
import { Anecdote } from '../types';
import { cadrePhoto, renduImage, type RenduImage } from '../lib/imageAnecdote';
import { PADDING_LECTURE } from '../lib/tailleLecture';

/**
 * Wikimedia répond 403 aux clients sans User-Agent identifiable (celui
 * d'okhttp sur Android est refusé) : on envoie le même que les fonctions.
 * `Image` vient de React Native : `expo-image` n'est pas dans le binaire
 * publié, et l'ajouter exigerait un build des magasins.
 */
export const ENTETES_IMAGE = {
  'User-Agent': 'Anecto/1.0 (https://github.com/nollier/anecto)',
};

export interface PhotoLecture {
  /** Null : pas de photo publiée, ou son téléchargement a échoué. */
  photo: RenduImage | null;
  prete: boolean;
  enEchec: () => void;
}

/**
 * La photo de l'anecdote, vérifiée dès que l'anecdote est connue.
 *
 * En cas d'échec, `photo` devient null : l'écran prend alors la mise en page
 * sans photo, sans cadre vide ni crédit orphelin.
 */
export function usePhoto(anecdote: Anecdote | null): PhotoLecture {
  const rendu = anecdote ? renduImage(anecdote) : null;
  const url = rendu?.url ?? null;
  // L'état porte son adresse : celui d'une photo ne vaut pas pour la suivante.
  const [etat, setEtat] = useState<{ url: string; prete: boolean } | null>(null);

  useEffect(() => {
    if (!url) return;
    let actif = true;
    const noter = (prete: boolean) => actif && setEtat({ url, prete });
    Image.getSizeWithHeaders(url, ENTETES_IMAGE, () => noter(true), () => noter(false));
    return () => {
      actif = false;
    };
  }, [url]);

  const connu = etat?.url === url ? etat : null;
  return {
    photo: connu?.prete === false ? null : rendu,
    prete: connu?.prete === true,
    enEchec: () => url && setEtat({ url, prete: false }),
  };
}

/**
 * La photo en tête, d'un bord à l'autre de l'écran. Son cadre est réservé
 * avant l'arrivée du fichier : le texte dessous ne bouge pas. Le crédit et la
 * légende sont en fin de texte, avec la source (`SourceAnecdote`).
 */
export function PhotoEnTete({ photo, prete, enEchec }: PhotoLecture & { photo: RenduImage }) {
  const ecran = useWindowDimensions();
  const { hauteur, image } = cadrePhoto(photo, ecran);

  return (
    <View style={[styles.cadre, { height: hauteur }]}>
      {prete && (
        <Image
          source={{ uri: photo.url, headers: ENTETES_IMAGE, cache: 'force-cache' }}
          style={[styles.image, { height: image.hauteur, top: image.haut }]}
          resizeMode="cover"
          accessible
          accessibilityRole="image"
          accessibilityLabel={photo.alt}
          progressiveRenderingEnabled
          fadeDuration={200}
          onError={enEchec}
        />
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  // Les marges négatives annulent celles de l'écran de lecture.
  cadre: { marginHorizontal: -PADDING_LECTURE, overflow: 'hidden', backgroundColor: '#ece5de' },
  image: { position: 'absolute', left: 0, right: 0 },
});
