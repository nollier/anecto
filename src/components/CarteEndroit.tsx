import React, { useState, type ReactNode } from 'react';
import { ActivityIndicator, Image, Linking, Platform, StyleSheet, Text, TouchableOpacity, View } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { lienPlan, lienTrajet, photosEndroit, type Endroit } from '../lib/autour';
import { alerteReseau } from '../lib/avisMagasin';
import { renduImage } from '../lib/imageAnecdote';
import { t } from '../lib/textes';
import { ENTETES_IMAGE } from './ImageAnecdote';

/** Un lieu : sa photo pour le reconnaître, le chemin, et ses histoires. */
export default function CarteEndroit({
  endroit,
  surtitre,
  trajet = false,
  basse = false,
  gain,
  ouverture,
  onOuvrir,
}: {
  endroit: Endroit;
  /** Distance, ou rang dans la balade. */
  surtitre?: string;
  /** Le bouton donne le chemin à pied plutôt que le lieu sur la carte. */
  trajet?: boolean;
  /** Photo moins haute : la carte reste visible au-dessus. */
  basse?: boolean;
  /** Le macaron à gagner ici. */
  gain?: ReactNode;
  ouverture: string | null;
  onOuvrir: (id: string) => void;
}) {
  const [echecs, setEchecs] = useState<string[]>([]);
  const photo = photosEndroit(endroit)
    .map((p) => ({ rendu: renduImage({ image: p }), epoque: p.type_vue === 'epoque' }))
    .find((p) => p.rendu && !echecs.includes(p.rendu.url));
  const rendu = photo?.rendu;

  function ouvrirPlan() {
    const lien = trajet ? lienTrajet(endroit, Platform.OS) : lienPlan(endroit, Platform.OS);
    Linking.openURL(lien).catch(() => alerteReseau(t('autour.erreurPlan')));
  }

  return (
    <View style={styles.carte}>
      {rendu && (
        <View>
          <Image
            source={{ uri: rendu.url, headers: ENTETES_IMAGE, cache: 'force-cache' }}
            style={[styles.photo, basse && styles.photoBasse]}
            resizeMode="cover"
            accessible
            accessibilityRole="image"
            accessibilityLabel={rendu.alt}
            onError={() => setEchecs((e) => [...e, rendu.url])}
          />
          {photo.epoque && <Text style={styles.epoque}>{t('autour.epoque')}</Text>}
        </View>
      )}
      <View style={styles.corps}>
        {rendu && (
          <Text
            style={styles.credit}
            numberOfLines={2}
            accessibilityRole="link"
            onPress={() => void Linking.openURL(rendu.urlSource).catch(() => undefined)}
          >
            {rendu.credit}
          </Text>
        )}
        <View style={styles.lieu}>
          <View style={styles.textes}>
            {!!surtitre && <Text style={styles.surtitre}>{surtitre}</Text>}
            <Text style={styles.nom} numberOfLines={3}>
              {endroit.nom}
            </Text>
            <Text style={styles.ville}>{endroit.ville}</Text>
          </View>
          <TouchableOpacity
            style={styles.plan}
            accessibilityRole="button"
            accessibilityLabel={t(trajet ? 'autour.trajetLabel' : 'autour.planLabel', { lieu: endroit.nom })}
            onPress={ouvrirPlan}
          >
            <Ionicons name="navigate-outline" size={18} color="#b3402f" />
            <Text style={styles.planTexte}>{t(trajet ? 'autour.trajet' : 'autour.plan')}</Text>
          </TouchableOpacity>
        </View>
        {endroit.histoires.map((h) => (
          <TouchableOpacity
            key={h.id}
            style={styles.histoire}
            accessibilityRole="button"
            accessibilityLabel={[h.titre, h.accroche, h.lue && t('autour.lue')].filter(Boolean).join(', ')}
            accessibilityState={{ busy: ouverture === h.id }}
            onPress={() => onOuvrir(h.id)}
          >
            <View style={styles.textes}>
              <Text style={[styles.histoireTitre, h.lue && styles.histoireLue]}>{h.titre}</Text>
              {h.lue ? (
                <Text style={styles.lue}>✓ {t('autour.lue')}</Text>
              ) : (
                !!h.accroche && (
                  <Text style={styles.accroche} numberOfLines={3}>
                    {h.accroche}
                  </Text>
                )
              )}
            </View>
            {ouverture === h.id ? (
              <ActivityIndicator size="small" />
            ) : (
              <Ionicons name="chevron-forward" size={18} color="#b3402f" />
            )}
          </TouchableOpacity>
        ))}
        {gain}
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  carte: { borderRadius: 16, borderWidth: 1, borderColor: '#e6e1db', backgroundColor: '#fff', overflow: 'hidden' },
  photo: { width: '100%', height: 168, backgroundColor: '#ece5de' },
  photoBasse: { height: 104 },
  epoque: {
    position: 'absolute',
    left: 10,
    bottom: 10,
    paddingHorizontal: 8,
    paddingVertical: 3,
    borderRadius: 8,
    overflow: 'hidden',
    backgroundColor: 'rgba(0,0,0,0.65)',
    color: '#fff',
    fontSize: 12,
    fontWeight: '600',
  },
  corps: { paddingHorizontal: 16 },
  credit: { marginTop: 6, fontSize: 11, lineHeight: 15, color: '#6a605b' },
  lieu: { flexDirection: 'row', alignItems: 'flex-start', gap: 12, paddingVertical: 14 },
  textes: { flex: 1, minWidth: 0 },
  surtitre: { fontSize: 14, lineHeight: 19, fontWeight: '700', color: '#b3402f' },
  nom: { marginTop: 2, fontSize: 18, lineHeight: 24, fontWeight: '800', color: '#1a1a1a' },
  ville: { fontSize: 14, lineHeight: 20, color: '#6a605b' },
  plan: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    minHeight: 44,
    paddingHorizontal: 12,
    borderRadius: 12,
    backgroundColor: '#fbeeeb',
  },
  planTexte: { fontSize: 14, fontWeight: '700', color: '#b3402f' },
  histoire: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    minHeight: 56,
    paddingVertical: 12,
    borderTopWidth: 1,
    borderTopColor: '#efeae4',
  },
  histoireTitre: { fontSize: 16, lineHeight: 22, fontWeight: '700', color: '#1a1a1a' },
  histoireLue: { fontWeight: '400', color: '#6a605b' },
  accroche: { marginTop: 2, fontSize: 15, lineHeight: 21, color: '#4d4844' },
  lue: { fontSize: 13, lineHeight: 18, color: '#6a605b' },
});
