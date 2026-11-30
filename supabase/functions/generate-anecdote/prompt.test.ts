// node --experimental-strip-types --test \
//   supabase/functions/generate-anecdote/prompt.test.ts
//
// Le prompt de rédaction doit rester lisible à 8 ans comme à 80.
// « non vulgarisé » est interdit. « termes techniques » ne passe que si
// la même consigne demande de les expliquer.

import { test } from 'node:test';
import assert from 'node:assert/strict';
import { existsSync, readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const RACINE = join(dirname(fileURLToPath(import.meta.url)), '../../..');

// Prompts système et utilisateur de la rédaction, fichiers importés compris.
// `relecture` n'a pas de prompt modèle ; on le lit quand même pour qu'une
// consigne de jargon ajoutée là fasse échouer le test. `arbitrage-relecture`
// n'est pas dans le dépôt : le fichier est ignoré tant qu'il n'existe pas.
const FICHIERS = [
  'supabase/functions/generate-anecdote/index.ts',
  'supabase/functions/generate-anecdote/plan.ts',
  'supabase/functions/generate-anecdote/qualite.ts',
  'supabase/functions/relecture/index.ts',
  'supabase/functions/arbitrage-relecture/index.ts',
];

function lire(relatif: string): string {
  return readFileSync(join(RACINE, relatif), 'utf8');
}

/** Passages où « termes techniques » n'est pas accompagné d'une explication. */
function termesTechniquesSansExplication(texte: string): string[] {
  const cible = 'termes techniques';
  const fautes: string[] = [];
  const bas = texte.toLowerCase();
  let depuis = 0;
  while (depuis < bas.length) {
    const i = bas.indexOf(cible, depuis);
    if (i < 0) break;
    const fenetre = texte.slice(Math.max(0, i - 180), Math.min(texte.length, i + cible.length + 180));
    if (!/expliqu/i.test(fenetre)) fautes.push(fenetre.replace(/\s+/g, ' ').trim());
    depuis = i + cible.length;
  }
  return fautes;
}

test('le prompt demande un langage simple et n’exige pas de jargon non expliqué', () => {
  const presents = FICHIERS.filter((f) => existsSync(join(RACINE, f)));
  assert.ok(presents.includes('supabase/functions/generate-anecdote/index.ts'));
  const tout = presents.map(lire).join('\n\n');

  assert.equal(
    tout.includes('non vulgarisé'),
    false,
    'le prompt contient « non vulgarisé »'
  );
  const sansExplication = termesTechniquesSansExplication(tout);
  assert.deepEqual(
    sansExplication,
    [],
    `« termes techniques » sans explication :\n${sansExplication.join('\n')}`
  );

  const redaction = lire('supabase/functions/generate-anecdote/index.ts');
  assert.match(
    redaction,
    /langage simple et vulgarisé, phrases courtes, compréhensible à 8 ans comme à 80/
  );
  assert.match(
    redaction,
    /Tout terme technique inévitable \(architecture, histoire, sciences\) est expliqué en quelques mots dans la phrase/
  );
  assert.match(redaction, /Pas d'infantilisation/);
  assert.doesNotMatch(redaction, /On ne simplifie pas pour le lecteur/);

  // Précision factuelle et format de sortie.
  assert.match(
    redaction,
    /N'écris aucune date, aucun chiffre, aucun nom propre qui ne figure pas dans le dossier/
  );
  assert.match(redaction, /180 à 250 mots/);
  assert.match(redaction, /jamais plus de \$\{MAX_BODY_CHARS\} caractères/);
  assert.match(tout, /export const MAX_CORPS_CHARS = 1800/);
  assert.doesNotMatch(tout, /2300/);
  assert.doesNotMatch(redaction, /240 à 400 mots/);
  assert.doesNotMatch(redaction, /au moins trois citations/);
  assert.match(
    redaction,
    /Jusqu'à trois citations, uniquement si elles sont recopiées mot pour mot d'une source consultée et citée\. Si aucune citation fiable n'est disponible, n'en mets aucune\. Une citation douteuse est pire qu'aucune citation\./
  );
  assert.match(
    redaction,
    /N'écris que ce que les sources disent clairement\. Une légende, une tradition ou un fait discuté est présenté comme tel \(« selon la tradition », « dit-on »\)\. Un chiffre ou une date incertaine est arrondi ou retiré\. Pas de superlatif \(« le plus », « le premier »\) sans source qui le dit\. Rien sur l'état actuel d'un lieu \(travaux, ouverture\) sans source datée de moins d'un an\./
  );
  assert.match(
    redaction,
    /N'invente jamais : si tu ne trouves pas de source fiable pour un fait, ne l'écris pas\./
  );
  assert.match(redaction, /"citations": \[\]/);
});
