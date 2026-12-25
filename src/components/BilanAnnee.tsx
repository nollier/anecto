import React, { useRef, useState } from 'react';
import {
  ActivityIndicator,
  Modal,
  Platform,
  StyleSheet,
  Text,
  TouchableOpacity,
  View,
  useWindowDimensions,
} from 'react-native';
import { captureRef } from 'react-native-view-shot';
import { HAUTEUR, LARGEUR, Reduite } from './PartageAnecdote';
import { chiffresBilan, libelleLues } from '../lib/bilan';
import { envoyerBilan, marquerBilanVu, type BilanMontrable } from '../lib/monBilan';
import { noter } from '../lib/mesure';
import { partagerImage } from '../lib/partage';
import { t } from '../lib/textes';

const serif = Platform.select({ ios: 'Georgia', default: 'serif' });

/** L'image à envoyer : même papier que la carte d'une anecdote. */
const Carte = React.forwardRef<View, { bilan: BilanMontrable }>(({ bilan }, ref) => (
  <View ref={ref} collapsable={false} style={carte.fond}>
    <View style={carte.filet} />
    <Text style={carte.entete} allowFontScaling={false}>{bilan.annee}</Text>
    <Text style={carte.titre} allowFontScaling={false} numberOfLines={3} adjustsFontSizeToFit>
      {t('bilan.titreImage', { ville: bilan.ville })}
    </Text>
    <Text style={carte.lues} allowFontScaling={false}>{bilan.lues}</Text>
    <Text style={carte.luesLibelle} allowFontScaling={false}>{libelleLues(bilan)}</Text>
    <View style={carte.lignes}>
      {chiffresBilan(bilan).map((c) => (
        <View key={c.libelle} style={carte.ligne}>
          <Text style={carte.valeur} allowFontScaling={false}>{c.valeur}</Text>
          <Text style={carte.libelle} allowFontScaling={false}>{c.libelle}</Text>
        </View>
      ))}
    </View>
    <View style={carte.pied}>
      <Text style={carte.marque} allowFontScaling={false}>Anecto</Text>
      <Text style={carte.promesse} allowFontScaling={false}>
        Une anecdote vraie sur ta ville, chaque jour.
      </Text>
      <Text style={carte.magasins} allowFontScaling={false}>Gratuit sur l'App Store et Google Play.</Text>
    </View>
  </View>
));

/**
 * « Ton année sur Bordeaux » : une carte à toucher, puis le bilan en grand,
 * avec de quoi l'envoyer.
 *
 * `onFerme` : sur l'accueil, la carte disparaît une fois ouverte ou écartée.
 * Absent dans l'Historique, où elle reste jusqu'au 10 janvier.
 */
export default function BilanAnnee({ bilan, onFerme }: { bilan: BilanMontrable; onFerme?: () => void }) {
  const [ouvert, setOuvert] = useState(false);
  const [capture, setCapture] = useState(false);
  const ref = useRef<View>(null);
  const { width, height } = useWindowDimensions();
  const echelle = Math.max(0.5, Math.min(1, (width - 48) / LARGEUR, (height - 230) / HAUTEUR));

  function ouvrir() {
    noter('bilan_ouvert', { annee: bilan.annee, origine: onFerme ? 'accueil' : 'historique' });
    void marquerBilanVu(bilan.annee);
    setOuvert(true);
  }

  function ecarter() {
    void marquerBilanVu(bilan.annee);
    onFerme?.();
  }

  function fermer() {
    setOuvert(false);
    onFerme?.();
  }

  async function partager() {
    if (capture) return;
    setCapture(true);
    try {
      const uri = await captureRef(ref, { format: 'png', width: 1080, height: 1920, result: 'tmpfile' });
      noter('bilan_partage', { forme: 'image', annee: bilan.annee });
      await partagerImage(uri, t('bilan.dialogue'));
    } catch (erreur) {
      console.error(erreur);
    } finally {
      setCapture(false);
    }
  }

  return (
    <>
      <View style={styles.carte}>
        <TouchableOpacity style={styles.carteTexte} accessibilityRole="button" onPress={ouvrir}>
          <Text style={styles.titre}>{t('bilan.titre', { ville: bilan.ville })}</Text>
          <Text style={styles.sousTitre}>{t('bilan.voir', { annee: bilan.annee })} ›</Text>
        </TouchableOpacity>
        {!!onFerme && (
          <TouchableOpacity
            style={styles.croix}
            accessibilityRole="button"
            accessibilityLabel={t('bilan.ecarter')}
            onPress={ecarter}
          >
            <Text style={styles.croixTexte}>✕</Text>
          </TouchableOpacity>
        )}
      </View>

      <Modal visible={ouvert} animationType="slide" presentationStyle="pageSheet" onRequestClose={fermer}>
        <View style={styles.modale}>
          <View style={styles.cadre}>
            <Reduite echelle={echelle}>
              <Carte ref={ref} bilan={bilan} />
            </Reduite>
          </View>
          <TouchableOpacity
            style={styles.principal}
            accessibilityRole="button"
            onPress={partager}
            disabled={capture}
          >
            {capture ? (
              <ActivityIndicator color="#fff" />
            ) : (
              <Text style={styles.principalTexte}>{t('bilan.partagerImage')}</Text>
            )}
          </TouchableOpacity>
          <TouchableOpacity style={styles.lien} accessibilityRole="button" onPress={() => envoyerBilan(bilan)}>
            <Text style={styles.secondaire}>{t('bilan.envoyerTexte')}</Text>
          </TouchableOpacity>
          <TouchableOpacity style={styles.lien} accessibilityRole="button" onPress={fermer}>
            <Text style={styles.fermer}>{t('bilan.fermer')}</Text>
          </TouchableOpacity>
        </View>
      </Modal>
    </>
  );
}

