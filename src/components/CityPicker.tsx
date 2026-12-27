import React, { useEffect, useMemo, useState } from 'react';
import {
  ActivityIndicator,
  StyleSheet,
  Text,
  TextInput,
  TouchableOpacity,
  View,
} from 'react-native';
import { filtrerVilles, villesCouvertes } from '../lib/villes';
import { VilleCouverte } from '../types';
import DemandeVille from './DemandeVille';

interface Props {
  onChange: (ville: VilleCouverte) => void;
}

/**
 * Choix de la ville dans le catalogue de ce qu'Anecto sait servir.
 *
 * Avant, la recherche interrogeait Google Places : on pouvait donc choisir
 * n'importe quelle commune du monde, et se retrouver devant un écran vide.
 * Le catalogue vient maintenant de la base, et une ville absente ouvre une
 * demande plutôt qu'une impasse.
 */
export default function CityPicker({ onChange }: Props) {
  const [catalogue, setCatalogue] = useState<VilleCouverte[]>([]);
  const [chargement, setChargement] = useState(true);
  const [erreur, setErreur] = useState<string | null>(null);
  const [saisie, setSaisie] = useState('');
  const [demandeOuverte, setDemandeOuverte] = useState(false);

  useEffect(() => {
    charger();
  }, []);

  async function charger() {
    setChargement(true);
    setErreur(null);
    try {
      setCatalogue(await villesCouvertes());
    } catch (err) {
      setErreur(err instanceof Error ? err.message : 'Chargement impossible.');
    } finally {
      setChargement(false);
    }
  }

  const resultats = useMemo(() => filtrerVilles(catalogue, saisie), [catalogue, saisie]);
  const recherche = saisie.trim();
  const aucunResultat = !chargement && recherche.length > 0 && resultats.length === 0;

  if (chargement) {
    return (
      <View style={styles.chargement}>
        <ActivityIndicator />
      </View>
    );
  }

  if (erreur) {
    return (
      <View>
        <Text style={styles.erreur}>{erreur}</Text>
        <TouchableOpacity style={styles.secondaire} onPress={charger}>
          <Text style={styles.secondaireTexte}>Réessayer</Text>
        </TouchableOpacity>
      </View>
    );
  }

  return (
    <View>
      <TextInput
        style={styles.input}
        value={saisie}
        onChangeText={setSaisie}
        placeholder="Cherche ta ville"
        placeholderTextColor="#6a605b"
        autoCorrect={false}
        autoCapitalize="words"
        clearButtonMode="while-editing"
      />

      {/* Le catalogue s'affiche d'emblée, saisie vide : on voit ce qui existe
          avant même de chercher, plutôt qu'un champ muet. */}
      {resultats.length > 0 && (
        <View style={styles.liste}>
          {resultats.map((v) => (
            <TouchableOpacity
              key={v.place_id}
              style={styles.ligne}
              accessibilityRole="button"
              onPress={() => {
                setSaisie('');
                onChange(v);
              }}
            >
              <Text style={styles.ligneNom}>{v.ville}</Text>
            </TouchableOpacity>
          ))}
        </View>
      )}

      {/* L'échec de la recherche est le seul endroit où l'utilisateur a besoin
          d'aide. Le bouton y est plein, nomme sa ville, et annonce ce qui va
          se passer — un lien discret laisserait croire à une impasse. */}
      {aucunResultat && (
        <View style={styles.absente}>
          <Text style={styles.absenteTitre}>
            Anecto ne couvre pas encore {`«\u00a0${recherche}\u00a0»`}.
          </Text>
          <TouchableOpacity
            style={styles.demanderBtn}
            accessibilityRole="button"
            onPress={() => setDemandeOuverte(true)}
          >
            <Text style={styles.demanderBtnTexte}>Demander l'ajout de {recherche}</Text>
          </TouchableOpacity>
          <Text style={styles.absenteAide}>
            On te préviendra par e-mail dès que ses anecdotes seront prêtes.
          </Text>
        </View>
      )}

      <DemandeVille
        visible={demandeOuverte}
        saisie={recherche}
        onClose={() => setDemandeOuverte(false)}
        onDemandee={() => {
          setDemandeOuverte(false);
          setSaisie('');
        }}
      />
    </View>
  );
}

const styles = StyleSheet.create({
  chargement: { paddingVertical: 24, alignItems: 'center' },
  input: {
    borderWidth: 1.5,
    borderColor: '#e6e1db',
    borderRadius: 14,
    padding: 14,
    fontSize: 16,
    color: '#1a1a1a',
  },
  liste: {
    borderWidth: 1,
    borderColor: '#e6e1db',
    borderRadius: 14,
    marginTop: 8,
    overflow: 'hidden',
  },
  ligne: {
    paddingVertical: 13,
    paddingHorizontal: 14,
    borderBottomWidth: 1,
    borderBottomColor: '#f0ebe5',
  },
  ligneNom: { fontSize: 16, lineHeight: 21, fontWeight: '600', color: '#1a1a1a' },
  absente: {
    marginTop: 16,
    padding: 16,
    borderRadius: 14,
    backgroundColor: '#fbeeeb',
    gap: 12,
  },
  absenteTitre: { fontSize: 15, fontWeight: '600', color: '#1a1a1a' },
  absenteAide: { fontSize: 13, color: '#6a605b', lineHeight: 18 },
  demanderBtn: {
    backgroundColor: '#b3402f',
    paddingVertical: 15,
    paddingHorizontal: 18,
    borderRadius: 14,
    alignItems: 'center',
  },
  demanderBtnTexte: { color: '#fff', fontSize: 15, fontWeight: '700' },
  erreur: { fontSize: 14, color: '#b3402f', marginBottom: 12 },
  secondaire: {
    borderRadius: 14,
    padding: 14,
    alignItems: 'center',
    backgroundColor: '#fbeeeb',
  },
  secondaireTexte: { fontSize: 15, fontWeight: '700', color: '#b3402f' },
});
