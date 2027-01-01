import React, { type ReactNode } from 'react';
import { StyleSheet, Text, TouchableOpacity, View } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import type { Balade, BaladeEnCours, Endroit } from '../lib/autour';
import { t } from '../lib/textes';
import CarteEndroit from './CarteEndroit';

/** « Une balade ? », avec les durées qui ont assez de lieux. */
export function PropositionBalade({ balades, onPartir }: { balades: Balade[]; onPartir: (b: Balade) => void }) {
  return (
    <View style={styles.carte}>
      <Text style={styles.titre}>{t('balade.titre')}</Text>
      <Text style={styles.texte}>{t('balade.texte')}</Text>
      <View style={styles.choix}>
        {balades.map((b) => (
          <TouchableOpacity key={b.duree} style={styles.duree} accessibilityRole="button" onPress={() => onPartir(b)}>
            <Text style={styles.dureeTexte}>{t(b.duree === 30 ? 'balade.trente' : 'balade.soixante')}</Text>
            <Text style={styles.dureeLieux}>{t('balade.lieux', { nombre: b.etapes.length })}</Text>
          </TouchableOpacity>
        ))}
      </View>
    </View>
  );
}

/** La balade en cours : l'étape à rejoindre en grand, les autres en liste. */
export function SuiviBalade({
  balade,
  etapes,
  distance,
  gain,
  ouverture,
  onOuvrir,
  onAller,
  onArreter,
}: {
  balade: BaladeEnCours;
  etapes: Endroit[];
  /** Jusqu'à l'étape en cours. */
  distance?: string;
  /** Le macaron de l'étape en cours. */
  gain?: ReactNode;
  ouverture: string | null;
  onOuvrir: (id: string) => void;
  onAller: (index: number) => void;
  onArreter: () => void;
}) {
  const { index } = balade;
  const etape = etapes[index];
  const derniere = index === etapes.length - 1;

  if (!etape) {
    return (
      <View style={[styles.carte, styles.fin]}>
        <Ionicons name="flag" size={34} color="#b3402f" />
        <Text style={styles.titre}>{t('balade.finie')}</Text>
        <Text style={[styles.texte, styles.centre]}>{t('balade.finieTexte', { nombre: etapes.length })}</Text>
        <TouchableOpacity style={styles.principal} accessibilityRole="button" onPress={onArreter}>
          <Text style={styles.principalTexte}>{t('balade.revenir')}</Text>
        </TouchableOpacity>
      </View>
    );
  }

  const rang = t('balade.etape', { rang: index + 1, total: etapes.length });
  return (
    <View style={styles.suivi}>
      <Text style={styles.texte}>{t('balade.resume', { nombre: etapes.length, minutes: balade.minutes })}</Text>
      <CarteEndroit
        key={etape.cle}
        endroit={etape}
        surtitre={distance ? `${rang} · ${distance}` : rang}
        trajet
        gain={gain}
        ouverture={ouverture}
        onOuvrir={onOuvrir}
      />
      <TouchableOpacity style={styles.principal} accessibilityRole="button" onPress={() => onAller(index + 1)}>
        <Text style={styles.principalTexte}>{t(derniere ? 'balade.terminer' : 'balade.suivante')}</Text>
      </TouchableOpacity>
      <View style={[styles.carte, styles.liste]}>
        {etapes.map((e, i) => (
          <TouchableOpacity
            key={e.cle}
            style={[styles.ligne, i > 0 && styles.trait]}
            accessibilityRole="button"
            accessibilityState={{ selected: i === index }}
            accessibilityLabel={`${t('balade.etape', { rang: i + 1, total: etapes.length })}, ${e.nom}`}
            onPress={() => onAller(i)}
          >
            <View style={[styles.pastille, i <= index && styles.pastilleActive]}>
              <Text style={[styles.numero, i <= index && styles.numeroActif]}>{i < index ? '✓' : i + 1}</Text>
            </View>
            <Text style={[styles.nom, i === index && styles.nomActif]} numberOfLines={2}>
              {e.nom}
            </Text>
          </TouchableOpacity>
        ))}
      </View>
      <TouchableOpacity style={styles.arreter} accessibilityRole="button" onPress={onArreter}>
        <Text style={styles.arreterTexte}>{t('balade.arreter')}</Text>
      </TouchableOpacity>
    </View>
  );
}

const styles = StyleSheet.create({
  carte: { padding: 16, borderRadius: 16, borderWidth: 1, borderColor: '#e6e1db', backgroundColor: '#fff' },
  titre: { fontSize: 19, lineHeight: 25, fontWeight: '800', color: '#1a1a1a' },
  texte: { marginTop: 2, fontSize: 15, lineHeight: 21, color: '#4d4844' },
  centre: { textAlign: 'center' },
  choix: { flexDirection: 'row', gap: 10, marginTop: 14 },
  duree: {
    flex: 1,
    minHeight: 56,
    paddingVertical: 8,
    borderRadius: 12,
    backgroundColor: '#b3402f',
    alignItems: 'center',
    justifyContent: 'center',
  },
  dureeTexte: { fontSize: 17, lineHeight: 22, fontWeight: '700', color: '#fff' },
  dureeLieux: { fontSize: 13, lineHeight: 17, color: '#fff' },
  suivi: { gap: 14 },
  principal: {
    alignSelf: 'stretch',
    minHeight: 52,
    borderRadius: 12,
    backgroundColor: '#b3402f',
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: 16,
  },
  principalTexte: { fontSize: 17, fontWeight: '700', color: '#fff' },
  fin: { alignItems: 'center', gap: 10, paddingVertical: 26 },
  liste: { paddingVertical: 4 },
  ligne: { flexDirection: 'row', alignItems: 'center', gap: 12, minHeight: 52, paddingVertical: 8 },
  trait: { borderTopWidth: 1, borderTopColor: '#efeae4' },
  pastille: {
    width: 28,
    height: 28,
    borderRadius: 14,
    backgroundColor: '#efeae4',
    alignItems: 'center',
    justifyContent: 'center',
  },
  pastilleActive: { backgroundColor: '#b3402f' },
  numero: { fontSize: 14, fontWeight: '700', color: '#6a605b' },
  numeroActif: { color: '#fff' },
  nom: { flex: 1, minWidth: 0, fontSize: 16, lineHeight: 22, color: '#4d4844' },
  nomActif: { fontWeight: '700', color: '#1a1a1a' },
  arreter: { minHeight: 48, alignItems: 'center', justifyContent: 'center' },
  arreterTexte: { fontSize: 16, fontWeight: '600', color: '#6a605b' },
});
