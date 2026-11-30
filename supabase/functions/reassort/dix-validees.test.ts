// Les scénarios SQL du réassort (complément, plafond, aucun lecteur sous le seuil).
// PostgreSQL local et le rôle postgres sont requis :
//   bash supabase/tests/run-reassort-dix-validees.sh

import { execFileSync } from 'node:child_process';
import { dirname, resolve } from 'node:path';
import { test } from 'node:test';
import { fileURLToPath } from 'node:url';

const root = resolve(dirname(fileURLToPath(import.meta.url)), '../../..');

test('réassort : dix validées, plafond, aucun lecteur à 3 ou moins', () => {
  execFileSync('bash', ['supabase/tests/run-reassort-dix-validees.sh'], {
    cwd: root,
    stdio: 'inherit',
  });
});
