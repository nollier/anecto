// Le rapport du matin, par email.
//
// Deux questions, tous les jours, auxquelles rien ne répondait sans ouvrir le
// tableau de bord : combien de gens ont lu leur anecdote hier, et qui est sur
// le point de manquer de matière.
//
// La seconde est celle qui coûte des lecteurs. Un profil qui épuise sa ville
// tombe sur « Rien à lire aujourd'hui », et ne revient pas le lendemain.
// Signalé trois anecdotes à l'avance, il reste le temps d'en produire — le
// réassort de 5 h ouvre le déclenchement, puis le complète dans la journée
// jusqu'à dix anecdotes validées.
//
// Une troisième question depuis le 30 septembre : la production a-t-elle
// fait son travail ? Demandé, obtenu, publiable, et pourquoi le reste a été
// écarté (`controle_production`).
//
// Les listes du rapport sont lues avec prudence (`?? []`) : la fonction SQL
// `rapport_quotidien` a longtemps différé entre la base et le dépôt
// (« J'adore » d'un côté, demandes et villes prêtes de l'autre), jusqu'à
// `rapport_quotidien_complet` qui les réunit. Si elles divergent de nouveau,
// le rapport part quand même, avec ce qu'il reçoit.
//
// Depuis le 10 octobre, trois ajouts (`suivi_quotidien`) : l'adresse des
// nouveaux comptes, ce que DeepSeek a consommé (jetons de la veille, et
// solde du compte relevé chaque matin : la différence est la dépense réelle),
// et les anecdotes qui attendent une relecture humaine, chacune avec un lien
// signé vers la page `relecture/` du site.
//
// Rien n'est marqué comme envoyé ici, contrairement aux autres alertes : un
// rapport quotidien se recalcule intégralement à chaque passage. S'il échoue,
// celui du lendemain le remplace, il n'y a rien à rattraper.

import { createClient } from 'npm:@supabase/supabase-js@^2';
import { envoyer, lireReglages } from './mail.ts';
import { corsHeaders, fail, json } from './http.ts';
import { DUREE_LIEN_MS, signer } from './signature.ts';

const ADMIN_SECRET = Deno.env.get('ANECTO_ADMIN_SECRET');
const DEEPSEEK_API_KEY = Deno.env.get('DEEPSEEK_API_KEY');
const DEEPSEEK_BASE_URL = (Deno.env.get('DEEPSEEK_BASE_URL') ?? 'https://api.deepseek.com').replace(/\/+$/, '');
const PAGE_RELECTURE = 'https://nollier.github.io/anecto/relecture/';
const SUPABASE_URL = Deno.env.get('SUPABASE_URL')!;
const SERVICE_ROLE_KEY = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!;

/** Le seuil d'alerte, en anecdotes jamais servies restant dans la ville. */
const STOCK_BAS = 3;

interface StockBas {
  email: string | null;
  ville: string;
  restantes: number;
}

interface NouvelleDemande {
  ville: string;
  email: string | null;
}

interface VillePrete {
  ville: string;
  anecdotes: number;
  prevenus: number;
}

interface Adore {
  ville: string;
  titre: string;
  combien: number;
}

interface Lot {
  ville: string;
  demandees: number;
  creees: number;
  publiables: number;
  /** Sujets choisis et sourcés, pas encore rédigés : le lot est en cours. */
  en_attente?: number;
  erreur: string | null;
  sautees: string[];
  /** Rien créé faute de source neuve : la ville est à court, pas le lot en défaut. */
  epuisee?: boolean;
}

interface Declenchement {
  ville: string;
  origine: string;
  statut: string;
  validees: number;
  demandees: number;
  tentatives: number;
  motif: string | null;
}

interface Controle {
  lots: Lot[];
  /** Villes que le réassort laisse en paix, et le jour où il les retentera. */
  epuisees?: Array<{ ville: string; reprise: string }>;
  corrigees: number;
  abandonnees: Array<{ ville: string; titre: string; motif: string }>;
  en_correction: number;
  /** Déclenchements ouverts, et plafonds atteints dans les sept jours. */
  declenchements?: Declenchement[];
}

