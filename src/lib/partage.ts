import { Alert, Platform, Share } from 'react-native';
import * as Sharing from 'expo-sharing';
import { Anecdote } from '../types';
import { monCodeParrainage } from './parrainage';
import { planifierAvisMagasin } from './avisMagasin';
import { noter } from './mesure';
import { t } from './textes';

/** Les fiches des deux magasins. */
export const LIEN_APP_STORE = 'https://apps.apple.com/fr/app/anecto-anecdotes-locales/id6804257118';
export const LIEN_GOOGLE_PLAY = 'https://play.google.com/store/apps/details?id=fr.anecto.app';

/**
 * Le lien Google Play d'un partage, porteur du code du lecteur.
 *
 * Même référent que celui posé par la page de téléchargement : Google Play le
 * rend à l'app au premier lancement, le parrainage reste donc rattaché sans
 * passer par la page. L'App Store ne transmet rien de tel, son lien reste nu.
 */
export function lienGooglePlay(source: string, code: string | null): string {
  const referent = `utm_source=${source}&utm_medium=lien` + (code ? `&anecto_code=${code}` : '');
  return `${LIEN_GOOGLE_PLAY}&referrer=${encodeURIComponent(referent)}`;
}

/**
 * L'invitation qui clôt tout partage.
 *
 * Elle est indispensable : l'anecdote voyage en texte brut, hors de
 * l'application, et son destinataire n'a le plus souvent pas de compte. Sans
 * cette phrase, il lit une anecdote sans jamais savoir d'où elle vient ni
 * comment en recevoir d'autres. Les deux fiches sont données directement :
 * le destinataire clique sur celle de son téléphone, sans page intermédiaire.
 */
function invitation(code: string | null): string {
  return (
    "Partagée depuis Anecto, qui envoie chaque jour une anecdote vraie et vérifiée sur ta ville. " +
    'Gratuit, sans publicité :\n' +
    `📱 App Store : ${LIEN_APP_STORE}\n` +
    `🤖 Google Play : ${lienGooglePlay('partage', code)}`
  );
}

/**
 * Le texte partagé : l'anecdote entière, sa source, puis l'invitation.
 *
 * Entière, et non tronquée : une anecdote coupée en deux ne se lit pas, et
 * l'aguiche fait fuir plus qu'elle ne convertit. Ce qui protège le corpus,
 * c'est que le partage reste un geste unitaire — une anecdote à la fois,
 * choisie par un lecteur — là où l'ouverture de la lecture publique en base
 * l'exposerait en bloc.
 */
export function texteDePartage(anecdote: Anecdote, code: string | null = null): string {
  const entete = [`📖 ${anecdote.city}`, anecdote.period].filter(Boolean).join(' · ');

  // Comme à l'écran : l'accroche porte le titre, avec repli sur l'étiquette
  // courte pour les anecdotes générées avant l'accroche.
  const titre = anecdote.hook || anecdote.title;

  // L'URL est laissée nue sous la source : les messageries la transforment en
  // lien cliquable, ce qu'elles ne font pas d'un libellé.
  const source = anecdote.source_url
    ? `Source : ${anecdote.source}\n${anecdote.source_url}`
    : `Source : ${anecdote.source}`;

  return [entete, '', titre, '', anecdote.body, '', source, '', invitation(code)].join('\n');
}

/**
 * Ouvre la feuille de partage du système sur une anecdote.
 *
 * Tout tient dans `message`, y compris le lien : sur iOS, un `url` fourni à
 * côté fait que certaines destinations ne reprennent que lui et jettent le
 * texte — l'anecdote disparaîtrait au profit d'un lien seul.
 */
export async function partagerAnecdote(anecdote: Anecdote): Promise<void> {
  const titre = anecdote.hook || anecdote.title;
  const code = await monCodeParrainage();

  try {
    const resultat = await Share.share(
      { message: texteDePartage(anecdote, code), title: titre },
      // `subject` sert d'objet quand la destination est un e-mail, `dialogTitle`
      // titre le sélecteur Android.
      { subject: `Anecto · ${titre}`, dialogTitle: 'Partager cette anecdote' }
    );
    // Qui vient d'envoyer une anecdote à un proche l'a aimée : on propose
    // de noter l'app deux secondes après la fermeture de la feuille, pas
    // dans le geste. Sur Android, le système répond « partagé » même si le
    // sélecteur a été refermé sans choix.
    if (resultat.action === Share.sharedAction) planifierAvisMagasin();
  } catch (erreur) {
    // Un partage abandonné n'est pas une erreur : la promesse se résout, on ne
    // passe ici que si le système a réellement échoué à ouvrir la feuille.
    console.error(erreur);
    Alert.alert('Partage impossible', 'Réessaie dans un instant.');
  }
}

