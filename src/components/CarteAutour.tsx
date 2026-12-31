import React, { useEffect, useMemo, useRef } from 'react';
import { StyleSheet, Text, TouchableOpacity, View } from 'react-native';
import { Camera, GeoJSONSource, Layer, Map as Carte, Marker, UserLocation, type CameraRef } from '@maplibre/maplibre-react-native';
import { Ionicons } from '@expo/vector-icons';
import { cadre, decouvert, type Endroit, type Position } from '../lib/autour';
import { FOND_DE_CARTE } from '../lib/fondDeCarte';
import { t } from '../lib/textes';

const ROUGE = '#b3402f';

/**
 * Les lieux sur un plan : cercle blanc à découvrir, plein une fois découvert.
 * Une balade montre ses étapes numérotées, reliées à vol d'oiseau : ce n'est
 * pas l'itinéraire, que donne « Y aller ».
 */
export default function CarteAutour({
  endroits,
  vises,
  ici,
  suivreIci,
  choisi,
  onChoisir,
  onEchec,
  balade,
  basLibre,
}: {
  endroits: Endroit[];
  /** Ce que la carte cadre en s'ouvrant. */
  vises: Position[];
  /** Où est le lecteur, pour revenir à lui. */
  ici: Position | null;
  /** Le point bleu, en direct tant que l'écran est visible. */
  suivreIci: boolean;
  choisi: string | null;
  onChoisir: (cle: string) => void;
  onEchec: () => void;
  balade?: { etapes: Endroit[]; index: number };
  /** Hauteur cachée en bas par la fiche. */
  basLibre: number;
}) {
  const camera = useRef<CameraRef>(null);
  const marges = { top: 60, right: 40, bottom: basLibre + 40, left: 40 };

  const points = useMemo<GeoJSON.FeatureCollection>(
    () => ({
      type: 'FeatureCollection',
      features: (balade ? [] : endroits).map((e) => ({
        type: 'Feature',
        geometry: { type: 'Point', coordinates: [e.lng, e.lat] },
        properties: { cle: e.cle, decouvert: decouvert(e), choisi: e.cle === choisi },
      })),
    }),
    [endroits, choisi, balade],
  );
  const boucle = useMemo<GeoJSON.Feature | null>(() => {
    if (!balade) return null;
    const sommets = balade.etapes.map((e) => [e.lng, e.lat]);
    return { type: 'Feature', geometry: { type: 'LineString', coordinates: sommets }, properties: {} };
  }, [balade]);

  // Le lieu choisi, ou l'étape suivante, reste visible au-dessus de la fiche.
  const vise = balade ? balade.etapes[balade.index] : endroits.find((e) => e.cle === choisi);
  const cleVisee = vise?.cle;
  useEffect(() => {
    if (!vise) return;
    camera.current?.easeTo({ center: [vise.lng, vise.lat], padding: marges, duration: 500 });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [cleVisee, basLibre]);

  return (
    <View style={styles.cadre}>
      <Carte
        style={styles.carte}
        mapStyle={FOND_DE_CARTE}
        attributionPosition={{ top: 8, left: 8 }}
        logo={false}
        touchPitch={false}
        touchRotate={false}
        onDidFailLoadingMap={onEchec}
      >
        <Camera
          ref={camera}
          maxZoom={18}
          initialViewState={
            vises.length > 1
              ? { bounds: cadre(vises), padding: marges }
              : { center: [vises[0].lng, vises[0].lat], zoom: 15, padding: marges }
          }
        />
        {boucle && (
          <GeoJSONSource id="balade" data={boucle}>
            <Layer
              id="balade-trait"
              type="line"
              paint={{ 'line-color': ROUGE, 'line-width': 3, 'line-dasharray': [1, 1.5] }}
              layout={{ 'line-cap': 'round', 'line-join': 'round' }}
            />
          </GeoJSONSource>
        )}
        <GeoJSONSource
          id="lieux"
          data={points}
          hitbox={{ top: 16, right: 16, bottom: 16, left: 16 }}
          onPress={(e) => {
            const cle = e.nativeEvent.features[0]?.properties?.cle;
            if (typeof cle === 'string') onChoisir(cle);
          }}
        >
          <Layer
            id="lieux-points"
            type="circle"
            paint={{
              'circle-color': ['case', ['get', 'decouvert'], ROUGE, '#ffffff'],
              'circle-stroke-color': ['case', ['get', 'choisi'], '#1a1a1a', ROUGE],
              'circle-stroke-width': ['case', ['get', 'choisi'], 5, 3],
              'circle-radius': ['interpolate', ['linear'], ['zoom'], 8, 3, 12, 5, 15, 9],
            }}
          />
        </GeoJSONSource>
        {suivreIci && <UserLocation minDisplacement={5} />}
        {balade?.etapes.map((e, i) => (
          <Marker key={e.cle} id={e.cle} lngLat={[e.lng, e.lat]}>
            <View style={[styles.etape, i === balade.index && styles.etapeActive, i < balade.index && styles.etapeFaite]}>
              <Text style={[styles.numero, i !== balade.index && i >= balade.index && styles.numeroAVenir]}>
                {i < balade.index ? '✓' : i + 1}
              </Text>
            </View>
          </Marker>
        ))}
      </Carte>
      {ici && (
        <TouchableOpacity
          style={styles.recentrer}
          accessibilityRole="button"
          accessibilityLabel={t('carte.recentrer')}
          onPress={() => camera.current?.easeTo({ center: [ici.lng, ici.lat], zoom: 15, padding: marges, duration: 500 })}
        >
          <Ionicons name="locate" size={22} color={ROUGE} />
        </TouchableOpacity>
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  cadre: { ...StyleSheet.absoluteFillObject },
  carte: { flex: 1 },
  recentrer: {
    position: 'absolute',
    top: 12,
    right: 12,
    width: 46,
    height: 46,
    borderRadius: 23,
    borderWidth: 1,
    borderColor: '#e6e1db',
    backgroundColor: '#fff',
    alignItems: 'center',
    justifyContent: 'center',
  },
  etape: {
    width: 30,
    height: 30,
    borderRadius: 15,
    borderWidth: 2,
    borderColor: ROUGE,
    backgroundColor: '#fff',
    alignItems: 'center',
    justifyContent: 'center',
  },
  etapeActive: { width: 38, height: 38, borderRadius: 19, borderColor: '#fff', backgroundColor: ROUGE },
  etapeFaite: { borderColor: '#fff', backgroundColor: '#8a7f78' },
  numero: { fontSize: 15, fontWeight: '800', color: '#fff' },
  numeroAVenir: { color: ROUGE },
});
