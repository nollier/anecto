import React, { useState } from 'react';
import { StyleSheet, Text, TouchableOpacity, View } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import CityPicker from './CityPicker';
import type { VilleCouverte } from '../types';

/** Un groupe de réglages : son titre, puis ses lignes sur une carte blanche. */
export function CarteReglages({ titre, children }: { titre: string; children: React.ReactNode }) {
  // Un trait entre deux lignes, jamais au bord de la carte.
  const lignes = React.Children.toArray(children);
  return (
    <View style={styles.groupe}>
      <Text style={styles.titre} accessibilityRole="header">
        {titre}
      </Text>
      <View style={styles.carte}>
        {lignes.map((ligne, i) => (
          <View key={i} style={i > 0 && styles.separee}>
            {ligne}
          </View>
        ))}
      </View>
    </View>
  );
}

/** Une ligne à toucher : une icône, un nom, et la valeur actuelle s'il y en a une. */
export function LigneReglage({
  icone,
  nom,
  valeur,
  ouverte,
  onPress,
  role = 'button',
  disabled,
}: {
  icone: keyof typeof Ionicons.glyphMap;
  nom: string;
  valeur?: string;
  /** Pour une ligne qui se déplie ; absent pour une simple action. */
  ouverte?: boolean;
  onPress: () => void;
  role?: 'button' | 'link';
  disabled?: boolean;
}) {
  const fleche =
    ouverte === undefined ? 'chevron-forward' : ouverte ? 'chevron-up' : 'chevron-down';
  return (
    <TouchableOpacity
      style={styles.ligne}
      accessibilityRole={role}
      accessibilityLabel={valeur ? `${nom}, ${valeur}` : nom}
      accessibilityState={{ expanded: ouverte, disabled }}
      onPress={onPress}
      disabled={disabled}
    >
      <Ionicons name={icone} size={23} color="#b3402f" />
      <View style={styles.textes}>
        <Text style={styles.nom}>{nom}</Text>
        {!!valeur && <Text style={styles.valeur}>{valeur}</Text>}
      </View>
      <Ionicons name={fleche} size={18} color="#6a605b" />
    </TouchableOpacity>
  );
}

/**
 * Une ville et, dépliée, le catalogue pour en changer. Repliée, la deuxième
 * ville ne montre pas tout le catalogue à qui n'en veut pas.
 */
export function LigneVille({
  nom,
  ville,
  onChange,
  vide,
  requise = false,
  aide,
  retirer,
}: {
  nom: string;
  ville: VilleCouverte | null;
  onChange: (ville: VilleCouverte | null) => void;
  /** Ce que dit la ligne tant qu'aucune ville n'est choisie. */
  vide: string;
  /** Sans ville, le catalogue reste ouvert : il n'y a rien d'autre à faire. */
  requise?: boolean;
  aide?: string;
  /** Le libellé pour s'en passer ; absent si la ville est obligatoire. */
  retirer?: string;
}) {
  const [depliee, setDepliee] = useState(false);
  const ouverte = depliee || (requise && !ville);

  function choisir(choix: VilleCouverte | null) {
    setDepliee(false);
    onChange(choix);
  }

  return (
    <View>
      <LigneReglage
        icone="location-outline"
        nom={nom}
        valeur={ville?.ville ?? vide}
        ouverte={ouverte}
        onPress={() => setDepliee(!ouverte)}
      />
      {ouverte && (
        <View style={styles.depliee}>
          {!!aide && <Text style={styles.aide}>{aide}</Text>}
          {!!retirer && !!ville && (
            <TouchableOpacity
              style={styles.retirer}
              accessibilityRole="button"
              onPress={() => choisir(null)}
            >
              <Text style={styles.retirerTexte}>{retirer}</Text>
            </TouchableOpacity>
          )}
          <CityPicker onChange={choisir} />
        </View>
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  groupe: { marginTop: 26 },
  titre: { fontSize: 19, lineHeight: 25, fontWeight: '800', color: '#1a1a1a', marginBottom: 10 },
  carte: {
    paddingHorizontal: 16,
    paddingVertical: 4,
    borderRadius: 16,
    borderWidth: 1,
    borderColor: '#e6e1db',
    backgroundColor: '#fff',
  },
  separee: { borderTopWidth: 1, borderTopColor: '#f0ebe5' },
  ligne: { flexDirection: 'row', alignItems: 'center', gap: 13, minHeight: 56, paddingVertical: 8 },
  // Nom et valeur passent l'un sous l'autre quand la place manque : ville au
  // nom long, ou police agrandie.
  textes: {
    flex: 1,
    minWidth: 0,
    flexDirection: 'row',
    flexWrap: 'wrap',
    alignItems: 'center',
    justifyContent: 'space-between',
    columnGap: 12,
  },
  nom: { fontSize: 16, lineHeight: 21, fontWeight: '700', color: '#1a1a1a' },
  valeur: { fontSize: 16, lineHeight: 21, fontWeight: '700', color: '#b3402f' },
  depliee: { paddingBottom: 14 },
  aide: { fontSize: 14, lineHeight: 20, color: '#6a605b', marginBottom: 8 },
  retirer: { alignSelf: 'flex-start', minHeight: 44, justifyContent: 'center', marginBottom: 8 },
  retirerTexte: { fontSize: 15, lineHeight: 21, fontWeight: '700', color: '#b3402f' },
});