interface Suivi {
  deepseek: {
    appels: number;
    jetons_entree: number;
    jetons_cache: number;
    jetons_sortie: number;
    par_etape: Array<{ etape: string; appels: number; jetons: number }>;
  };
  a_relire: Array<{ id: string; ville: string; titre: string; lien?: string }>;
  nouveaux_comptes: Array<{ email: string | null; ville: string | null }>;
  /** Créneaux de 15 min des dernières 24 h sans ligne dans notification_runs. */
  creneaux_notifications_manquants?: number;
}

/** Le solde du compte DeepSeek ce matin, et ce qu'il a perdu depuis la veille. */
interface Solde {
  devise: string;
  solde: number;
  depense: number | null;
}

// Un « J'adore » par anecdote et par lecteur : la liste d'une journée tient en
// quelques lignes. Le plafond est là pour le jour où ce ne sera plus vrai —
// un rapport de deux cents lignes ne se lit pas.
const MAX_ADORES_LISTES = 10;

// Le rapport ne donne que les comptes de la production : le détail des
// brouillons (raisons, motifs de rejet) est dans `lots_generation` et
// `anecdotes_a_valider`, pas dans un email.

interface Rapport {
  jour: string;
  lecteurs: number;
  anecdotes_lues: number;
  lecteurs_7j: number;
  profils: number;
  nouveaux_profils: number;
  villes_ouvertes: number;
  anecdotes_validees: number;
  brouillons: number;
  demandes_en_attente: number;
  stocks_bas: StockBas[];
  nouvelles_demandes?: NouvelleDemande[];
  villes_pretes?: VillePrete[];
  adores?: number;
  adores_detail?: Adore[];
}