const carte = StyleSheet.create({
  fond: {
    width: LARGEUR,
    height: HAUTEUR,
    backgroundColor: '#faf6f1',
    paddingHorizontal: 28,
    paddingTop: 48,
    paddingBottom: 36,
    overflow: 'hidden',
  },
  filet: { width: 36, height: 3, backgroundColor: '#a8402f', marginBottom: 16 },
  entete: { fontSize: 13, fontWeight: '700', letterSpacing: 1.6, color: '#a8402f', marginBottom: 8 },
  titre: { fontFamily: serif, fontSize: 28, lineHeight: 34, color: '#161514' },
  lues: { fontFamily: serif, fontSize: 92, lineHeight: 100, color: '#a8402f', marginTop: 20 },
  luesLibelle: { fontSize: 17, lineHeight: 23, fontWeight: '700', color: '#161514' },
  lignes: { marginTop: 20, gap: 10 },
  ligne: { flexDirection: 'row', alignItems: 'baseline', gap: 10 },
  valeur: { fontFamily: serif, fontSize: 24, lineHeight: 30, color: '#a8402f', minWidth: 48 },
  libelle: { flex: 1, fontSize: 14.5, lineHeight: 20, color: '#3a3532' },
  pied: { marginTop: 'auto', borderTopWidth: 1, borderTopColor: '#e6e1db', paddingTop: 14 },
  marque: { fontFamily: serif, fontSize: 26, color: '#a8402f' },
  promesse: { fontSize: 13, lineHeight: 18, color: '#161514', marginTop: 4 },
  magasins: { fontSize: 11, color: '#6d635e', marginTop: 6 },
});

const styles = StyleSheet.create({
  carte: {
    flexDirection: 'row',
    alignItems: 'center',
    alignSelf: 'stretch',
    marginBottom: 16,
    borderRadius: 12,
    backgroundColor: '#22503f',
  },
  carteTexte: { flex: 1, minWidth: 0, paddingVertical: 14, paddingLeft: 16, paddingRight: 8 },
  titre: { fontFamily: serif, fontSize: 19, lineHeight: 25, color: '#fff' },
  sousTitre: { fontSize: 14, lineHeight: 19, fontWeight: '600', color: '#dcebe4', marginTop: 2 },
  croix: { width: 44, height: 44, marginRight: 4, alignItems: 'center', justifyContent: 'center' },
  croixTexte: { fontSize: 16, color: '#dcebe4' },
  modale: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: '#fff',
    padding: 24,
  },
  cadre: { borderRadius: 10, overflow: 'hidden', borderWidth: 1, borderColor: '#ece4da' },
  principal: {
    backgroundColor: '#a8402f',
    paddingVertical: 14,
    borderRadius: 11,
    alignItems: 'center',
    alignSelf: 'stretch',
    marginTop: 18,
  },
  principalTexte: { color: '#fff', fontSize: 16, fontWeight: '700' },
  lien: { minHeight: 44, justifyContent: 'center', alignSelf: 'stretch' },
  secondaire: { textAlign: 'center', color: '#a8402f', fontSize: 15, fontWeight: '600' },
  fermer: { textAlign: 'center', color: '#666', fontSize: 15 },
});
