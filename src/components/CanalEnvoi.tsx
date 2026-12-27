import React from 'react';
import { StyleSheet, Switch, Text, View } from 'react-native';
import { Ionicons } from '@expo/vector-icons';

const CANAUX = {
  push: { icone: 'notifications-outline', nom: 'Notification', libelle: 'Histoire du jour par notification' },
  email: { icone: 'mail-outline', nom: 'Email', libelle: 'Histoire du jour par email' },
  voisines: { icone: 'map-outline', nom: 'Villes voisines', libelle: 'Anecdotes des villes voisines' },
} as const;

/**
 * Un canal et son interrupteur, dans les Réglages comme après la première
 * lecture. Les villes voisines partagent la même ligne.
 */
export default function CanalEnvoi({
  canal,
  texte,
  actif,
  onChange,
  disabled,
}: {
  canal: keyof typeof CANAUX;
  texte: string;
  actif: boolean;
  onChange: (actif: boolean) => void;
  disabled?: boolean;
}) {
  const { icone, nom, libelle } = CANAUX[canal];
  return (
    <View style={styles.ligne}>
      <Ionicons name={icone} size={23} color="#b3402f" />
      <View style={styles.textes}>
        <Text style={styles.nom}>{nom}</Text>
        <Text style={styles.texte}>{texte}</Text>
      </View>
      <Switch
        value={actif}
        onValueChange={onChange}
        disabled={disabled}
        accessibilityLabel={libelle}
        {...COULEURS_INTERRUPTEUR}
      />
    </View>
  );
}

const COULEURS_INTERRUPTEUR = {
  trackColor: { true: '#b3402f', false: '#cfc8c1' },
  thumbColor: '#fff',
  ios_backgroundColor: '#cfc8c1',
};

const styles = StyleSheet.create({
  ligne: { flexDirection: 'row', alignItems: 'center', gap: 13, minHeight: 56, paddingVertical: 8 },
  textes: { flex: 1, minWidth: 0 },
  nom: { fontSize: 16, lineHeight: 21, fontWeight: '700', color: '#1a1a1a' },
  texte: { fontSize: 13, lineHeight: 18, color: '#6a605b', marginTop: 1 },
});