function echapper(texte: string): string {
  return texte
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

/** « 4 septembre ». La date porte le rapport, l'année n'apporte rien. */
function jourLisible(jour: string): string {
  const [annee, mois, jourDuMois] = jour.split('-').map(Number);
  return new Date(Date.UTC(annee, mois - 1, jourDuMois)).toLocaleDateString('fr-FR', {
    day: 'numeric',
    month: 'long',
    timeZone: 'UTC',
  });
}

function accord(n: number, singulier: string, pluriel: string): string {
  return n > 1 ? pluriel : singulier;
}

/** Un lot est en défaut s'il a rendu moins que demandé, ou moins de publiables que de créées. */
function enDefaut(l: Lot): boolean {
  return !!l.erreur || l.creees < l.demandees || l.publiables < l.creees;
}

/** Le symbole d'un lot : en cours tant que des sujets attendent d'être rédigés. */
function etat(l: Lot): string {
  if ((l.en_attente ?? 0) > 0 && !l.erreur) return '⏳';
  if (l.epuisee) return '∅';
  return enDefaut(l) ? '⚠' : '✓';
}

function suiteLot(l: Lot): string {
  if (l.epuisee) return ' : plus aucune source neuve, ville épuisée';
  const n = l.en_attente ?? 0;
  return n > 0 ? `, ${n} en rédaction` : '';
}

/** « 1,2 M », « 340 k » : un ordre de grandeur suffit. */
function jetons(n: number): string {
  if (n >= 1_000_000) return `${(n / 1_000_000).toLocaleString('fr-FR', { maximumFractionDigits: 1 })} M`;
  if (n >= 1_000) return `${Math.round(n / 1_000)} k`;
  return String(n);
}

function argent(n: number, devise: string): string {
  return `${n.toLocaleString('fr-FR', { minimumFractionDigits: 2, maximumFractionDigits: 2 })} ${devise}`;
}

/** Les lignes texte du suivi, reprises telles quelles dans le HTML. */
function lignesSuivi(
  s: Suivi | null,
  solde: Solde | null
): { comptes: string[]; deepseek: string[]; relire: string[]; notifications: string | null } {
  const comptes = (s?.nouveaux_comptes ?? []).map((c) => `${c.email ?? 'compte sans adresse'}${c.ville ? ` (${c.ville})` : ''}`);
  const d = s?.deepseek;
  const deepseek: string[] = [];
  if (d) {
    deepseek.push(
      `${d.appels} ${accord(d.appels, 'appel', 'appels')} : ${jetons(d.jetons_entree)} jetons lus (dont ${jetons(d.jetons_cache)} en cache), ${jetons(d.jetons_sortie)} écrits.`
    );
    if (d.par_etape.length > 0) {
      deepseek.push(d.par_etape.map((e) => `${e.etape} ${jetons(e.jetons)}`).join(' · '));
    }
  }
  if (solde) {
    deepseek.push(
      `Solde : ${argent(solde.solde, solde.devise)}${
        solde.depense !== null ? ` (${solde.depense >= 0 ? '−' : '+'}${argent(Math.abs(solde.depense), solde.devise)} depuis hier)` : ''
      }.`
    );
  } else if (DEEPSEEK_API_KEY) {
    deepseek.push('Solde indisponible ce matin.');
  }
  const relire = (s?.a_relire ?? []).map((a) => `${a.ville} — ${a.titre}${a.lien ? ` : ${a.lien}` : ''}`);
  const manquants = s?.creneaux_notifications_manquants;
  const notifications =
    typeof manquants === 'number'
      ? `Notifications : ${manquants} ${accord(manquants, 'créneau', 'créneaux')} de 15 min sans passage sur 24 h${manquants > 0 ? ' ⚠' : ''}.`
      : null;
  return { comptes, deepseek, relire, notifications };
}

function corps(r: Rapport, c: Controle | null, s: Suivi | null, solde: Solde | null): { texte: string; html: string } {
  const suivi = lignesSuivi(s, solde);
  const date = jourLisible(r.jour);
  const nouvellesDemandesListe = r.nouvelles_demandes ?? [];
  const villesPretesListe = r.villes_pretes ?? [];
  const adores = r.adores ?? 0;
  const adoresDetail = r.adores_detail ?? [];

  // Le taux dit ce que le compte brut cache : onze lecteurs sur douze profils
  // et onze sur deux cents ne se pilotent pas pareil.
  const taux = r.profils > 0 ? Math.round((r.lecteurs / r.profils) * 100) : 0;

  const lignes: string[] = [
    `Hier, ${date} :`,
    '',
    `${r.lecteurs} ${accord(r.lecteurs, 'lecteur a lu', 'lecteurs ont lu')} leur anecdote, sur ${r.profils} ${accord(r.profils, 'profil', 'profils')} (${taux} %).`,
    `${r.anecdotes_lues} ${accord(r.anecdotes_lues, 'anecdote lue', 'anecdotes lues')} en tout, rattrapages compris.`,
    `${r.lecteurs_7j} ${accord(r.lecteurs_7j, 'lecteur actif', 'lecteurs actifs')} sur sept jours.`,
  ];

  if (r.nouveaux_profils > 0) {
    lignes.push(
      `${r.nouveaux_profils} ${accord(r.nouveaux_profils, 'nouveau compte', 'nouveaux comptes')}.`
    );
  }
  if (suivi.comptes.length > 0) {
    lignes.push(...suivi.comptes.map((c) => `  ${c}`));
  }

  // Le seul signal positif que le lecteur sache émettre. L'alerte retours
  // l'écarte volontairement, faute de commentaire à traiter : sans cette
  // ligne, il ne se lit nulle part.
  if (adores > 0) {
    lignes.push(
      '',
      `${adores} « J'adore » sur ${adoresDetail.length} ${accord(adoresDetail.length, 'anecdote', 'anecdotes')} :`,
      ...adoresDetail
        .slice(0, MAX_ADORES_LISTES)
        .map((a) => `  ${a.ville} — ${a.titre}${a.combien > 1 ? ` (${a.combien})` : ''}`)
    );
    if (adoresDetail.length > MAX_ADORES_LISTES) {
      lignes.push(`  et ${adoresDetail.length - MAX_ADORES_LISTES} autres.`);
    }
  }

  lignes.push('', `Stock : ${r.anecdotes_validees} anecdotes validées sur ${r.villes_ouvertes} villes.`);

  if (r.brouillons > 0) {
    lignes.push(
      `${r.brouillons} ${accord(r.brouillons, 'brouillon attend', 'brouillons attendent')} une relecture : select * from anecdotes_a_valider;`
    );
  }
  if (r.demandes_en_attente > 0) {
    lignes.push(
      `${r.demandes_en_attente} ${accord(r.demandes_en_attente, 'demande de ville', 'demandes de ville')} en attente.`
    );
  }

  if (nouvellesDemandesListe.length > 0) {
    lignes.push(
      '',
      `${nouvellesDemandesListe.length} ${accord(nouvellesDemandesListe.length, 'nouvelle demande de ville', 'nouvelles demandes de ville')} hier :`,
      ...nouvellesDemandesListe.map((d) => `  ${d.ville} (${d.email ?? 'compte sans adresse'})`),
      'Production automatique lancée.'
    );
  }

  if (villesPretesListe.length > 0) {
    lignes.push(
      '',
      `${villesPretesListe.length} ${accord(villesPretesListe.length, 'ville prête', 'villes prêtes')} hier, lecteur(s) prévenu(s) :`,
      ...villesPretesListe.map(
        (v) =>
          `  ${v.ville} — ${v.anecdotes} ${accord(v.anecdotes, 'anecdote validée', 'anecdotes validées')}, ${v.prevenus} ${accord(v.prevenus, 'lecteur prévenu', 'lecteurs prévenus')}`
      )
    );
  }

  if (r.stocks_bas.length > 0) {
    lignes.push(
      '',
      `⚠ ${r.stocks_bas.length} ${accord(r.stocks_bas.length, 'lecteur arrive', 'lecteurs arrivent')} au bout de ${accord(r.stocks_bas.length, 'sa ville', 'leur ville')} :`,
      ...r.stocks_bas.map(
        (s) =>
          `  ${s.ville} — ${s.restantes} ${accord(s.restantes, 'anecdote', 'anecdotes')} non ${accord(s.restantes, 'servie', 'servies')} (${s.email ?? 'compte sans adresse'})`
      ),
      '',
      'Réassort automatique à 5 h, dès que les brouillons de la ville sont corrigés ou rejetés.'
    );
  } else {
    lignes.push('', 'Aucun lecteur à moins de quatre anecdotes de la fin de sa ville.');
  }

  if (c) {
    lignes.push('', 'Contrôle production (24 h) :');
    if (c.lots.length === 0) {
      lignes.push('  Aucun lot lancé.');
    }
    for (const l of c.lots) {
      lignes.push(
        `  ${etat(l)} ${l.ville} — ${l.demandees} demandées, ${l.creees} créées, ${l.publiables} publiables d'emblée${suiteLot(l)}`
      );
    }
    lignes.push(
      `  ${c.corrigees} ${accord(c.corrigees, 'anecdote corrigée puis publiable', 'anecdotes corrigées puis publiables')}, ${c.en_correction} en cours de correction.`
    );
    if (c.abandonnees.length > 0) {
      lignes.push(`  ✗ ${c.abandonnees.length} ${accord(c.abandonnees.length, 'rejetée', 'rejetées')} après 3 corrections.`);
    }
    for (const e of c.epuisees ?? []) {
      lignes.push(`  ∅ ${e.ville} épuisée : réassort en pause jusqu'au ${jourLisible(e.reprise)}, voisines si le lecteur accepte.`);
    }
    for (const d of c.declenchements ?? []) {
      if (d.statut === 'abandonne') {
        lignes.push(
          `  ✗ ${d.ville} : plafond de réassort (${d.validees} validées sur 10, ${d.demandees} demandées, ${d.tentatives} tentatives).`
        );
      } else if (d.statut === 'ouvert') {
        lignes.push(
          `  … ${d.ville} : réassort ouvert, ${d.validees} validées, ${d.tentatives} ${accord(d.tentatives, 'tentative', 'tentatives')}.`
        );
      }
    }
  }

  if (suivi.relire.length > 0) {
    lignes.push(
      '',
      `À relire (${suivi.relire.length}) : le vérificateur doute, tout le reste est conforme.`,
      ...suivi.relire.map((l) => `  ${l}`)
    );
  }

  if (suivi.notifications) {
    lignes.push('', suivi.notifications);
  }

  if (suivi.deepseek.length > 0) {
    lignes.push('', 'DeepSeek (24 h) :', ...suivi.deepseek.map((l) => `  ${l}`));
  }

  const ligneStat = (valeur: string, libelle: string) =>
    `<tr><td style="padding:6px 16px 6px 0;font-size:22px;font-weight:700;color:#1a1a1a;white-space:nowrap">${valeur}</td><td style="padding:6px 0;font-size:14px;color:#666;line-height:1.5">${libelle}</td></tr>`;

  const alerte =
    r.stocks_bas.length > 0
      ? `<div style="background:#fbeeeb;border-left:3px solid #b3402f;padding:16px 18px;margin:24px 0">
    <div style="font-size:13px;font-weight:700;color:#b3402f;text-transform:uppercase;letter-spacing:0.08em;margin-bottom:10px">Stock bas</div>
    ${r.stocks_bas
      .map(
        (s) =>
          `<div style="font-size:15px;color:#1a1a1a;margin-bottom:6px"><strong>${echapper(
            s.ville
          )}</strong> — ${s.restantes} ${accord(s.restantes, 'anecdote', 'anecdotes')} non ${accord(
            s.restantes,
            'servie',
            'servies'
          )} <span style="color:#888">(${echapper(s.email ?? 'compte sans adresse')})</span></div>`
      )
      .join('')}
    <div style="font-size:13px;color:#666;margin-top:12px">Réassort automatique à 5 h, dès que les brouillons de la ville sont corrigés ou rejetés.</div>
  </div>`
      : `<p style="font-size:14px;color:#666;margin:24px 0">Aucun lecteur à moins de quatre anecdotes de la fin de sa ville.</p>`;

  const nouvellesDemandes =
    nouvellesDemandesListe.length > 0
      ? `<div style="background:#faf6f2;border-left:3px solid #b3402f;padding:16px 18px;margin:24px 0">
    <div style="font-size:13px;font-weight:700;color:#b3402f;text-transform:uppercase;letter-spacing:0.08em;margin-bottom:10px">Nouvelle${
      nouvellesDemandesListe.length > 1 ? 's' : ''
    } demande${nouvellesDemandesListe.length > 1 ? 's' : ''} de ville</div>
    ${nouvellesDemandesListe
      .map(
        (d) =>
          `<div style="font-size:15px;color:#1a1a1a;margin-bottom:6px"><strong>${echapper(
            d.ville
          )}</strong> <span style="color:#888">(${echapper(d.email ?? 'compte sans adresse')})</span></div>`
      )
      .join('')}
    <div style="font-size:13px;color:#666;margin-top:12px">Production automatique lancée.</div>
  </div>`
      : '';

  const villesPretes =
    villesPretesListe.length > 0
      ? `<div style="background:#f0f7f0;border-left:3px solid #3f8f4f;padding:16px 18px;margin:24px 0">
    <div style="font-size:13px;font-weight:700;color:#3f8f4f;text-transform:uppercase;letter-spacing:0.08em;margin-bottom:10px">Ville${
      villesPretesListe.length > 1 ? 's' : ''
    } prête${villesPretesListe.length > 1 ? 's' : ''}</div>
    ${villesPretesListe
      .map(
        (v) =>
          `<div style="font-size:15px;color:#1a1a1a;margin-bottom:6px"><strong>${echapper(
            v.ville
          )}</strong> — ${v.anecdotes} ${accord(
            v.anecdotes,
            'anecdote validée',
            'anecdotes validées'
          )}, ${v.prevenus} ${accord(v.prevenus, 'lecteur prévenu', 'lecteurs prévenus')}</div>`
      )
      .join('')}
  </div>`
      : '';

  const reactions =
    adores > 0
      ? `<div style="background:#f7f5f2;padding:14px 16px;margin:20px 0">
    <div style="font-size:13px;font-weight:700;color:#7a6a5d;text-transform:uppercase;letter-spacing:0.08em;margin-bottom:10px">Réactions</div>
    ${adoresDetail
      .slice(0, MAX_ADORES_LISTES)
      .map(
        (a) =>
          `<div style="font-size:15px;color:#1a1a1a;margin-bottom:6px"><strong>${echapper(
            a.titre
          )}</strong> <span style="color:#888">— ${echapper(a.ville)}</span>${
            a.combien > 1 ? ` <span style="color:#7a6a5d">×${a.combien}</span>` : ''
          }</div>`
      )
      .join('')}
    ${
      adoresDetail.length > MAX_ADORES_LISTES
        ? `<div style="font-size:13px;color:#888;margin-top:8px">et ${
            adoresDetail.length - MAX_ADORES_LISTES
          } autres.</div>`
        : ''
    }
  </div>`
      : '';

  const declenchements = c?.declenchements ?? [];
  const production = c
    ? `<div style="background:#f7f7f7;border-left:3px solid ${
        c.lots.some((l) => etat(l) === '⚠') ||
        c.abandonnees.length > 0 ||
        declenchements.some((d) => d.statut === 'abandonne')
          ? '#b3402f'
          : '#3f8f4f'
      };padding:16px 18px;margin:24px 0">
    <div style="font-size:13px;font-weight:700;color:#444;text-transform:uppercase;letter-spacing:0.08em;margin-bottom:10px">Contrôle production (24 h)</div>
    ${
      c.lots.length === 0
        ? '<div style="font-size:14px;color:#666">Aucun lot lancé.</div>'
        : c.lots
            .map(
              (l) =>
                `<div style="font-size:15px;color:#1a1a1a;margin-bottom:4px">${etat(l)} <strong>${echapper(
                  l.ville
                )}</strong> — ${l.demandees} demandées, ${l.creees} créées, ${l.publiables} publiables d'emblée${suiteLot(l)}</div>`
            )
            .join('')
    }
    <div style="font-size:14px;color:#666;margin-top:10px">${c.corrigees} ${accord(
      c.corrigees,
      'anecdote corrigée puis publiable',
      'anecdotes corrigées puis publiables'
    )}, ${c.en_correction} en cours de correction.</div>
    ${
      c.abandonnees.length > 0
        ? `<div style="font-size:13px;color:#b3402f;margin-top:6px">✗ ${c.abandonnees.length} ${accord(
            c.abandonnees.length,
            'rejetée',
            'rejetées'
          )} après 3 corrections.</div>`
        : ''
    }
    ${(c.epuisees ?? [])
      .map(
        (e) =>
          `<div style="font-size:13px;color:#666;margin-top:6px">∅ <strong>${echapper(
            e.ville
          )}</strong> épuisée : réassort en pause jusqu'au ${jourLisible(e.reprise)}, voisines si le lecteur accepte.</div>`
      )
      .join('')}
    ${declenchements
      .map((d) =>
        d.statut === 'abandonne'
          ? `<div style="font-size:13px;color:#b3402f;margin-top:6px">✗ <strong>${echapper(
              d.ville
            )}</strong> : plafond de réassort (${d.validees} validées sur 10, ${d.demandees} demandées, ${d.tentatives} tentatives).</div>`
          : d.statut === 'ouvert'
            ? `<div style="font-size:13px;color:#666;margin-top:6px">… <strong>${echapper(
                d.ville
              )}</strong> : réassort ouvert, ${d.validees} validées, ${d.tentatives} ${accord(
                d.tentatives,
                'tentative',
                'tentatives'
              )}.</div>`
            : ''
      )
      .join('')}
  </div>`
    : '';

  const comptesHtml =
    suivi.comptes.length > 0
      ? `<div style="font-size:14px;color:#666;margin:-8px 0 16px">${suivi.comptes.map(echapper).join('<br>')}</div>`
      : '';

  const aRelire = s?.a_relire ?? [];
  const relireHtml =
    aRelire.length > 0
      ? `<div style="background:#faf6f2;border-left:3px solid #b3402f;padding:16px 18px;margin:24px 0">
    <div style="font-size:13px;font-weight:700;color:#b3402f;text-transform:uppercase;letter-spacing:0.08em;margin-bottom:10px">À relire</div>
    <div style="font-size:13px;color:#666;margin-bottom:10px">Le vérificateur doute, tout le reste est conforme. Publier ou rejeter en un clic.</div>
    ${aRelire
      .map(
        (a) =>
          `<div style="font-size:15px;color:#1a1a1a;margin-bottom:6px">${
            a.lien ? `<a href="${echapper(a.lien)}" style="color:#b3402f">${echapper(a.titre)}</a>` : echapper(a.titre)
          } <span style="color:#888">— ${echapper(a.ville)}</span></div>`
      )
      .join('')}
  </div>`
      : '';

  const notificationsHtml = suivi.notifications
    ? `<p style="font-size:14px;color:${(s?.creneaux_notifications_manquants ?? 0) > 0 ? '#b3402f' : '#666'};margin:16px 0">${echapper(suivi.notifications)}</p>`
    : '';

  const deepseekHtml =
    suivi.deepseek.length > 0
      ? `<div style="background:#f7f7f7;border-left:3px solid #444;padding:16px 18px;margin:24px 0">
    <div style="font-size:13px;font-weight:700;color:#444;text-transform:uppercase;letter-spacing:0.08em;margin-bottom:10px">DeepSeek (24 h)</div>
    ${suivi.deepseek.map((l) => `<div style="font-size:14px;color:#1a1a1a;margin-bottom:4px">${echapper(l)}</div>`).join('')}
  </div>`
      : '';

  const relecture =
    r.brouillons > 0
      ? `<p style="font-size:14px;color:#666;margin:0 0 8px">${r.brouillons} ${accord(
          r.brouillons,
          'brouillon attend',
          'brouillons attendent'
        )} une relecture — <span style="font-family:ui-monospace,Menlo,monospace">select * from anecdotes_a_valider;</span></p>`
      : '';

  const demandes =
    r.demandes_en_attente > 0
      ? `<p style="font-size:14px;color:#666;margin:0">${r.demandes_en_attente} ${accord(
          r.demandes_en_attente,
          'demande de ville en attente',
          'demandes de ville en attente'
        )}.</p>`
      : '';

  const html = `<div style="font-family:-apple-system,BlinkMacSystemFont,'Segoe UI',sans-serif;max-width:560px;margin:0 auto;padding:32px 24px;color:#1a1a1a">
  <div style="font-size:11px;font-weight:700;letter-spacing:0.14em;text-transform:uppercase;color:#b3402f;margin-bottom:6px">Anecto — rapport quotidien</div>
  <div style="font-size:24px;font-weight:700;margin-bottom:20px">${echapper(date)}</div>

  <table style="border-collapse:collapse;width:100%">
    ${ligneStat(
      String(r.lecteurs),
      `${accord(r.lecteurs, 'lecteur a lu', 'lecteurs ont lu')} leur anecdote, sur ${r.profils} ${accord(
        r.profils,
        'profil',
        'profils'
      )} (${taux} %)`
    )}
    ${ligneStat(String(r.anecdotes_lues), 'anecdotes lues en tout, rattrapages compris')}
    ${ligneStat(String(r.lecteurs_7j), 'lecteurs actifs sur sept jours')}
    ${r.nouveaux_profils > 0 ? ligneStat(String(r.nouveaux_profils), 'nouveaux comptes') : ''}
    ${
      adores > 0
        ? ligneStat(
            String(adores),
            `« J'adore » sur ${adoresDetail.length} ${accord(adoresDetail.length, 'anecdote', 'anecdotes')}`
          )
        : ''
    }
  </table>

  ${comptesHtml}

  ${reactions}

  ${nouvellesDemandes}

  ${villesPretes}

  ${alerte}

  ${production}

  ${relireHtml}

  ${notificationsHtml}
  ${deepseekHtml}

  <div style="border-top:1px solid #eee;padding-top:16px;margin-top:24px">
    <p style="font-size:14px;color:#666;margin:0 0 8px">${r.anecdotes_validees} anecdotes validées sur ${r.villes_ouvertes} villes.</p>
    ${relecture}
    ${demandes}
  </div>
