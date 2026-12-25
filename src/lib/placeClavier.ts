/**
 * La hauteur que le clavier recouvre dans un écran à onglets.
 *
 * L'écran s'arrête au-dessus de la barre d'onglets : le clavier, lui, part du
 * bas du téléphone. Seule la partie qui dépasse la barre cache du contenu.
 */
export function placeDuClavier(hautDuClavier: number | null, hauteurFenetre: number, barre: number): number {
  if (hautDuClavier === null) return 0;
  return Math.max(0, Math.round(hauteurFenetre - barre - hautDuClavier));
}
