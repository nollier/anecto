import React from 'react';
import { Platform } from 'react-native';
import DateTimePicker from '@react-native-community/datetimepicker';

/**
 * Le sélecteur d'heure du système : une roue dans la page sur iOS, le cadran
 * dans sa propre fenêtre sur Android. Toujours en 24 heures.
 */
export default function ChoixHeure({
  heure,
  onChange,
  onFerme,
}: {
  /** HH:MM */
  heure: string;
  onChange: (heure: string) => void;
  /** Android seulement : la fenêtre s'est refermée, avec ou sans choix. */
  onFerme: () => void;
}) {
  const [h, m] = heure.split(':').map(Number);
  return (
    <DateTimePicker
      value={new Date(new Date().setHours(h, m, 0, 0))}
      mode="time"
      is24Hour
      locale="fr-FR"
      themeVariant="light"
      display={Platform.OS === 'ios' ? 'spinner' : 'default'}
      onChange={(evenement, date) => {
        if (Platform.OS !== 'ios') onFerme();
        if (evenement.type !== 'set' || !date) return;
        const deux = (n: number) => String(n).padStart(2, '0');
        onChange(`${deux(date.getHours())}:${deux(date.getMinutes())}`);
      }}
    />
  );
}
