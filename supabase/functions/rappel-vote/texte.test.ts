import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, readdirSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { CLOTURE_VOTE_1, texteRappelVote } from './texte.ts';

test('le push dit qu’il est automatique et signé du robot, avec la clôture', () => {
  const { title, body } = texteRappelVote();
  assert.match(title, /automatique/i);
  assert.match(`${title} ${body}`, /robot d'Anecto/);
  assert.match(body, /4 décembre/);
  assert.match(body, /23 h 59/);
  assert.match(body, /n'as pas encore voté/);
  assert.ok(title.length <= 50, title);
  assert.ok(body.length <= 140, body);
  assert.equal(`${title} ${body}`.includes('nollier.github.io'), false);
});

test('la clôture du texte est le 4 décembre 2026 à 23 h 59, heure de Paris', () => {
  assert.equal(Date.parse(CLOTURE_VOTE_1), Date.parse('2026-12-04T23:59:59+01:00') + 1000);
});

test('le cron du 2 décembre n’est pas dans les migrations', () => {
  const supabase = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');
  const migrations = readdirSync(path.join(supabase, 'migrations')).filter((f) => f.endsWith('.sql'));
  for (const fichier of migrations) {
    const sql = readFileSync(path.join(supabase, 'migrations', fichier), 'utf8');
    assert.equal(sql.includes('anecto-rappel-vote'), false, fichier);
    assert.equal(sql.includes('declencher_rappel_vote'), false, fichier);
  }
  const manuel = readFileSync(path.join(supabase, 'manuel/rappel-vote.cron.sql'), 'utf8');
  assert.match(manuel, /anecto-rappel-vote/);
  assert.match(manuel, /0 8 2 12 \*/);
  assert.match(manuel, /NON APPLIQUÉ/);
  assert.match(manuel, /dry_run":false/);
});