</div>`;

  return { texte: lignes.join('\n'), html };
}

// Depuis le 23 octobre, la base refuse parfois la clé de service : 401,
// « JWT issued at future » (PGRST303), un décalage d'horloge côté Supabase.
// Un appel sur dix à vingt, au hasard. Les tâches du quart d'heure s'en
// remettent au passage suivant ; le rapport, lancé une fois par jour, était
// perdu (25 et 26 octobre). Quelques secondes plus tard, l'appel passe.
const ATTENTES_REPRISE_MS = [3000, 10000];

const fetchAvecReprise: typeof fetch = async (input, init) => {
  for (let essai = 0; ; essai++) {
    const res = await fetch(input, init);
    if (res.status !== 401 || essai >= ATTENTES_REPRISE_MS.length) return res;
    if (!(await res.clone().text()).includes('PGRST303')) return res;
    console.warn(`JWT « issued at future », nouvel essai dans ${ATTENTES_REPRISE_MS[essai] / 1000} s`);
    await new Promise((r) => setTimeout(r, ATTENTES_REPRISE_MS[essai]));
  }
};

const client = () => createClient(SUPABASE_URL, SERVICE_ROLE_KEY, { global: { fetch: fetchAvecReprise } });
type Db = ReturnType<typeof client>;

/** Le suivi, liens de relecture signés. S'il échoue, le rapport part sans lui. */
async function lireSuivi(supabase: Db): Promise<Suivi | null> {
  const { data, error } = await supabase.rpc('suivi_quotidien');
  if (error) {
    console.error('Suivi quotidien', error);
    return null;
  }
  const suivi = data as Suivi;
  const exp = Date.now() + DUREE_LIEN_MS;
  for (const a of suivi.a_relire ?? []) {
    const sig = await signer(ADMIN_SECRET!, a.id, exp);
    a.lien = `${PAGE_RELECTURE}#id=${a.id}&exp=${exp}&sig=${sig}`;
  }
  return suivi;
}

