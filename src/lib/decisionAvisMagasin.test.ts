// node --experimental-strip-types --test src/lib/decisionAvisMagasin.test.ts

import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  FUSEAU_DEFAUT,
  INTERVALLE_MS,
  JOURS_ANCIENNETE_MIN,
  colonneDemandeAbsente,
  datesDuJournal,
  demandeLaPlusRecente,
  fuseauDuProfil,
  journalRelancesIgnorable,
  peutDemanderAvis,
  premiereActivite,
  serieVientDePasserLeSeuil,
  type ContexteAvis,
} from './decisionAvisMagasin.ts';

const JOUR_MS = 24 * 60 * 60 * 1000;
const MAINTENANT = new Date('2026-11-30T11:00:00.000Z');

function nominal(partiel: Partial<ContexteAvis> = {}): ContexteAvis {
  return {
    maintenant: MAINTENANT,
    fuseau: 'Europe/Paris',
    premiereActivite: new Date('2026-10-01T11:00:00.000Z'),
    derniereDemande: null,
    relances: [],
    joursRelance: [],
    erreurSession: false,
    magasinDisponible: true,
    ...partiel,
  };
}

test('les seuils sont ceux demandés', () => {
  assert.equal(JOURS_ANCIENNETE_MIN, 7);
  assert.equal(INTERVALLE_MS, 90 * JOUR_MS);
  assert.equal(FUSEAU_DEFAUT, 'Europe/Paris');
});

test('6 jours civils d’ancienneté donne non, 7 donne oui', () => {
  // 24 nov. 23 h à Paris → 30 nov. 1 h 30 : six dates, moins de sept fois 24 h.
  const tot = new Date('2026-11-30T00:30:00.000Z');
  const sixJours = new Date('2026-11-24T22:00:00.000Z');
  assert.equal(peutDemanderAvis(nominal({ maintenant: tot, premiereActivite: sixJours })), false);

  // 23 nov. 23 h → 30 nov. 1 h 30 : sept dates, mais seulement six jours et quelques heures.
  const septJours = new Date('2026-11-23T22:00:00.000Z');
  assert.equal(peutDemanderAvis(nominal({ maintenant: tot, premiereActivite: septJours })), true);
});

test('sans lecture, la création du profil sert d’ancienneté', () => {
  const creation = new Date('2026-11-24T22:00:00.000Z');
  assert.equal(premiereActivite(null, creation), creation);
  assert.equal(premiereActivite(MAINTENANT, creation), MAINTENANT);
  assert.equal(premiereActivite(null, null), null);
  assert.equal(
    peutDemanderAvis(nominal({ premiereActivite: premiereActivite(null, creation) })),
    false
  );
  assert.equal(peutDemanderAvis(nominal({ premiereActivite: null })), false);
});

test('89 jours depuis la demande la plus récente donne non, 90 donne oui', () => {
  const recente = new Date(MAINTENANT.getTime() - 89 * JOUR_MS);
  const ancienne = new Date(MAINTENANT.getTime() - 200 * JOUR_MS);
  assert.equal(demandeLaPlusRecente(ancienne, recente)?.getTime(), recente.getTime());
  assert.equal(demandeLaPlusRecente(recente, null)?.getTime(), recente.getTime());
  assert.equal(
    peutDemanderAvis(nominal({ derniereDemande: demandeLaPlusRecente(ancienne, recente) })),
    false
  );
  assert.equal(
    peutDemanderAvis(nominal({ derniereDemande: new Date(MAINTENANT.getTime() - 90 * JOUR_MS) })),
    true
  );
});

test('une relance le jour même, dans le fuseau du profil, donne non', () => {
  assert.equal(peutDemanderAvis(nominal({ relances: [MAINTENANT] })), false);
  assert.equal(peutDemanderAvis(nominal({ joursRelance: ['2026-11-30'] })), false);

  // 29 nov. 23 h 30 UTC = 30 nov. 0 h 30 à Paris : c'est aujourd'hui.
  assert.equal(
    peutDemanderAvis(nominal({ relances: [new Date('2026-11-29T23:30:00.000Z')] })),
    false
  );
  // La veille au soir à Paris ne bloque pas le lendemain.
  assert.equal(
    peutDemanderAvis(nominal({ relances: [new Date('2026-11-29T21:00:00.000Z')] })),
    true
  );

  // 30 nov. 4 h UTC est le 30 à Paris et encore le 29 à New York.
  const maintenant = new Date('2026-11-30T05:30:00.000Z');
  const relance = new Date('2026-11-30T04:00:00.000Z');
  const base = nominal({ maintenant, relances: [relance], premiereActivite: new Date('2026-10-01T00:00:00.000Z') });
  assert.equal(peutDemanderAvis({ ...base, fuseau: 'Europe/Paris' }), false);
  assert.equal(peutDemanderAvis({ ...base, fuseau: 'America/New_York' }), true);
  assert.equal(peutDemanderAvis({ ...base, fuseau: null }), false);
});

test('une erreur de session donne non, le cas nominal donne oui', () => {
  assert.equal(peutDemanderAvis(nominal({ erreurSession: true })), false);
  assert.equal(peutDemanderAvis(nominal({ magasinDisponible: false })), false);
  assert.equal(peutDemanderAvis(nominal()), true);
});

test('le fuseau absent ou invalide retombe sur Paris', () => {
  assert.equal(fuseauDuProfil(null), 'Europe/Paris');
  assert.equal(fuseauDuProfil('  '), 'Europe/Paris');
  assert.equal(fuseauDuProfil('Pas/UnFuseau'), 'Europe/Paris');
  assert.equal(fuseauDuProfil('America/New_York'), 'America/New_York');
});

test('la série ne déclenche qu’au passage de 5', () => {
  assert.equal(serieVientDePasserLeSeuil(null, 8), false);
  assert.equal(serieVientDePasserLeSeuil(4, 5), true);
  assert.equal(serieVientDePasserLeSeuil(4, 8), true);
  assert.equal(serieVientDePasserLeSeuil(5, 5), false);
  assert.equal(serieVientDePasserLeSeuil(5, 9), false);
  assert.equal(serieVientDePasserLeSeuil(0, 4), false);
  assert.equal(serieVientDePasserLeSeuil(9, 2), false);
});

test('le journal absent s’ignore, une panne réseau non', () => {
  assert.equal(journalRelancesIgnorable('Could not find the table public.journal_relances in the schema cache', 'PGRST205'), true);
  assert.equal(journalRelancesIgnorable('relation "journal_relances" does not exist', '42P01'), true);
  assert.equal(journalRelancesIgnorable('TypeError: Network request failed'), false);
  assert.equal(colonneDemandeAbsente('column profiles.derniere_demande_avis does not exist', '42703'), true);
  assert.equal(colonneDemandeAbsente('column profiles.city does not exist', '42703'), false);
});

test('le journal se lit par sa date d’envoi', () => {
  const avecEnvoi = datesDuJournal([
    { envoye_at: '2026-11-30T08:00:00.000Z', created_at: '2026-10-01T08:00:00.000Z', id: 'x' },
  ]);
  assert.deepEqual(avecEnvoi.instants.map((d) => d.toISOString()), ['2026-11-30T08:00:00.000Z']);

  const seulementCree = datesDuJournal([{ created_at: '2026-11-30T08:00:00.000Z' }]);
  assert.equal(seulementCree.instants.length, 1);

  const jour = datesDuJournal([{ jour: '2026-11-30', libelle: 'rappel' }]);
  assert.deepEqual(jour.jours, ['2026-11-30']);
});
