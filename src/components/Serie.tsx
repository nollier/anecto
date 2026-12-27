import React from 'react';
import { StyleSheet, Text, TouchableOpacity, View } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import type { Statistiques } from '../types';
import { nouveautesOuvertes } from '../lib/ouverture';
import { libelleJoker, semaineEnCours, semaineEnMots } from '../lib/serie';

/**
 * Ce que dit la flamme.
 *
 * « 1 jour d'affilée » sonne comme un échec alors que c'est un début, et
 * « Série interrompue » seul ne dit pas quoi faire : les deux cas méritent
 * leur phrase. `affilée` est une locution invariable, elle ne s'accorde pas.
 */
export function libelleSerie(stats: Statistiques): string {
  if (stats.serie === 0) return "Série interrompue · reprends aujourd'hui";
  if (stats.serie === 1) return 'Premier jour';
  return `${stats.serie} jours d'affilée`;
}

/**
 * La série et les anecdotes à rattraper, en une ligne au-dessus de l'histoire :
 * c'est ce qu'on vient vérifier en ouvrant l'app. Discrète malgré tout, Anecto
 * est un rituel de lecture, pas un tableau de bord. Le détail est en fin de
 * lecture (`FinDeLecture`).
 */
export function LigneSerie({ stats, onRattraper }: { stats: Statistiques; onRattraper: () => void }) {
  const cassee = stats.serie === 0;
  return (
    <View style={styles.ligne}>
      <View style={styles.flamme}>
        {!cassee && <Ionicons name="flame" size={18} color="#b3402f" />}
        <Text style={[styles.serie, cassee && styles.serieCassee]}>{libelleSerie(stats)}</Text>
      </View>
      {stats.non_lues > 0 && (
        <TouchableOpacity
          style={styles.pastille}
          accessibilityRole="button"
          accessibilityLabel={`${stats.non_lues} anecdote${stats.non_lues > 1 ? 's' : ''} à rattraper`}
          hitSlop={8}
          onPress={onRattraper}
        >
          <Text style={styles.pastilleTexte}>{stats.non_lues} à rattraper</Text>
          <Ionicons name="chevron-forward" size={14} color="#b3402f" />
        </TouchableOpacity>
      )}
    </View>
  );
}

/** Le joker en jeu se dit avant de lire : c'est la lecture qui sauve la série. */
export function JokerEnJeu({ stats }: { stats: Statistiques }) {
  const joker = nouveautesOuvertes() && stats.joker_en_jeu ? libelleJoker(stats) : null;
  return joker ? <Text style={styles.jokerEnJeu}>{joker}</Text> : null;
}

/** « C'est lu », la semaine en sept pastilles, puis le joker et le carnet. */
export function FinDeLecture({ stats, lus }: { stats: Statistiques; lus: string[] | null }) {
  const jours = lus && semaineEnCours(lus, stats.joker_jour);
  const joker = nouveautesOuvertes() && !stats.joker_en_jeu ? libelleJoker(stats) : null;
  const record =
    stats.serie > 1 && stats.serie >= stats.record
      ? "C'est ton record."
      : stats.serie > 0 && stats.record > stats.serie
        ? `Ton record : ${stats.record} jours.`
        : null;
  const pluriel = stats.total_lues > 1 ? 's' : '';
  const carnet =
    stats.total_lues > 0
      ? `${stats.total_lues} anecdote${pluriel} lue${pluriel}${stats.non_lues === 0 ? ', aucune oubliée' : ''}.`
      : null;
  const bilan = [record, carnet].filter(Boolean).join(' ');

  return (
    <View style={styles.fin}>
      <Text style={styles.finTitre} accessibilityRole="header">
        C'est lu.{stats.serie > 0 ? ` ${libelleSerie(stats)}.` : ''}
      </Text>
      {!!jours && (
        <View style={styles.semaine} accessible accessibilityLabel={semaineEnMots(jours)}>
          {jours.map((j) => (
            <View
              key={j.date}
              style={[styles.jour, j.etat === 'lu' && styles.jourLu, j.etat === 'joker' && styles.jourJoker]}
            >
              <Text
                style={[
                  styles.lettre,
                  j.etat === 'lu' && styles.lettreLue,
                  j.etat === 'joker' && styles.lettreJoker,
                ]}
                // Une pastille ronde ne grandit pas avec la police du téléphone.
                allowFontScaling={false}
              >
                {j.lettre}
              </Text>
            </View>
          ))}
        </View>
      )}
      {!!joker && <Text style={styles.note}>{joker}</Text>}
      {!!bilan && <Text style={styles.note}>{bilan}</Text>}
    </View>
  );
}

const styles = StyleSheet.create({
  ligne: { flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center', columnGap: 10, rowGap: 6 },
  flamme: { flexDirection: 'row', alignItems: 'center', gap: 5, flexShrink: 1 },
  serie: { flexShrink: 1, fontSize: 14, lineHeight: 18, fontWeight: '700', color: '#b3402f' },
  // Une série cassée n'est pas une alerte : elle perd la couleur, pas la place.
  serieCassee: { color: '#6a605b' },
  pastille: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 2,
    minHeight: 32,
    paddingLeft: 11,
    paddingRight: 7,
    borderRadius: 16,
    backgroundColor: '#fbeeeb',
  },
  pastilleTexte: { fontSize: 13, lineHeight: 18, fontWeight: '700', color: '#b3402f' },
  jokerEnJeu: { fontSize: 14, lineHeight: 20, color: '#6a605b', marginBottom: 10 },
  fin: { marginTop: 26, paddingTop: 24, borderTopWidth: 1, borderTopColor: '#e6e1db' },
  finTitre: { fontSize: 22, lineHeight: 28, fontWeight: '800', letterSpacing: -0.2, color: '#1a1a1a' },
  semaine: { flexDirection: 'row', justifyContent: 'space-between', maxWidth: 420, marginTop: 14, marginBottom: 2 },
  jour: {
    width: 36,
    height: 36,
    borderRadius: 18,
    borderWidth: 2,
    borderColor: '#e6e1db',
    alignItems: 'center',
    justifyContent: 'center',
  },
  jourLu: { borderColor: '#b3402f', backgroundColor: '#b3402f' },
  jourJoker: { borderColor: '#b3402f', borderStyle: 'dashed' },
  lettre: { fontSize: 14, fontWeight: '700', color: '#6a605b' },
  lettreLue: { color: '#fff' },
  lettreJoker: { color: '#b3402f' },
  note: { fontSize: 14, lineHeight: 20, color: '#6a605b', marginTop: 8 },
});
