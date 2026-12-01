import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import path from 'node:path';
import { test } from 'node:test';
import { fileURLToPath } from 'node:url';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');

const KEEP_NOTIFICATIONS = '-keep class expo.modules.notifications.** {*;}';

let configCache;

function configResolue() {
  if (configCache) return configCache;
  const stdout = execFileSync('npx', ['expo', 'config', '--json'], {
    cwd: root,
    encoding: 'utf8',
    env: { ...process.env, CI: '1', EXPO_NO_TELEMETRY: '1' },
    timeout: 120_000,
    maxBuffer: 16 * 1024 * 1024,
  });
  const debut = stdout.indexOf('{');
  const fin = stdout.lastIndexOf('}');
  assert.ok(debut >= 0 && fin > debut, 'expo config --json n’a pas renvoyé de JSON');
  const parsed = JSON.parse(stdout.slice(debut, fin + 1));
  configCache = parsed.expo ?? parsed;
  return configCache;
}

function pluginBuildProperties(config) {
  const plugins = config.plugins ?? [];
  const entree = plugins.find(
    (plugin) =>
      plugin === 'expo-build-properties' ||
      (Array.isArray(plugin) && plugin[0] === 'expo-build-properties')
  );
  assert.ok(entree, 'expo-build-properties est absent de la config Expo résolue');
  assert.ok(Array.isArray(entree), 'expo-build-properties n’a pas de configuration Android');
  return entree[1]?.android ?? {};
}

test('R8 est activé pour les builds release Android', () => {
  const android = pluginBuildProperties(configResolue());
  assert.equal(
    android.enableMinifyInReleaseBuilds,
    true,
    'enableMinifyInReleaseBuilds doit valoir true : c’est la clé que expo-build-properties 1.0.10 écrit dans gradle.properties pour minifyEnabled release'
  );
  assert.equal(
    android.enableProguardInReleaseBuilds,
    true,
    'enableProguardInReleaseBuilds (alias déprécié, encore accepté par le plugin du SDK 54) doit rester true'
  );
  assert.equal(
    android.enableShrinkResourcesInReleaseBuilds,
    true,
    'enableShrinkResourcesInReleaseBuilds doit rester activé avec la minification'
  );
});

test('la règle keep d’expo-notifications est injectée', () => {
  const android = pluginBuildProperties(configResolue());
  assert.equal(typeof android.extraProguardRules, 'string');
  assert.ok(
    android.extraProguardRules.includes(KEEP_NOTIFICATIONS),
    `extraProguardRules doit contenir ${KEEP_NOTIFICATIONS}`
  );
});
