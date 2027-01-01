import React from 'react';
import { Image, StyleSheet, Text, TouchableOpacity, View, type ImageSourcePropType } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { prochainPalier, paliers } from '../lib/macarons';
import { t } from '../lib/textes';

export type Affichage = 'carte' | 'liste';

/** Le haut de la carte et de la liste : la ville, ses macarons, et la balade. */
export default function EnteteAutour({
  ville,
  compte,
  total,
  onVille,
  onCarnet,
  affichage,
  onAffichage,
  balade,
}: {
  /** Null : aucun lieu à portée de marche. */
  ville: string | null;
  compte: number;
  total: number;
  /** Absent pendant une balade. */
  onVille?: () => void;
  onCarnet: () => void;
  affichage: Affichage;
  onAffichage: (a: Affichage) => void;
  /** Absente : pas assez de lieux autour. */
  balade?: { active: boolean; onPress: () => void };
}) {
  const prochain = prochainPalier(compte, total);
  const resume = prochain
    ? t('macaron.prochain', { reste: prochain - compte, palier: prochain })
    : t(paliers(total).length > 0 ? 'macaron.badgesGagnes' : 'macaron.aucunBadge');
  return (
    <View style={styles.entete}>
      <View style={styles.carte}>
        <TouchableOpacity
          style={styles.textes}
          accessibilityRole={onVille ? 'button' : 'text'}
          disabled={!onVille}
          accessibilityLabel={
            ville
              ? `${onVille ? t('carte.changerVille', { ville }) : ville}. ${t('carte.compte', { compte, total })}. ${resume}`
              : t('autour.choisirVille')
          }
          onPress={onVille}
        >
          <View style={styles.ligne}>
            <Text style={styles.ville} numberOfLines={1}>
              {ville ?? t('autour.titre')}
            </Text>
            {!!onVille && <Ionicons name="chevron-down" size={18} color="#b3402f" />}
            {!!ville && <Text style={styles.compte}>{t('carte.compte', { compte, total })}</Text>}
          </View>
          {ville ? (
            <>
              <View style={styles.jauge}>
                <View style={[styles.jaugePleine, { width: `${(100 * compte) / Math.max(1, total)}%` }]} />
              </View>
              <Text style={styles.resume}>{resume}</Text>
            </>
          ) : (
            <Text style={styles.resume}>{t('autour.introLoin')}</Text>
          )}
        </TouchableOpacity>
        {!!ville && (
          <TouchableOpacity style={styles.carnet} accessibilityRole="button" onPress={onCarnet}>
            <Ionicons name="journal-outline" size={24} color="#b3402f" />
            <Text style={styles.carnetTexte}>{t('carnet.court')}</Text>
          </TouchableOpacity>
        )}
      </View>
      <View style={styles.actions}>
        <View style={styles.bascule} accessibilityRole="tablist">
          {(['carte', 'liste'] as const).map((a) => (
            <TouchableOpacity
              key={a}
              style={[styles.choix, a === affichage && styles.choixActif]}
              accessibilityRole="tab"
              accessibilityState={{ selected: a === affichage }}
              onPress={() => onAffichage(a)}
            >
              <Text style={styles.choixTexte}>{t(a === 'carte' ? 'carte.versCarte' : 'carte.versListe')}</Text>
            </TouchableOpacity>
          ))}
        </View>
        {balade && (
          <TouchableOpacity
            style={[styles.balade, balade.active && styles.baladeActive]}
            accessibilityRole="button"
            onPress={balade.onPress}
          >
            <Text style={[styles.baladeTexte, balade.active && styles.baladeTexteActif]}>
              {t(balade.active ? 'balade.arreter' : 'carte.balade')}
            </Text>
          </TouchableOpacity>
        )}
      </View>
    </View>
  );
}

/** Une ligne de la liste. */
export function LigneLieu({
  image,
  nom,
  etat,
  distance,
  premiere,
  onPress,
}: {
  image: ImageSourcePropType;
  nom: string;
  etat: string;
  distance?: string;
  premiere: boolean;
  onPress: () => void;
}) {
  return (
    <TouchableOpacity
      style={[styles.lieu, !premiere && styles.trait]}
      accessibilityRole="button"
      accessibilityLabel={[nom, etat, distance].filter(Boolean).join(', ')}
      onPress={onPress}
    >
      <Image source={image} style={styles.epingle} />
      <View style={styles.lieuTextes}>
        <Text style={styles.lieuNom} numberOfLines={2}>
          {nom}
        </Text>
        <Text style={styles.resume}>{etat}</Text>
      </View>
      {!!distance && <Text style={styles.distance}>{distance}</Text>}
    </TouchableOpacity>
  );
}

const styles = StyleSheet.create({
  entete: { gap: 8 },
  carte: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    padding: 12,
    paddingLeft: 16,
    borderRadius: 16,
    borderWidth: 1,
    borderColor: '#e6e1db',
    backgroundColor: '#fff',
  },
  textes: { flex: 1, minWidth: 0, minHeight: 60, justifyContent: 'center' },
  ligne: { flexDirection: 'row', alignItems: 'center', gap: 4 },
  ville: { flexShrink: 1, fontSize: 20, lineHeight: 26, fontWeight: '800', color: '#1a1a1a' },
  compte: { marginLeft: 'auto', paddingLeft: 6, fontSize: 14, lineHeight: 19, fontWeight: '600', color: '#1a1a1a' },
  jauge: { height: 8, marginTop: 6, borderRadius: 4, overflow: 'hidden', backgroundColor: '#eae4dd' },
  jaugePleine: { height: 8, borderRadius: 4, backgroundColor: '#b3402f' },
  resume: { marginTop: 4, fontSize: 13, lineHeight: 18, color: '#6a605b' },
  carnet: {
    minWidth: 68,
    minHeight: 68,
    paddingHorizontal: 8,
    borderRadius: 12,
    gap: 3,
    backgroundColor: '#fbeeeb',
    alignItems: 'center',
    justifyContent: 'center',
  },
  carnetTexte: { fontSize: 13, fontWeight: '700', color: '#b3402f' },
  actions: { flexDirection: 'row', gap: 8 },
  bascule: { flexDirection: 'row', padding: 3, borderRadius: 13, backgroundColor: '#eae4dd' },
  choix: { minHeight: 44, paddingHorizontal: 16, borderRadius: 10, alignItems: 'center', justifyContent: 'center' },
  choixActif: { backgroundColor: '#fff' },
  choixTexte: { fontSize: 15, fontWeight: '700', color: '#1a1a1a' },
  balade: {
    flex: 1,
    minHeight: 50,
    paddingHorizontal: 10,
    borderRadius: 13,
    borderWidth: 1,
    borderColor: '#b3402f',
    backgroundColor: '#b3402f',
    alignItems: 'center',
    justifyContent: 'center',
  },
  baladeActive: { backgroundColor: '#fff' },
  baladeTexte: { fontSize: 15, fontWeight: '700', color: '#fff', textAlign: 'center' },
  baladeTexteActif: { color: '#b3402f' },
  lieu: { flexDirection: 'row', alignItems: 'center', gap: 12, minHeight: 64, paddingVertical: 10 },
  trait: { borderTopWidth: 1, borderTopColor: '#efeae4' },
  epingle: { width: 42, height: 42 },
  lieuTextes: { flex: 1, minWidth: 0 },
  lieuNom: { fontSize: 16, lineHeight: 21, fontWeight: '700', color: '#1a1a1a' },
  distance: { fontSize: 14, lineHeight: 19, color: '#6a605b' },
});
