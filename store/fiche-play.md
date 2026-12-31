# Fiche Google Play — Anecto

Textes à coller dans la console. Les limites indiquées sont celles de Play :
la console refuse tout dépassement.

---

## Nom de l'application (30 caractères max)

```
Anecto - Anecdotes de ta ville
```

*30 caractères, la limite exacte.* Différent du nom App Store
(« Anecto - Anecdotes locales ») : la carte partagée en image invite donc à
chercher « Anecto », commun aux deux.

## Description courte (80 caractères max)

```
Une anecdote vraie et vérifiée sur ta ville, chaque jour.
```

*57 caractères.*

Deux variantes, si celle-ci ne te convient pas :

```
Chaque jour, une anecdote vraie sur ta ville. Sourcée et vérifiée.
```
*65 caractères.*

```
L'histoire de ta ville, une anecdote vérifiée par jour.
```
*54 caractères.*

---

## Description complète (4000 caractères max)

```
Chaque jour, Anecto t'envoie une anecdote vraie sur ta ville. Une seule. Trois minutes de lecture, et tu sais quelque chose que tu ignorais sur les rues que tu traverses tous les jours.

CE QUE TU REÇOIS

Une notification, à l'heure que tu choisis. Tu ouvres, tu lis, c'est fini. Pas de fil infini, pas de recommandations, rien à faire défiler. L'app ne cherche pas à te retenir : elle a une chose à te dire par jour, elle te la dit, et elle te laisse tranquille.

VRAIE, ET VÉRIFIABLE

Chaque anecdote cite sa source, et le lien est dans l'application. Tu peux vérifier toi-même, remonter à l'article, aller plus loin si le sujet t'intéresse.

Les textes sont rédigés par une intelligence artificielle à partir de sources publiques — encyclopédies, base des monuments historiques du ministère de la Culture — et jamais de mémoire. Elle travaille sur un dossier documentaire et doit recopier mot pour mot les phrases sur lesquelles elle s'appuie ; ces citations sont ensuite recherchées dans la source, et une anecdote dont les citations sont introuvables est rejetée. C'est ce qui écarte les récits inventés.

Si quelque chose te paraît faux ou incomplet, tu peux le signaler depuis l'app. Les corrections sont lues.

TA VILLE, OU UNE AUTRE

Anecto couvre aujourd'hui une vingtaine de villes françaises, et l'application ne te propose que celles dont le contenu est prêt : pas de ville vide, pas de « reviens plus tard ».

Si la tienne n'y est pas encore, tu peux la demander en une touche. Tu recevras un e-mail le jour où ses anecdotes seront disponibles. Tu peux aussi changer de ville quand tu veux — pour suivre celle où tu passes tes vacances, ou celle où tu as grandi.

AUTOUR DE MOI

Tu te promènes ? L'onglet « Autour » te montre les histoires des lieux à quelques minutes à pied, avec leur photo et la distance. Pars pour une balade de 30 minutes ou d'une heure, explore une autre ville, et compte les lieux que tu as découverts.

TA SÉRIE

L'app compte les jours où tu as lu ton anecdote. Rien de plus : pas de points, pas de niveaux, pas de classement. Juste le plaisir de ne pas casser la série — et l'historique de tout ce que tu as lu, relisible à tout moment.

CE QU'ANECTO NE FAIT PAS

Pas de publicité. Pas de traceur. Pas de revente de données. Pas de compte à créer avec un mot de passe : tu entres ton adresse e-mail, tu reçois un code, c'est tout.

Ta ville, c'est toi qui la désignes, en la cherchant par son nom. Seul « Autour de moi » te demande ta position, si tu l'ouvres : elle reste sur ton téléphone et ne nous est jamais envoyée.

Tes données sont hébergées dans l'Union européenne. Tu peux supprimer ton compte et tout ce qui s'y rattache depuis les réglages, en deux touches, sans rien demander à personne.

GRATUIT

Anecto est gratuit, sans achat intégré et sans abonnement.
```

*≈ 2 050 caractères.*

---

## Coordonnées et liens

| Champ | Valeur |
|---|---|
| E-mail développeur | `anecto@mail.fr` |
| Politique de confidentialité | `https://nollier.github.io/anecto/legal/politique-confidentialite.html` |
| Suppression de compte | `https://nollier.github.io/anecto/legal/suppression-compte.html` |

## Catégorisation

| Champ | Réponse |
|---|---|
| Catégorie | Éducation *(ou Lifestyle — Éducation colle mieux au contenu)* |
| Tags | histoire locale, culture, patrimoine |
| Application d'actualités | Non |
| Contient des publicités | Non |
| Achats intégrés | Non |
| Public cible | 13 ans et plus |

## Visuels fournis

| Fichier | Format | Usage |
|---|---|---|
| `play-icon-512.png` | 512 × 512 | Icône de la fiche |
| `play-feature-1024x500.png` | 1024 × 500 | Image de présentation |

Les captures d'écran restent à produire : 2 à 8 images, prises sur ton
téléphone. Les quatre écrans qui montrent le mieux l'app sont l'anecdote du
jour, l'historique avec la série, le choix de la ville, et les réglages.

## Sécurité des données — ce qu'il faut déclarer

Play demande de déclarer chaque donnée collectée. Le formulaire distingue
« collectée » (elle quitte l'appareil) et « partagée » (elle est transmise à
un tiers pour son propre usage). Ici tout est collecté, rien n'est partagé.

| Donnée | Type Play | Finalité | Obligatoire |
|---|---|---|---|
| Adresse e-mail | Informations personnelles → Adresse e-mail | Gestion du compte | Oui |
| Ville choisie | Informations personnelles → Autres informations | Fonctionnalité de l'app | Oui |
| Jeton de notification | Identifiants → ID de l'appareil | Fonctionnalité de l'app | Non |
| Historique de lecture | Activité dans l'application → Autre | Fonctionnalité de l'app | Oui |
| Contributions écrites | Contenu généré → Autre | Fonctionnalité de l'app | Non |
| Mesures d'usage (ouvertures depuis une notification, quiz, partages, demande de notifications) | Activité dans l'application → Interactions avec l'application | Analyse | Oui |
| Réponses au « Vrai ou faux ? » | Activité dans l'application → Interactions avec l'application | Fonctionnalité de l'app, Analyse | Non |
| « Comment as-tu connu Anecto ? » | Activité dans l'application → Autres actions | Analyse | Non |

Depuis la 1.2.0, les trois dernières lignes sont à ajouter dans le
formulaire : liées au compte, collectées, non partagées, effacées à la
suppression du compte.

À cocher également :

- Les données sont **chiffrées en transit** — oui, tout passe en HTTPS.
- L'utilisateur peut **demander la suppression** de ses données — oui, avec
  l'URL de la page de suppression.
- **Aucune** donnée n'est partagée avec des tiers à leurs propres fins.
- Localisation : depuis la 1.3.0, l'app lit la position (exacte ou approximative)
  dans « Autour de moi », au premier plan seulement, et ne l'envoie jamais. Le
  formulaire porte sur ce qui quitte l'appareil : elle n'est donc pas
  « collectée ». Relis la définition dans la Play Console avant d'envoyer.
