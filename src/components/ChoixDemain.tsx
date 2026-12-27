import React, { useEffect, useState } from 'react';
import { StyleSheet, Text, TouchableOpacity, View } from 'react-native';
import { choisirDemain, type ChoixDemain as Choix, type Proposition, type VilleDuChoix } from '../lib/choixDemain';
import { jourEtMois } from '../lib/anniversaire';
import { alerteReseau } from '../lib/avisMagasin';
import { annonceDemain, type CanauxReels } from '../lib/creneauxNotif';
import { etatPermission } from '../lib/notifications';
import { chargerReglageEnvoi } from '../lib/reglageEnvoi';
import { supabase } from '../lib/supabase';
import { espacesInsecables } from '../lib/lecture';
import { t } from '../lib/textes';

function etiquette(p: Proposition, jour: string): string | null {
  const date = p.anniversaire ? jourEtMois(jour) : null;
  if (date) return t('demain.anniversaire', { date });
  return p.quiz ? t('quiz.etiquette') : null;
}

const AUCUN_CANAL: CanauxReels = { heure: null, push: false, email: false };

/** Par où l'histoire arrivera demain. En cas d'échec, on ne promet rien. */
async function canauxReels(): Promise<CanauxReels> {
  try {
    const { data } = await supabase.auth.getSession();
    if (!data.session) return AUCUN_CANAL;
    const [reglage, permission] = await Promise.all([
      chargerReglageEnvoi(data.session.user.id),
      etatPermission(),
    ]);
    return {
      heure: reglage.heure,
      push: permission === 'accordee' && reglage.parPush !== false,
      email: reglage.parEmail === true,
    };
  } catch {
    return AUCUN_CANAL;
  }
}

/**
 * Après la lecture : deux histoires, le lecteur garde celle de demain.
 *
 * Rien n'est obligatoire. Sans choix, demain suit la règle habituelle, et
 * l'histoire laissée de côté reviendra un autre jour. Le choix fait, le bloc
 * devient un rendez-vous : le titre, l'heure, et de quoi changer d'avis.
 */
export default function ChoixDemain({
  choix,
  pour = 'principale',
  onChoisie,
  versionEnvoi = 0,
}: {
  choix: Choix;
  pour?: VilleDuChoix;
  /** Le choix est enregistré : l'écran le garde si ce bloc est démonté. */
  onChoisie?: (id: string) => void;
  /** Change quand l'heure ou les canaux ont pu changer. */
  versionEnvoi?: number;
}) {
  const [choisie, setChoisie] = useState(choix.choisie);
  useEffect(() => setChoisie(choix.choisie), [choix]);
  const [rouvert, setRouvert] = useState(false);

  // La notification et l'email n'annoncent que la ville principale.
  const [canaux, setCanaux] = useState<CanauxReels>(AUCUN_CANAL);
  useEffect(() => {
    if (pour === 'ville2') return;
    let actif = true;
    canauxReels().then((c) => actif && setCanaux(c));
    return () => {
      actif = false;
    };
  }, [pour, choix, versionEnvoi]);

  async function choisir(id: string) {
    setRouvert(false);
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

  const retenue = choix.propositions.find((p) => p.id === choisie);
  if (retenue && !rouvert) {
    const { titre, note } = annonceDemain(canaux);
    return (
      <View style={styles.bloc}>
        <View style={styles.rendezVous}>
          <Text style={styles.rendezVousQuand}>{titre}</Text>
          <Text style={styles.rendezVousTitre}>{espacesInsecables(retenue.texte)}</Text>
          <TouchableOpacity
            style={styles.changer}
            accessibilityRole="button"
            onPress={() => setRouvert(true)}
          >
            <Text style={styles.changerTexte}>{t('demain.changer')}</Text>
          </TouchableOpacity>
        </View>
        <Text style={styles.note}>{note}</Text>
      </View>
    );
  }

  return (
    <View style={styles.bloc}>
      <Text style={styles.titre} accessibilityRole="header">{t('demain.titre')}</Text>
      <Text style={styles.aide}>{t('demain.aide')}</Text>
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
                <Text style={styles.histoire}>{espacesInsecables(p.texte)}</Text>
              </View>
              <View style={[styles.rond, active && styles.rondActif]}>
                {active && <Text style={styles.coche}>✓</Text>}
              </View>
            </TouchableOpacity>
          );
        })}
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  bloc: { marginTop: 28 },
  titre: { fontSize: 19, lineHeight: 25, fontWeight: '800', color: '#1a1a1a' },
  aide: { fontSize: 14, lineHeight: 20, color: '#6a605b', marginTop: 4 },
  liste: { gap: 10, marginTop: 12 },
  option: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    minHeight: 60,
    paddingVertical: 14,
    paddingHorizontal: 16,
    borderRadius: 14,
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
  rendezVous: { paddingTop: 18, paddingHorizontal: 18, paddingBottom: 8, borderRadius: 16, backgroundColor: '#241a18' },
  rendezVousQuand: { fontSize: 14, lineHeight: 20, color: '#ecd6cd' },
  rendezVousTitre: { fontSize: 20, lineHeight: 26, fontWeight: '800', color: '#fff', marginTop: 2 },
  changer: { alignSelf: 'flex-start', minHeight: 44, justifyContent: 'center', marginTop: 4 },
  changerTexte: { fontSize: 15, lineHeight: 21, fontWeight: '700', color: '#ffc9b8' },
  note: { fontSize: 14, lineHeight: 20, color: '#6a605b', marginTop: 10 },
});
