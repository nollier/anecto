import React, { useEffect, useMemo, useRef } from 'react';
import { StyleSheet, Text, TouchableOpacity, View } from 'react-native';
import {
  Camera,
  GeoJSONSource,
  Images,
  Layer,
  Map as Carte,
  Marker,
  UserLocation,
  type CameraRef,
} from '@maplibre/maplibre-react-native';
import { Ionicons } from '@expo/vector-icons';
import { cadre, distanceM, type Endroit, type Position } from '../lib/autour';
import { FOND_DE_CARTE } from '../lib/fondDeCarte';
import { aPortee, cercle, typeLieu } from '../lib/macarons';
import type { Releve } from '../lib/position';
import { t } from '../lib/textes';
import { EPINGLES } from './dessinsLieux';

const ROUGE = '#b3402f';
const BLEU = '#1f6fb2';
const ZOOM_RUE = 15;
/** Assez près pour séparer deux lieux distants de 17 m, comme à la Grosse cloche. */
const ZOOM_MAX = 20;
/** De plus loin, des points suffisent : les dessins se chevaucheraient. */
const ZOOM_EPINGLES = 11;

/**
 * Les lieux sur un plan : gris à découvrir, cerclé de rouge à portée, rouge une
 * fois le macaron gagné. Une épingle qui en gênerait une autre s'efface ; un
 * point reste dessous, et elle revient en zoomant.
 *
 * Une balade montre ses étapes numérotées, reliées à vol d'oiseau : ce n'est
 * pas l'itinéraire, que donne « Y aller ».
 */
