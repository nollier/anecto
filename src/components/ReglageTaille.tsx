import React, { createContext, useContext, useEffect, useRef, useState } from 'react';
import { ActivityIndicator, StyleSheet, Text, TouchableOpacity, View } from 'react-native';
import AsyncStorage from '@react-native-async-storage/async-storage';
import {
  AUTORISER_POLICE_SYSTEME,
  CLE_TAILLE_LECTURE,
  PALIERS,
  agrandir as palierSuivant,
  indiceDepuisStockage,
  peutAgrandir,
  peutReduire,
  reduire as palierPrecedent,
} from '../lib/tailleLecture';

type Valeur = {
  indice: number;
  reduire: () => void;
  agrandir: () => void;
};

const Contexte = createContext<Valeur | null>(null);

// Les écritures s'enchaînent : deux appuis rapides ne doivent pas laisser
// l'ancienne valeur écraser la nouvelle si la première requête finit après.
let ecriture: Promise<void> = Promise.resolve();

function memoriser(indice: number) {
  const valeur = String(indice);
  ecriture = ecriture
    .catch(() => undefined)
    .then(() => AsyncStorage.setItem(CLE_TAILLE_LECTURE, valeur))
    .catch(() => {
      // Sans stockage, le choix tient jusqu'à la fermeture de l'app.
    });
}

/**
 * Charge le palier avant d'afficher l'app : le texte s'ouvre directement
 * à la taille choisie, sans un saut de la taille par défaut vers la grande.
 */
export function TailleLectureProvider({ children }: { children: React.ReactNode }) {
  const [indice, setIndice] = useState<number | null>(null);
  const indiceRef = useRef(0);

  useEffect(() => {
    let actif = true;
    AsyncStorage.getItem(CLE_TAILLE_LECTURE)
      .then((brut) => {
        if (!actif) return;
        const lu = indiceDepuisStockage(brut);
        indiceRef.current = lu;
        setIndice(lu);
      })
      .catch(() => {
        if (!actif) return;
        indiceRef.current = 0;
        setIndice(0);
      });
    return () => {
      actif = false;
    };
  }, []);

  if (indice === null) {
    return (
      <View style={styles.attente}>
        <ActivityIndicator size="large" />
      </View>
    );
  }

  function appliquer(calcul: (actuel: number) => number) {
    const suivant = calcul(indiceRef.current);
    indiceRef.current = suivant;
    setIndice(suivant);
    memoriser(suivant);
  }

  const valeur: Valeur = {
    indice,
    reduire: () => appliquer(palierPrecedent),
    agrandir: () => appliquer(palierSuivant),
  };

  return <Contexte.Provider value={valeur}>{children}</Contexte.Provider>;
}

export function useTailleLecture(): Valeur {
  const ctx = useContext(Contexte);
  if (!ctx) {
    throw new Error('useTailleLecture doit être utilisé dans TailleLectureProvider');
  }
  return ctx;
}

/**
 * Le bouton « Aa », au-dessus du texte : il ouvre A- et A+ juste dessous. On
 * voit que la lecture peut grossir sans chercher dans les réglages du
 * téléphone, et la ligne reste courte tant qu'on n'en a pas besoin.
 *
 * `children` : ce qui tient à gauche, sur la même ligne.
 */
export default function ReglageTaille({
  children,
  surCreme = false,
}: {
  children?: React.ReactNode;
  /** Posé sur le bandeau crème des anecdotes sans photo. */
  surCreme?: boolean;
}) {
  const { indice, reduire, agrandir } = useTailleLecture();
  const [ouvert, setOuvert] = useState(false);
  const taille = `Taille ${indice + 1} sur ${PALIERS.length}`;

  return (
    <>
      <View style={styles.rang}>
        <View style={styles.gauche}>{children}</View>
        <TouchableOpacity
          style={[styles.aa, surCreme && styles.surCreme, ouvert && styles.aaOuvert]}
          accessibilityRole="button"
          accessibilityLabel="Taille du texte"
          accessibilityValue={{ text: taille }}
          accessibilityState={{ expanded: ouvert }}
          onPress={() => setOuvert((o) => !o)}
        >
          <Text style={styles.lettre} maxFontSizeMultiplier={1.4}>
            Aa
          </Text>
        </TouchableOpacity>
      </View>
      {ouvert && (
        <View style={[styles.panneau, surCreme && styles.surCreme]}>
          <Bouton
            texte="A-"
            libelle="Réduire la taille du texte"
            actif={peutReduire(indice)}
            onPress={reduire}
            surCreme={surCreme}
          />
          <Text style={styles.taille} accessibilityLiveRegion="polite">
            {taille}
          </Text>
          <Bouton
            texte="A+"
            libelle="Agrandir la taille du texte"
            actif={peutAgrandir(indice)}
            onPress={agrandir}
            surCreme={surCreme}
          />
        </View>
      )}
    </>
  );
}

function Bouton({
  texte,
  libelle,
  actif,
  onPress,
  surCreme,
}: {
  texte: string;
  libelle: string;
  actif: boolean;
  onPress: () => void;
  surCreme: boolean;
}) {
  return (
    <TouchableOpacity
      style={[styles.bouton, surCreme && styles.boutonSurBlanc]}
      accessibilityRole="button"
      accessibilityLabel={libelle}
      accessibilityState={{ disabled: !actif }}
      disabled={!actif}
      onPress={onPress}
    >
      <Text
        style={[styles.lettre, !actif && styles.lettreInactive]}
        allowFontScaling={AUTORISER_POLICE_SYSTEME}
      >
        {texte}
      </Text>
    </TouchableOpacity>
  );
}

const styles = StyleSheet.create({
  attente: { flex: 1, justifyContent: 'center', alignItems: 'center', backgroundColor: '#fff' },
  rang: { flexDirection: 'row', alignItems: 'center', gap: 10, minHeight: 48, marginVertical: 6 },
  gauche: { flex: 1, minWidth: 0 },
  aa: {
    minWidth: 48,
    minHeight: 44,
    paddingHorizontal: 10,
    borderRadius: 12,
    backgroundColor: '#faf6f1',
    alignItems: 'center',
    justifyContent: 'center',
  },
  surCreme: { backgroundColor: '#fff' },
  aaOuvert: { backgroundColor: '#fbeeeb' },
  panneau: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    padding: 8,
    marginBottom: 12,
    borderRadius: 14,
    backgroundColor: '#faf6f1',
  },
  // 48 pt : au-dessus du minimum de 44, et le bouton grandit encore avec
  // la police système grâce au padding, sans hauteur figée.
  bouton: {
    minWidth: 60,
    minHeight: 48,
    paddingHorizontal: 14,
    paddingVertical: 8,
    borderRadius: 10,
    backgroundColor: '#fff',
    alignItems: 'center',
    justifyContent: 'center',
  },
  boutonSurBlanc: { backgroundColor: '#faf6f1' },
  taille: { flex: 1, textAlign: 'center', fontSize: 14, lineHeight: 20, color: '#6a605b' },
  lettre: { fontSize: 19, lineHeight: 25, fontWeight: '700', color: '#1a1a1a' },
  lettreInactive: { color: '#b9b2ab' },
});