/**
 * Le solde du compte DeepSeek, relevé et gardé chaque matin. La dépense est
 * la différence avec le relevé de la veille ; une recharge entre-temps la
 * rend négative, et le rapport l'affiche alors comme un gain.
 */
async function releverSolde(supabase: Db): Promise<Solde | null> {
  if (!DEEPSEEK_API_KEY) return null;
  try {
    const res = await fetch(`${DEEPSEEK_BASE_URL}/user/balance`, {
      headers: { Authorization: `Bearer ${DEEPSEEK_API_KEY}`, Accept: 'application/json' },
      signal: AbortSignal.timeout(10000),
    });
    if (!res.ok) {
      console.error('Solde DeepSeek', res.status, (await res.text()).slice(0, 200));
      return null;
    }
    const data = await res.json();
    const info = (data?.balance_infos ?? [])[0];
    const solde = Number(info?.total_balance);
    const devise = String(info?.currency ?? '');
    if (!Number.isFinite(solde) || !devise) return null;

    const { data: veille } = await supabase
      .from('soldes_deepseek')
      .select('solde, devise')
      .lt('created_at', new Date(Date.now() - 20 * 3600 * 1000).toISOString())
      .order('created_at', { ascending: false })
      .limit(1);
    await supabase.from('soldes_deepseek').insert({ devise, solde });

    const precedent = veille?.[0];
    const depense = precedent && precedent.devise === devise ? Number(precedent.solde) - solde : null;
    return { devise, solde, depense };
  } catch (err) {
    console.error('Solde DeepSeek', err);
    return null;
  }
}

