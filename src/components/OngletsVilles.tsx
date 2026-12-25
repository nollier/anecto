import React from 'react';
import { StyleSheet, Text, TouchableOpacity, View } from 'react-native';
import type { VilleDuChoix } from '../lib/choixDemain';
import { aLaVille, type OngletVille, type StatutOnglet } from '../lib/ongletsVilles';
import { texteDuTitre } from '../lib/tailleLecture';
import { t } from '../lib/textes';
import type { Anecdote } from '../types';

const TEXTES = {
  jour: 'villes.jour',
  aLire: 'villes.aLire',
  lue: 'villes.lue',
  vide: 'villes.vide',
} as const satisfies Record<StatutOnglet, string>;

/** Les deux villes du jour, côte à côte : on passe de l'une à l'autre sans quitter l'accueil. */
export default function OngletsVilles({
  onglets,
  affichee,
  onChoisir,
}: {
  onglets: OngletVille[];
  affichee: VilleDuChoix;
  onChoisir: (cle: VilleDuChoix) => void;
}) {
  return (
    <View style={styles.barre} accessibilityRole="tablist">
      {onglets.map(({ cle, ville, statut }) => {
        const active = cle === affichee;
        const texte = t(TEXTES[statut]);
        return (
          <TouchableOpacity
            key={cle}
            style={[styles.onglet, active && styles.ongletActif]}
            onPress={() => onChoisir(cle)}
            accessibilityRole="tab"
            accessibilityState={{ selected: active }}
            accessibilityLabel={`${ville}, ${texte}`}
          >
            <Text
              style={[styles.ville, active && styles.villeActive]}
              numberOfLines={1}
              // Un nom long rétrécit un peu avant d'être coupé.
              adjustsFontSizeToFit
              minimumFontScale={0.8}
            >
              {ville}
            </Text>
            <View style={styles.ligne}>
              {statut === 'aLire' && <View style={styles.point} />}
              <Text style={[styles.statut, statut === 'aLire' && styles.statutALire]}>
                {statut === 'lue' ? `✓ ${texte}` : texte}
              </Text>
            </View>
          </TouchableOpacity>
        );
      })}
    </View>
  );
}

/** En fin de lecture, tant que l'autre ville n'est pas lue. */
export function SuiteVille2({ anecdote, onOuvrir }: { anecdote: Anecdote; onOuvrir: () => void }) {
  return (
    <TouchableOpacity style={styles.suite} onPress={onOuvrir} accessibilityRole="button">
      <View style={styles.suiteTexte}>
        <Text style={styles.suiteLibelle}>{t('villes.suite', { ville: aLaVille(anecdote.city) })}</Text>
        <Text style={styles.suiteTitre}>{anecdote.title || texteDuTitre(anecdote)}</Text>
      </View>
      <Text style={styles.chevron}>›</Text>
    </TouchableOpacity>
  );
}

const styles = StyleSheet.create({
  barre: {
    flexDirection: 'row',
    gap: 3,
    padding: 3,
    borderRadius: 13,
    backgroundColor: '#f3efeb',
    marginBottom: 12,
  },
  // Hauteur minimale, pas fixe : elle suit la police du téléphone.
  onglet: {
    flex: 1,
    minWidth: 0,
    minHeight: 46,
    paddingVertical: 5,
    paddingHorizontal: 12,
    borderRadius: 10,
    justifyContent: 'center',
  },
  ongletActif: {
    backgroundColor: '#fff',
    shadowColor: '#3c281e',
    shadowOpacity: 0.18,
    shadowRadius: 3,
    shadowOffset: { width: 0, height: 1 },
    elevation: 2,
  },
  ville: { fontSize: 15, lineHeight: 19, fontWeight: '700', color: '#4d4844' },
  villeActive: { color: '#1a1a1a' },
  ligne: { flexDirection: 'row', alignItems: 'center', gap: 5 },
  point: { width: 7, height: 7, borderRadius: 4, backgroundColor: '#b3402f' },
  statut: { flexShrink: 1, fontSize: 12, lineHeight: 16, fontWeight: '600', color: '#666' },
  statutALire: { color: '#b3402f' },
  suite: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    minHeight: 60,
    marginTop: 22,
    paddingVertical: 10,
    paddingHorizontal: 16,
    borderRadius: 12,
    backgroundColor: '#fbeeeb',
  },
  suiteTexte: { flex: 1, minWidth: 0 },
  suiteLibelle: { fontSize: 13, lineHeight: 18, fontWeight: '600', color: '#b3402f' },
  suiteTitre: { fontSize: 16, lineHeight: 22, fontWeight: '700', color: '#1a1a1a' },
  chevron: { fontSize: 24, lineHeight: 26, color: '#b3402f' },
});
