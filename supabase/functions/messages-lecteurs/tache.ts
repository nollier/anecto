// Confier un message à Claude : une tâche programmée, lancée par API, vérifie
// la demande, écrit le brouillon et le dépose avec une clé à usage unique.
//
// Sa consigne est dans CONSIGNE-TACHE.md, à recopier à la main dans la tâche.
// Elle ne doit avoir aucun connecteur, donc pas d'accès à la base : le message vient
// d'un inconnu, et tout ce qu'il pourrait lui faire faire est un mauvais
// brouillon, que Nico relit. L'adresse du lecteur n'est jamais transmise.

import type { Message } from './contenu.ts';

const TENTATIVES = 3;
const DELAI_MS = 20_000;
const MESSAGE_MAX = 8000;
const NOTE_MAX = 1500;
const BROUILLON_MAX = 5000;

export interface Contexte {
  type?: string | null;
  appareil?: unknown;
  anecdote?: Record<string, unknown> | null;
}

export interface Redaction {
  /** Faux pour un hameçonnage, une publicité ou une notification. */
  lecteur: boolean;
  verification: string;
  brouillon: string;
}

export function masquer(texte: string): string {
  return texte
    .replace(/[^\s<>()"',;:]+@[^\s<>()"',;:]+\.[a-z]{2,}/gi, '[adresse]')
    .replace(/(?<!\d)(?:\+|00)?\d(?:[ .\-()]{0,2}\d){8,13}(?!\d)/g, '[numéro]');
}

/** Le texte transmis à la tâche. Tout y est une donnée, sauf la clé. */
export function texteTache(
  m: Pick<Message, 'source' | 'sujet' | 'message' | 'recu_at'>,
  cle: string,
  contexte: Contexte = {}
): string {
  return JSON.stringify(
    {
      cle,
      source: m.source,
      recu_le: m.recu_at,
      sujet: m.sujet ? masquer(m.sujet) : null,
      message: masquer(m.message).slice(0, MESSAGE_MAX),
      ...contexte,
    },
    null,
    2
  );
}

/** Lance la tâche, ou lève une erreur. Un refus (4xx) ne se réessaie pas. */
export async function lancerTache(
  acces: { url: string; jeton: string },
  texte: string,
  options: { fetch?: typeof fetch; pause?: number } = {}
): Promise<void> {
  const appeler = options.fetch ?? fetch;
  for (let i = 1; ; i++) {
    let statut = 0;
    try {
      const res = await appeler(acces.url, {
        method: 'POST',
        headers: {
          Authorization: `Bearer ${acces.jeton}`,
          'anthropic-version': '2023-06-01',
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({ text: texte }),
        signal: AbortSignal.timeout(DELAI_MS),
      });
      await res.body?.cancel();
      if (res.ok) return;
      statut = res.status;
    } catch (err) {
      // Délai dépassé : la tâche a pu démarrer. Au pire elle dépose deux fois,
      // et le second dépôt est refusé.
      console.error('Lancement de la tâche', err);
    }
    if ((statut >= 400 && statut < 500) || i === TENTATIVES) {
      throw new Error(`Tâche Claude non lancée (${statut || 'réseau'}).`);
    }
    await new Promise((ok) => setTimeout(ok, (options.pause ?? 1000) * i));
  }
}

/** Contrôle ce que la tâche dépose. Seul un email peut être mis à l'écart. */
export function lireDepot(body: Record<string, unknown>, source: Message['source']): Redaction | null {
  const net = (v: unknown) => (typeof v === 'string' ? v.replace(/\s*\u2014\s*/g, ', ').trim() : '');
  const verification = net(body.verification);
  const brouillon = net(body.brouillon);
  if (!verification || verification.length > NOTE_MAX) return null;
  if (body.lecteur === false) return source === 'email' ? { lecteur: false, verification, brouillon: '' } : null;
  if (!brouillon || brouillon.length > BROUILLON_MAX) return null;
  return { lecteur: true, verification, brouillon };
}

/** L'alerte part même sans Claude : Nico complète la réponse. */
export const SECOURS = {
  verification: "Claude n'a pas pu traiter ce message : rien n'est vérifié, et la réponse est un modèle à compléter.",
  brouillon: "Bonjour,\n\nMerci pour ton message, nous l'avons bien reçu.\n\nL'équipe Anecto",
};
