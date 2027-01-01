import React from 'react';
import { Image, ScrollView, StyleSheet, Text, TouchableOpacity, View } from 'react-native';
import { useNavigation, useRoute, type RouteProp } from '@react-navigation/native';
import { paliers, typeLieu, type MacaronBalade } from '../lib/macarons';
import { t } from '../lib/textes';
import { MACARONS, MACARONS_VIDES, MACARON_BALADE, MACARON_BALADE_VIDE } from '../components/dessinsLieux';

export interface ParamsCarnet {
  ville: string;
  lieux: { cle: string; nom: string; gagne: boolean }[];
  balades: MacaronBalade[];
}

/** Les macarons d'une ville, gagnés d'abord, et ceux qui restent à gagner. */
export default function CarnetScreen() {
  const navigation = useNavigation<any>();
  const { ville, lieux, balades } = useRoute<RouteProp<{ Carnet: ParamsCarnet }, 'Carnet'>>().params;
  const compte = lieux.filter((l) => l.gagne).length;
  const badges = paliers(lieux.length);
  const tries = [...lieux.filter((l) => l.gagne), ...lieux.filter((l) => !l.gagne)];

  return (
    <ScrollView style={styles.fond} contentContainerStyle={styles.contenu}>
      <Text style={styles.titre} accessibilityRole="header">
        {t('carnet.titre')}
      </Text>
      <Text style={styles.sous}>
        {ville}, {t('carte.compte', { compte, total: lieux.length })}
      </Text>

      {badges.length > 0 && (
        <>
          <Text style={styles.section} accessibilityRole="header">
            {t('carnet.badges')}
          </Text>
          <View style={styles.badges}>
            {badges.map((p) => {
              const gagne = compte >= p;
              return (
                <View key={p} style={[styles.badge, gagne && styles.badgeGagne]} accessible>
                  <Text style={[styles.badgeNombre, gagne && styles.blanc]}>{p}</Text>
                  <Text style={[styles.badgeLieux, gagne && styles.blanc]}>{t('carnet.lieux')}</Text>
                  <Text style={[styles.badgeEtat, gagne && styles.blanc]}>
                    {gagne ? t('carnet.gagne') : t('carnet.encore', { reste: p - compte })}
                  </Text>
                </View>
              );
            })}
          </View>
        </>
      )}

      <Text style={styles.section} accessibilityRole="header">
        {t('carnet.balades')}
      </Text>
      {balades.length === 0 && (
        <View style={styles.balade}>
          <Image source={MACARON_BALADE_VIDE} style={styles.moyen} />
          <Text style={[styles.sous, styles.baladeTextes]}>{t('carnet.aucuneBalade')}</Text>
        </View>
      )}
      {balades.map((b) => (
        <View key={b.le} style={styles.balade}>
          <Image source={MACARON_BALADE} style={styles.moyen} />
          <View style={styles.baladeTextes}>
            <Text style={styles.baladeNom}>{t('macaron.trajet', { depart: b.depart, arrivee: b.arrivee })}</Text>
            <Text style={styles.sous}>{t('carnet.etapes', { nombre: b.etapes })}</Text>
          </View>
        </View>
      ))}

      <Text style={styles.section} accessibilityRole="header">
        {t('carnet.macarons')}
      </Text>
      <View style={styles.grille}>
        {tries.map((l) => (
          <TouchableOpacity
            key={l.cle}
            style={styles.case}
            accessibilityRole="button"
            accessibilityLabel={`${l.nom}, ${t(l.gagne ? 'macaron.gagne' : 'macaron.aDecouvrir')}`}
            onPress={() => navigation.popTo('Lieux', { choisi: l.cle })}
          >
            <Image source={(l.gagne ? MACARONS : MACARONS_VIDES)[typeLieu(l.nom)]} style={styles.petit} />
            <Text style={[styles.nom, l.gagne && styles.nomGagne]} numberOfLines={3}>
              {l.nom}
            </Text>
          </TouchableOpacity>
        ))}
      </View>
      <Text style={styles.note}>{t('carnet.telephone')}</Text>
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  fond: { flex: 1, backgroundColor: '#faf6f1' },
  contenu: { paddingHorizontal: 16, paddingTop: 8, paddingBottom: 40 },
  titre: { fontSize: 28, lineHeight: 34, fontWeight: '800', letterSpacing: -0.4, color: '#1a1a1a' },
  sous: { marginTop: 2, fontSize: 15, lineHeight: 21, color: '#6a605b' },
  section: { marginTop: 24, marginBottom: 10, fontSize: 18, lineHeight: 24, fontWeight: '800', color: '#1a1a1a' },
  badges: { flexDirection: 'row', gap: 10 },
  badge: {
    flex: 1,
    alignItems: 'center',
    paddingVertical: 14,
    paddingHorizontal: 6,
    borderRadius: 16,
    borderWidth: 1,
    borderStyle: 'dashed',
    borderColor: '#aaa19a',
    backgroundColor: '#f1ece6',
  },
  badgeGagne: { borderStyle: 'solid', borderColor: '#1f4e6e', backgroundColor: '#1f4e6e' },
  badgeNombre: { fontSize: 30, lineHeight: 34, fontWeight: '800', color: '#6a605b' },
  badgeLieux: { fontSize: 14, lineHeight: 19, fontWeight: '700', color: '#6a605b' },
  badgeEtat: { marginTop: 4, fontSize: 13, lineHeight: 18, color: '#6a605b' },
  blanc: { color: '#fff' },
  balade: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 14,
    marginBottom: 10,
    padding: 14,
    borderRadius: 16,
    borderWidth: 1,
    borderColor: '#e6e1db',
    backgroundColor: '#fff',
  },
  baladeTextes: { flex: 1, minWidth: 0 },
  baladeNom: { fontSize: 16, lineHeight: 22, fontWeight: '700', color: '#1a1a1a' },
  moyen: { width: 72, height: 72 },
  grille: { flexDirection: 'row', flexWrap: 'wrap', rowGap: 18 },
  case: { width: '33.33%', alignItems: 'center', gap: 6, paddingHorizontal: 4 },
  petit: { width: 92, height: 92 },
  nom: { fontSize: 13, lineHeight: 17, fontWeight: '600', color: '#6a605b', textAlign: 'center' },
  nomGagne: { color: '#1a1a1a' },
  note: { marginTop: 28, fontSize: 13, lineHeight: 18, color: '#6a605b', textAlign: 'center' },
});
