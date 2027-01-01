import React from 'react';
import { Image, Modal, ScrollView, StyleSheet, Text, TouchableOpacity, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import type { Endroit } from '../lib/autour';
import { PORTEE_M, typeLieu } from '../lib/macarons';
import { t } from '../lib/textes';
import { MACARONS, MACARON_BALADE } from './dessinsLieux';

/** Ce que le lecteur peut faire du macaron d'un lieu, là où il se trouve. */
export type EtatMacaron = 'gagne' | 'portee' | 'loin' | 'sansPosition';

export function GainMacaron({
  etat,
  onValider,
  onCarnet,
}: {
  etat: EtatMacaron;
  onValider: () => void;
  onCarnet: () => void;
}) {
  if (etat === 'portee') {
    return (
      <View style={styles.gain}>
        <TouchableOpacity style={styles.principal} accessibilityRole="button" onPress={onValider}>
          <Text style={styles.principalTexte}>{t('macaron.jySuis')}</Text>
        </TouchableOpacity>
        <Text style={styles.note}>{t('macaron.surPlace')}</Text>
      </View>
    );
  }
  if (etat === 'gagne') {
    return (
      <View style={styles.gain}>
        <TouchableOpacity style={styles.gagne} accessibilityRole="button" onPress={onCarnet}>
          <Text style={styles.gagneTexte}>
            {t('macaron.gagne')} · {t('macaron.voirCarnet')}
          </Text>
        </TouchableOpacity>
      </View>
    );
  }
  return (
    <View style={styles.gain}>
      <Text style={styles.loin}>
        {etat === 'loin' ? t('macaron.approche', { metres: PORTEE_M }) : t('macaron.sansPosition')}
      </Text>
    </View>
  );
}

export type Fete =
  | { type: 'lieu'; endroit: Endroit; palier: string | null; suite: string }
  | { type: 'balade'; depart: string; arrivee: string; suite: string };

/** Le macaron qui vient d'être gagné, en grand. */
export function FeteMacaron({ fete, onSuite, onCarnet }: { fete: Fete; onSuite: () => void; onCarnet: () => void }) {
  const insets = useSafeAreaInsets();
  const lieu = fete.type === 'lieu' ? fete.endroit : null;
  const titre = fete.type === 'lieu' ? fete.endroit.nom : t('macaron.trajet', { depart: fete.depart, arrivee: fete.arrivee });
  return (
    <Modal visible animationType="fade" onRequestClose={onSuite}>
      <ScrollView
        style={styles.fond}
        contentContainerStyle={[styles.fete, { paddingTop: insets.top + 24, paddingBottom: insets.bottom + 24 }]}
      >
        <Image
          source={lieu ? MACARONS[typeLieu(lieu.nom)] : MACARON_BALADE}
          style={styles.grand}
          accessibilityIgnoresInvertColors
        />
        <Text style={styles.surtitre}>{t(lieu ? 'macaron.gagne' : 'macaron.baladeFinie')}</Text>
        <Text style={styles.titre} accessibilityRole="header">
          {titre}
        </Text>
        <Text style={styles.texte}>{lieu ? lieu.histoires[0]?.titre : t('macaron.baladeTexte')}</Text>
        {fete.type === 'lieu' && !!fete.palier && <Text style={styles.palier}>{fete.palier}</Text>}
        <TouchableOpacity style={[styles.principal, styles.suite]} accessibilityRole="button" onPress={onSuite}>
          <Text style={styles.principalTexte}>{fete.suite}</Text>
        </TouchableOpacity>
        <TouchableOpacity style={styles.lien} accessibilityRole="button" onPress={onCarnet}>
          <Text style={styles.gagneTexte}>{t('macaron.voirCarnet')}</Text>
        </TouchableOpacity>
      </ScrollView>
    </Modal>
  );
}

const styles = StyleSheet.create({
  gain: { paddingTop: 4, paddingBottom: 14, gap: 8 },
  principal: {
    alignSelf: 'stretch',
    minHeight: 52,
    borderRadius: 14,
    backgroundColor: '#b3402f',
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: 16,
  },
  principalTexte: { fontSize: 17, fontWeight: '800', color: '#fff' },
  note: { fontSize: 13, lineHeight: 18, color: '#6a605b', textAlign: 'center' },
  gagne: {
    minHeight: 48,
    borderRadius: 14,
    backgroundColor: '#fbeeeb',
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: 12,
  },
  gagneTexte: { fontSize: 16, fontWeight: '700', color: '#b3402f' },
  loin: {
    padding: 12,
    borderRadius: 14,
    overflow: 'hidden',
    backgroundColor: '#f1ece6',
    fontSize: 15,
    lineHeight: 21,
    fontWeight: '600',
    color: '#4d4844',
    textAlign: 'center',
  },
  fond: { flex: 1, backgroundColor: '#faf6f1' },
  fete: { flexGrow: 1, alignItems: 'center', justifyContent: 'center', paddingHorizontal: 28 },
  grand: { width: 236, height: 236, transform: [{ rotate: '-5deg' }] },
  surtitre: { marginTop: 26, fontSize: 16, lineHeight: 22, fontWeight: '700', color: '#b3402f' },
  titre: { marginTop: 4, fontSize: 28, lineHeight: 34, fontWeight: '800', color: '#1a1a1a', textAlign: 'center' },
  texte: { marginTop: 10, fontSize: 16, lineHeight: 23, color: '#4d4844', textAlign: 'center' },
  palier: {
    marginTop: 20,
    paddingHorizontal: 18,
    paddingVertical: 12,
    borderRadius: 14,
    overflow: 'hidden',
    backgroundColor: '#1f4e6e',
    fontSize: 16,
    lineHeight: 22,
    fontWeight: '700',
    color: '#fff',
    textAlign: 'center',
  },
  suite: { marginTop: 28 },
  lien: { minHeight: 48, marginTop: 6, alignItems: 'center', justifyContent: 'center', paddingHorizontal: 16 },
});