Deno.serve(async (req) => {
  if (req.method === 'OPTIONS') {
    return new Response('ok', { headers: corsHeaders });
  }
  if (req.method !== 'POST') {
    return fail('Méthode non supportée.', 405);
  }
  if (!ADMIN_SECRET || req.headers.get('x-anecto-admin-secret') !== ADMIN_SECRET) {
    return fail('Non autorisé.', 401);
  }

  const reglages = lireReglages();
  if (!reglages) {
    return fail(
      'Configuration SMTP incomplète : SMTP_HOST, SMTP_USER, SMTP_PASS et ANECTO_ALERT_EMAIL sont requis.',
      500
    );
  }

  const supabase = client();

  const { data, error } = await supabase.rpc('rapport_quotidien');
  if (error) {
    console.error('Lecture du rapport', error);
    return json({ error: error.message }, 500);
  }

  const rapport = (Array.isArray(data) ? data[0] : data) as Rapport | undefined;
  if (!rapport) {
    return json({ error: 'Rapport vide' }, 500);
  }

  // Le contrôle est un complément : s'il échoue, le rapport part sans lui.
  const { data: controle, error: controleError } = await supabase.rpc('controle_production');
  if (controleError) console.error('Contrôle production', controleError);

  const suivi = await lireSuivi(supabase);
  const solde = await releverSolde(supabase);

  const { texte, html } = corps(rapport, controleError ? null : (controle as Controle), suivi, solde);

  // Le sujet porte l'essentiel : la plupart des matins, il suffira à lui seul.
  const alerte = rapport.stocks_bas.length > 0 ? ` · ⚠ ${rapport.stocks_bas.length} stock bas` : '';
  const lotsEnDefaut = controleError ? 0 : ((controle as Controle).lots ?? []).filter((l) => etat(l) === '⚠').length;
  const defaut = lotsEnDefaut > 0 ? ` · ⚠ ${lotsEnDefaut} ${accord(lotsEnDefaut, 'lot incomplet', 'lots incomplets')}` : '';
  const sujet = `Anecto — ${rapport.lecteurs}/${rapport.profils} ${accord(
    rapport.lecteurs,
    'lecteur',
    'lecteurs'
  )} hier${alerte}${defaut}`;

  try {
    await envoyer(reglages, sujet, texte, html);
  } catch (err) {
    console.error('Envoi SMTP', err);
    return json({ error: `Envoi impossible : ${err}` }, 502);
  }

  return json({
    jour: rapport.jour,
    lecteurs: rapport.lecteurs,
    stocks_bas: rapport.stocks_bas.length,
    seuil: STOCK_BAS,
  });
});
