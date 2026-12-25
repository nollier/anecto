// PostgreSQL local et le rôle postgres sont requis.

import { execFileSync } from 'node:child_process';
import { test } from 'node:test';
import { fileURLToPath } from 'node:url';

test('messages des lecteurs : file, doublons, droits', () => {
  const script = fileURLToPath(new URL('../../tests/run-messages-lecteurs.sh', import.meta.url));
  execFileSync('bash', [script], { stdio: 'inherit' });
});