/**
 * Partage une image (anecdote ou bilan) déjà capturée dans un fichier local.
 *
 * `Share` de React Native ne sait pas envoyer un fichier sur Android, d'où
 * `expo-sharing` : c'est lui qui fait apparaître Instagram, WhatsApp ou les
 * stories dans le sélecteur. Le lien ne voyage pas avec l'image — aucune
 * destination ne garde les deux — c'est l'image elle-même qui nomme l'app.
 */
export async function partagerImage(uri: string, titre = 'Partager cette anecdote'): Promise<void> {
  try {
    if (!(await Sharing.isAvailableAsync())) {
      Alert.alert('Partage impossible', "Cet appareil ne permet pas de partager une image.");
      return;
    }
    await Sharing.shareAsync(uri, {
      mimeType: 'image/png',
      UTI: 'public.png',
      dialogTitle: titre,
    });
  } catch (erreur) {
    console.error(erreur);
    Alert.alert('Partage impossible', 'Réessaie dans un instant.');
  }
}

/**
 * L'invitation seule, sans anecdote : le bouton « Inviter » des Réglages.
 */
export async function partagerInvitation(): Promise<void> {
  const code = await monCodeParrainage();
  // Les deux fiches directement, comme à la fin d'un partage d'anecdote : le
  // destinataire clique sur celle de son téléphone, sans page intermédiaire.
  const message =
    "Je lis chaque jour une anecdote vraie et vérifiée sur ma ville avec Anecto. " +
    "C'est gratuit, sans publicité :\n" +
    `📱 App Store : ${LIEN_APP_STORE}\n` +
    `🤖 Google Play : ${lienGooglePlay('parrainage', code)}` +
    (code ? `\nSur iPhone, saisis mon code ${code} dans les Réglages de l'app.` : '');

  try {
    await Share.share(
      { message, title: 'Anecto' },
      { subject: 'Une anecdote sur ta ville, chaque jour', dialogTitle: 'Inviter un proche' }
    );
  } catch (erreur) {
    console.error(erreur);
    Alert.alert('Partage impossible', 'Réessaie dans un instant.');
  }
}

/**
 * Le message court envoyé après un « J'adore » : l'accroche, la ville, les
 * deux fiches et, s'il existe, le code de parrainage. Pas l'anecdote entière :
 * c'est une invitation à la découvrir, lisible d'un coup d'œil dans une
 * messagerie.
 */
export function texteCourt(anecdote: Anecdote, code: string | null, source = 'adore'): string {
  const lignes = [
    `📖 ${anecdote.hook || anecdote.title}`,
    '',
    t('partageCourt.invitation', { ville: anecdote.city }),
    `📱 App Store : ${LIEN_APP_STORE}`,
    `🤖 Google Play : ${lienGooglePlay(source, code)}`,
  ];
  if (code) lignes.push(t('partageCourt.code', { code }));
  return lignes.join('\n');
}

const EVENEMENT_PARTAGE = {
  adore: 'partage_lance',
  quiz: 'quiz_partage',
  bilan: 'bilan_partage',
} as const;

/**
 * Ouvre le partage natif sur un message déjà rédigé, et le mesure.
 *
 * « Lancé » dès l'ouverture de la feuille. « Confirmé » seulement sur iOS :
 * Android répond « partagé » même quand le sélecteur est refermé sans choix,
 * ce qui gonflerait le chiffre. Vrai si le partage a abouti (ou, sur Android,
 * si la feuille s'est ouverte).
 */
export async function partagerMessage(
  message: string,
  origine: 'adore' | 'quiz' | 'bilan',
  details: Record<string, unknown> = {}
): Promise<boolean> {
  noter(EVENEMENT_PARTAGE[origine], { origine, ...details });
  try {
    const resultat = await Share.share(
      { message, title: 'Anecto' },
      { subject: 'Une histoire vraie sur ta ville', dialogTitle: t(origine === 'bilan' ? 'bilan.dialogue' : 'partageAdore.dialogue') }
    );
    if (resultat.action !== Share.sharedAction) return false;
    if (Platform.OS === 'ios') {
      noter('partage_confirme', { origine, destination: resultat.activityType ?? null, ...details });
    }
    return true;
  } catch (erreur) {
    console.error(erreur);
    Alert.alert('Partage impossible', 'Réessaie dans un instant.');
    return false;
  }
}

/** Le partage court d'une anecdote après un « J'adore ». */
export async function partagerApresAdore(anecdote: Anecdote): Promise<void> {
  const code = await monCodeParrainage();
  const abouti = await partagerMessage(texteCourt(anecdote, code), 'adore', { anecdote_id: anecdote.id });
  if (abouti) planifierAvisMagasin();
}
