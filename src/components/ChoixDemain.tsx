import React, { useEffect, useState } from 'react';
import { StyleSheet, Text, TouchableOpacity, View } from 'react-native';
import { choisirDemain, type ChoixDemain as Choix, type Proposition, type VilleDuChoix } from '../lib/choixDemain';
import { jourEtMois } from '../lib/anniversaire';
import { alerteReseau } from '../lib/avisMagasin';
import { t } from '../lib/textes';

function etiquette(p: Proposition, jour: string): string | null {
  const date = p.anniversaire ? jourEtMois(jour) : null;
  if (date) return t('demain.anniversaire', { date });
  return p.quiz ? t('quiz.etiquette') : null;
}

/**
 * Après la lecture : deux histoires, le lecteur garde celle de demain.
 *
 * Rien n'est obligatoire. Sans choix, demain suit la règle habituelle, et
 * l'histoire laissée de côté reviendra un autre jour.
 */
export default function ChoixDemain({
  choix,
  pour = 'principale',
  onChoisie,
}: {
  choix: Choix;
  pour?: VilleDuChoix;
  /** Le choix est enregistré : l'écran le garde si ce bloc est démonté. */
  onChoisie?: (id: string) => void;
}) {
  const [choisie, setChoisie] = useState(choix.choisie);
  useEffect(() => setChoisie(choix.choisie), [choix]);

  async function choisir(id: string) {
    if (id === choisie) return;
    const avant = choisie;
    setChoisie(id);
    if (!(await choisirDemain(choix.jour, id, pour))) {
      setChoisie(avant);
      alerteReseau(t('demain.erreur'));
      return;
    }
    onChoisie?.(id);
  }

  return (
    <View style={styles.bloc}>
      <Text style={styles.titre} accessibilityRole="header">{t('demain.titre')}</Text>
      <View accessibilityRole="radiogroup" style={styles.liste}>
        {choix.propositions.map((p) => {
          const active = p.id === choisie;
          const haut = etiquette(p, choix.jour);
          return (
            <TouchableOpacity
              key={p.id}
              style={[styles.option, active && styles.optionActive]}
              accessibilityRole="radio"
              accessibilityState={{ checked: active }}
              onPress={() => choisir(p.id)}
            >
              <View style={styles.optionTexte}>
                {!!haut && <Text style={styles.etiquette}>{haut}</Text>}
                <Text style={styles.histoire}>{p.texte}</Text>
              </View>
              <View style={[styles.rond, active && styles.rondActif]}>
                {active && <Text style={styles.coche}>✓</Text>}
              </View>
            </TouchableOpacity>
          );
        })}
      </View>
      <Text style={styles.note}>{t(choisie ? 'demain.choisie' : 'demain.aide')}</Text>
    </View>
  );
}

const styles = StyleSheet.create({
  bloc: { marginTop: 28 },
  titre: { fontSize: 18, lineHeight: 24, fontWeight: '700', color: '#1a1a1a' },
  liste: { gap: 10, marginTop: 12 },
  option: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    minHeight: 56,
    paddingVertical: 14,
    paddingHorizontal: 16,
    borderRadius: 12,
    borderWidth: 1.5,
    borderColor: '#e6e1db',
    backgroundColor: '#fff',
  },
  optionActive: { borderColor: '#b3402f', backgroundColor: '#fbeeeb' },
  optionTexte: { flex: 1, minWidth: 0 },
  etiquette: { fontSize: 13, lineHeight: 18, fontWeight: '700', color: '#b3402f', marginBottom: 2 },
  histoire: { fontSize: 16, lineHeight: 22, fontWeight: '600', color: '#1a1a1a' },
  rond: {
    width: 24,
    height: 24,
    borderRadius: 12,
    borderWidth: 1.5,
    borderColor: '#b9b2ab',
    alignItems: 'center',
    justifyContent: 'center',
  },
  rondActif: { borderColor: '#b3402f', backgroundColor: '#b3402f' },
  coche: { color: '#fff', fontSize: 14, lineHeight: 18, fontWeight: '800' },
  note: { fontSize: 13, lineHeight: 18, color: '#666', marginTop: 10 },
});
