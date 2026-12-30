// Faut-il inviter à mettre à jour ? Sans import : testé sous Node.

/** « Plus tard » vaut pour la journée : l'invitation revient le lendemain. */
export const DELAI_RAPPEL_MS = 20 * 60 * 60 * 1000;

function morceaux(version: string): number[] | null {
  if (!/^\d+(\.\d+)*$/.test(version)) return null;
  return version.split('.').map(Number);
}

/** Vrai si `installee` est plus ancienne que `disponible`. Illisible : faux, on se tait. */
export function estPlusAncienne(installee: string | null, disponible: string | null): boolean {
  const a = morceaux(installee ?? '');
  const b = morceaux(disponible ?? '');
  if (!a || !b) return false;
  for (let i = 0; i < Math.max(a.length, b.length); i++) {
    const ecart = (a[i] ?? 0) - (b[i] ?? 0);
    if (ecart !== 0) return ecart < 0;
  }
  return false;
}

/** Ce que le lecteur a écarté : quelle version, et quand. */
export interface Report {
  version: string;
  le: number;
}

export function lireReport(brut: string | null): Report | null {
  if (!brut) return null;
  try {
    const r = JSON.parse(brut);
    return typeof r?.version === 'string' && typeof r?.le === 'number' ? { version: r.version, le: r.le } : null;
  } catch {
    return null;
  }
}

export function doitInviter(
  installee: string | null,
  disponible: string | null,
  report: Report | null,
  maintenant: number = Date.now(),
): boolean {
  if (!estPlusAncienne(installee, disponible)) return false;
  // Une version plus récente que celle écartée se signale tout de suite.
  if (!report || report.version !== disponible) return true;
  // Une horloge reculée ne doit pas faire taire l'invitation pour de bon.
  return Math.abs(maintenant - report.le) >= DELAI_RAPPEL_MS;
}