export default function CarteAutour({
  endroits,
  gagne,
  vises,
  ici,
  visible,
  choisi,
  onChoisir,
  onEchec,
  balade,
  hautLibre,
  basLibre,
}: {
  endroits: Endroit[];
  gagne: (e: Endroit) => boolean;
  /** Ce que la carte cadre en s'ouvrant. */
  vises: Position[];
  /** Où est le lecteur, s'il a donné l'accès. */
  ici: Releve | null;
  /** Le point bleu n'est suivi que si l'écran est visible. */
  visible: boolean;
  choisi: string | null;
  onChoisir: (cle: string) => void;
  onEchec: () => void;
  balade?: { etapes: Endroit[]; index: number };
  /** Hauteurs cachées par l'en-tête et par la fiche. */
  hautLibre: number;
  basLibre: number;
}) {
  const camera = useRef<CameraRef>(null);
  const zoom = useRef(ZOOM_RUE);
  const marges = { top: hautLibre + 30, right: 40, bottom: basLibre + 40, left: 40 };

  const points = useMemo<GeoJSON.FeatureCollection>(() => {
    const etapes = new Set(balade?.etapes.map((e) => e.cle));
    return {
      type: 'FeatureCollection',
      features: endroits
        .filter((e) => !etapes.has(e.cle))
        .map((e) => {
          const etat = gagne(e) ? 'gagne' : ici && aPortee(distanceM(ici, e), ici.precision) ? 'portee' : 'decouvrir';
          const enVue = e.cle === choisi;
          return {
            type: 'Feature',
            geometry: { type: 'Point', coordinates: [e.lng, e.lat] },
            properties: {
              cle: e.cle,
              epingle: `${typeLieu(e.nom)}-${etat}`,
              gagne: etat === 'gagne',
              choisi: enVue,
              // Le plus petit passe devant.
              rang: enVue ? 0 : etat === 'portee' ? 1 : etat === 'gagne' ? 2 : 3,
            },
          };
        }),
    };
  }, [endroits, choisi, balade, gagne, ici]);
  const boucle = useMemo<GeoJSON.Feature | null>(() => {
    if (!balade || balade.etapes.length < 2) return null;
    const sommets = balade.etapes.map((e) => [e.lng, e.lat]);
    return { type: 'Feature', geometry: { type: 'LineString', coordinates: sommets }, properties: {} };
  }, [balade]);
  const portee = useMemo<GeoJSON.Feature | null>(
    () => ici && { type: 'Feature', geometry: { type: 'Polygon', coordinates: [cercle(ici)] }, properties: {} },
    [ici],
  );

  // Le lieu choisi, ou l'étape suivante, reste visible au-dessus de la fiche.
  const vise = balade ? balade.etapes[balade.index] : endroits.find((e) => e.cle === choisi);
  const cleVisee = vise?.cle;
  useEffect(() => {
    if (!vise) return;
    camera.current?.easeTo({ center: [vise.lng, vise.lat], padding: marges, duration: 500 });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [cleVisee, basLibre]);

  function zoomer(pas: number) {
    zoom.current = Math.min(ZOOM_MAX, Math.max(3, zoom.current + pas));
    camera.current?.zoomTo(zoom.current, { duration: 250 });
  }

  return (
    <View style={styles.cadre}>
      <Carte
        style={styles.carte}
        mapStyle={FOND_DE_CARTE}
        attributionPosition={{ bottom: basLibre + 8, left: 8 }}
        logo={false}
        touchPitch={false}
        touchRotate={false}
        onDidFailLoadingMap={onEchec}
        onRegionDidChange={(e) => {
          zoom.current = e.nativeEvent.zoom;
        }}
      >
        <Camera
          ref={camera}
          maxZoom={ZOOM_MAX}
          initialViewState={
            vises.length > 1
              ? { bounds: cadre(vises), padding: marges }
              : { center: [vises[0].lng, vises[0].lat], zoom: ZOOM_RUE, padding: marges }
          }
        />
        <Images images={EPINGLES} />
        {portee && (
          <GeoJSONSource id="portee" data={portee}>
            <Layer id="portee-fond" type="fill" paint={{ 'fill-color': BLEU, 'fill-opacity': 0.13 }} />
            <Layer id="portee-bord" type="line" paint={{ 'line-color': BLEU, 'line-opacity': 0.5, 'line-width': 1 }} />
          </GeoJSONSource>
        )}
        {boucle && (
          <GeoJSONSource id="balade" data={boucle}>
            <Layer
              id="balade-trait"
              type="line"
              paint={{ 'line-color': ROUGE, 'line-width': 4, 'line-dasharray': [0.1, 2] }}
              layout={{ 'line-cap': 'round', 'line-join': 'round' }}
            />
          </GeoJSONSource>
        )}
        <GeoJSONSource
          id="lieux"
          data={points}
          hitbox={{ top: 16, right: 16, bottom: 16, left: 16 }}
          onPress={(e) => {
            // Deux lieux sous le doigt : toucher encore passe au suivant.
            const cles = e.nativeEvent.features.flatMap((f) => (typeof f.properties?.cle === 'string' ? [f.properties.cle] : []));
            const touches = [...new Set<string>(cles)].sort();
            const deja = choisi ? touches.indexOf(choisi) : -1;
            const cle = deja >= 0 ? touches[(deja + 1) % touches.length] : cles[0];
            if (cle) onChoisir(cle);
          }}
        >
          <Layer
            id="lieux-points"
            type="circle"
            paint={{
              'circle-color': ['case', ['get', 'gagne'], ROUGE, '#ffffff'],
              'circle-stroke-color': ['case', ['get', 'gagne'], '#ffffff', '#8d847d'],
              'circle-stroke-width': 2,
              'circle-radius': ['interpolate', ['linear'], ['zoom'], 5, 3, ZOOM_EPINGLES, 5],
            }}
          />
          <Layer
            id="lieux-epingles"
            type="symbol"
            minzoom={ZOOM_EPINGLES}
            layout={{
              'icon-image': ['get', 'epingle'],
              'icon-size': ['case', ['get', 'choisi'], 1.3, 1],
              'icon-padding': 0,
              'symbol-sort-key': ['get', 'rang'],
            }}
          />
        </GeoJSONSource>
        {visible && ici && <UserLocation minDisplacement={5} />}
        {balade?.etapes.map((e, i) => {
          const faite = gagne(e);
          return (
            <Marker key={e.cle} id={e.cle} lngLat={[e.lng, e.lat]}>
              <View style={[styles.etape, i === balade.index && styles.etapeActive, faite && styles.etapeFaite]}>
                <Text style={[styles.numero, faite && styles.numeroFait]}>{faite ? '✓' : i + 1}</Text>
              </View>
            </Marker>
          );
        })}
      </Carte>
      <View style={[styles.boutons, { top: hautLibre + 10 }]} pointerEvents="box-none">
        <Bouton icone="add" libelle={t('carte.agrandir')} onPress={() => zoomer(1)} />
        <Bouton icone="remove" libelle={t('carte.reduire')} onPress={() => zoomer(-1)} />
        {ici && (
          <Bouton
            icone="navigate-outline"
            couleur={BLEU}
            libelle={t('carte.recentrer')}
            onPress={() =>
              camera.current?.easeTo({ center: [ici.lng, ici.lat], zoom: ZOOM_RUE, padding: marges, duration: 500 })
            }
          />
        )}
      </View>
    </View>
  );
}

function Bouton({
  icone,
  couleur = '#1a1a1a',
  libelle,
  onPress,
}: {
  icone: keyof typeof Ionicons.glyphMap;
  couleur?: string;
  libelle: string;
  onPress: () => void;
}) {
  return (
    <TouchableOpacity style={styles.bouton} accessibilityRole="button" accessibilityLabel={libelle} onPress={onPress}>
      <Ionicons name={icone} size={22} color={couleur} />
    </TouchableOpacity>
  );
}

const styles = StyleSheet.create({
  cadre: { ...StyleSheet.absoluteFillObject },
  carte: { flex: 1 },
  boutons: { position: 'absolute', right: 14, gap: 8 },
  bouton: {
    width: 44,
    height: 44,
    borderRadius: 12,
    borderWidth: 1,
    borderColor: '#e6e1db',
    backgroundColor: '#fff',
    alignItems: 'center',
    justifyContent: 'center',
  },
  etape: {
    width: 34,
    height: 34,
    borderRadius: 17,
    borderWidth: 3,
    borderColor: ROUGE,
    backgroundColor: '#fff',
    alignItems: 'center',
    justifyContent: 'center',
  },
  etapeActive: { width: 44, height: 44, borderRadius: 22 },
  etapeFaite: { borderWidth: 2, borderColor: '#fff', backgroundColor: ROUGE },
  numero: { fontSize: 15, fontWeight: '800', color: ROUGE },
  numeroFait: { color: '#fff' },
});
