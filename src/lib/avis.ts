import * as StoreReview from 'expo-store-review';

/**
 * Demande la fenêtre native de notation, sans question préalable.
 *
 * L'éligibilité (ancienneté, moment, quota) viendra plus tard. Tant que
 * `ACTIF` est faux, un appel ne montre rien. Rien dans l'app n'importe
 * cette fonction : `proposerAvisMagasin` reste le chemin déjà branché,
 * après un « J'adore » ou un partage.
 */
const ACTIF = false;

export async function demanderAvisSiEligible(): Promise<void> {
  if (!ACTIF) return;

  try {
    // Faux sur TestFlight et sur un appareil sans magasin.
    if (!(await StoreReview.isAvailableAsync())) return;
    await StoreReview.requestReview();
  } catch (erreur) {
    console.warn('Demande de note impossible', erreur);
  }
}
