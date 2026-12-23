import { useContext, useEffect, useState } from 'react';
import { Keyboard, Platform, useWindowDimensions } from 'react-native';
import { BottomTabBarHeightContext } from '@react-navigation/bottom-tabs';
import { placeDuClavier } from '../lib/placeClavier';

/**
 * La place à laisser sous le contenu pendant qu'on écrit, et zéro le reste du
 * temps.
 *
 * Remplace `automaticallyAdjustKeyboardInsets` : sur iOS, React Native 0.81
 * laisse cette marge en place quand l'écran se recharge ou qu'un clavier
 * s'ouvre ailleurs (feuille de partage), et l'accueil défile alors dans le
 * vide (react-native#57755). Ici, hors saisie, il n'y a jamais de marge.
 */
export function usePlaceClavier(enSaisie: boolean): number {
  const barre = useContext(BottomTabBarHeightContext) ?? 0;
  const { height } = useWindowDimensions();
  const [haut, setHaut] = useState<number | null>(null);

  // À l'écoute avant la saisie : le champ prend le clavier dès qu'il apparaît.
  useEffect(() => {
    if (Platform.OS !== 'ios') return;
    const abonnements = [
      Keyboard.addListener('keyboardWillShow', (e) => setHaut(e.endCoordinates.screenY)),
      Keyboard.addListener('keyboardWillHide', () => setHaut(null)),
    ];
    return () => abonnements.forEach((a) => a.remove());
  }, []);

  return enSaisie ? placeDuClavier(haut, height, barre) : 0;
}
