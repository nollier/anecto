# Fiche App Store — Anecto

Textes à coller dans App Store Connect. Les limites indiquées sont celles
d'Apple : la console refuse tout dépassement. Le compteur affiché à droite des
champs indique les caractères **restants**, pas ceux utilisés.

Identifiant Apple : `6804257118`. Identifiant de lot : `fr.anecto.app`.

---

## Nom (30 caractères max)

```
Anecto - Anecdotes locales
```

*26 caractères.* Le nom sert deux choses à la fois : il se lit, et Apple
l'indexe. D'où le suffixe — mais il doit apporter des mots que le sous-titre
n'a pas, sinon les deux lignes les plus précieuses de la fiche disent la même
chose et le référencement n'y gagne rien.

Le nom du dépôt et celui affiché sous l'icône restent « Anecto » : cette
étiquette vient de `app.json`, pas de la fiche. Le suffixe ne se voit que dans
la recherche et sur la page de l'app, et il y est souvent tronqué.

## Sous-titre (30 caractères max)

C'est la ligne affichée sous le nom, dans les résultats de recherche comme sur
la fiche. Elle décide d'un téléchargement bien plus que la description, que la
plupart des gens ne déplient jamais.

```
L'histoire cachée de ta ville
```

*29 caractères.* Deux variantes si celle-ci ne convient pas :

```
Une anecdote vraie par jour
```
*27 caractères. Met en avant le rituel plutôt que le sujet.*

```
Ta ville a une histoire
```
*23 caractères. Plus large, moins précis sur ce qu'on reçoit.*

## Texte promotionnel (170 caractères max)

À ne pas confondre avec le sous-titre : ce champ s'affiche **au-dessus** de la
description, et c'est le seul texte de la fiche modifiable sans soumettre une
nouvelle version. C'est donc là que vit l'actualité de l'app.

```
Une anecdote vraie sur ta ville chaque jour, sourcée et vérifiable. Nouveau : tu peux partager l'anecdote entière à qui tu veux, il la lit sans compte ni installation.
```

*167 caractères.*

## Mots-clés (100 caractères max)

Séparés par des virgules, sans espace : chaque espace consomme un caractère
pour rien. Apple indexe déjà le nom et le sous-titre : « anecdotes », « locales »,
« histoire » et « ville » y sont, les remettre ici serait racheter ce qu'on
possède.

```
patrimoine,culture,monuments,archives,quotidien,decouverte,memoire,france,secrets,insolite,balade
```

*97 caractères. Sans accents : ils comptent pour un caractère comme les autres,
et la recherche d'Apple les ignore de toute façon.*

---

## Description (4000 caractères max)

```
Chaque jour, Anecto t'envoie une anecdote vraie sur ta ville. Une seule. Trois minutes de lecture, et tu sais quelque chose que tu ignorais sur les rues que tu traverses tous les jours.

CE QUE TU REÇOIS

Une notification, à l'heure que tu choisis. Tu ouvres, tu lis, c'est fini. Pas de fil infini, pas de recommandations, rien à faire défiler. L'app ne cherche pas à te retenir : elle a une chose à te dire par jour, elle te la dit, et elle te laisse tranquille.

VRAIE, ET VÉRIFIABLE

Chaque anecdote cite sa source, et le lien est dans l'application. Tu peux vérifier toi-même, remonter à l'article, aller plus loin si le sujet t'intéresse.

Les textes sont rédigés par une intelligence artificielle à partir de sources publiques — encyclopédies, base des monuments historiques du ministère de la Culture — et jamais de mémoire. Elle travaille sur un dossier documentaire et doit recopier mot pour mot les phrases sur lesquelles elle s'appuie ; ces citations sont ensuite recherchées dans la source, et une anecdote dont les citations sont introuvables est rejetée. C'est ce qui écarte les récits inventés.

Si quelque chose te paraît faux ou incomplet, tu peux le signaler depuis l'app. Les corrections sont lues.

UNE ANECDOTE, ÇA SE RACONTE

Un bouton envoie l'anecdote entière dans tes messages, avec sa source. Celui qui la reçoit la lit là où il est, sans compte et sans rien installer.

TA VILLE, OU UNE AUTRE

Anecto couvre aujourd'hui une vingtaine de villes françaises, et l'application ne te propose que celles dont le contenu est prêt : pas de ville vide, pas de « reviens plus tard ».

Si la tienne n'y est pas encore, tu peux la demander en une touche. Sa production démarre alors automatiquement, et tu reçois un e-mail dès que ses premières anecdotes sont disponibles. Tu peux aussi changer de ville quand tu veux — pour suivre celle où tu passes tes vacances, ou celle où tu as grandi.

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

---

## Nouveautés de cette version (4000 caractères max)

Version 1.3.0.

```
AUTOUR DE MOI

Un nouvel onglet te montre les histoires des lieux à quelques minutes à pied de toi. Pars pour une balade de 30 minutes ou d'une heure, explore une autre ville et compte les lieux que tu as découverts. Ta position reste sur ton téléphone : elle ne nous est jamais envoyée.
```

### Note pour l'examinateur (1.3.0)

```
The new "Autour" tab lists stories about places within walking distance. Location is requested only when the user taps "Continuer" in that tab, used while the app is open, and processed on device: it is never sent to our servers. Stories cover French cities only. To test, simulate a location such as Bordeaux (44.8412, -0.5700).
```

Version 1.1.0.

```
PARTAGE

Un bouton envoie l'anecdote entière dans tes messages, avec sa source et le lien. Celui qui la reçoit la lit là où il est, sans compte et sans rien installer.

TA VILLE, PLUS VITE

Les villes demandées depuis l'application sont désormais ouvertes automatiquement : la production de leurs anecdotes démarre seule, et tu reçois un e-mail dès que les premières sont disponibles.

CORRECTIONS

Un même téléphone pouvait recevoir les notifications d'un autre compte y ayant été connecté auparavant. C'est corrigé.
```

---

## Catégories

| Champ | Valeur |
|---|---|
| Principale | Éducation |
| Secondaire | Voyages |

Le classement principal passe de Voyages à Éducation. Dans Voyages, Anecto se
range derrière les applications de réservation, de cartes et d'hébergement, que
personne ne cherche en même temps qu'une lecture quotidienne : l'intention n'est
pas la même, et le classement est hors d'atteinte. Éducation rassemble au
contraire ce qu'on ouvre pour apprendre quelque chose, ce qu'Anecto est
exactement.

Voyages reste en secondaire : la ville de vacances et la ville d'enfance sont
deux usages réels de l'application, et une seconde catégorie ne coûte rien.

⚠️ La catégorie ne se modifie qu'en créant une nouvelle version, comme le nom et
l'engagement de confidentialité. C'est donc maintenant, en préparant la 1.1.0,
ou dans six mois.

---

## Langue

La langue principale de la fiche est **le français**, c'est ce qu'affiche
« Informations générales » dans App Store Connect. Si la fiche apparaît en
anglais quelque part, c'est qu'une localisation *English (U.S.)* subsiste : elle
se voit dans le sélecteur de langue en haut à droite du bloc « Informations
localisables », et se retire depuis ce même sélecteur.

Un visiteur dont le téléphone est en anglais voit la localisation anglaise si
elle existe, et la française sinon. Retirer l'anglaise est donc le seul moyen
d'être certain que tout le monde lit le même texte.

---

## Coordonnées et liens

| Champ | Valeur |
|---|---|
| URL de l'assistance | `https://nollier.github.io/anecto/telecharger/` |
| URL marketing | à laisser vide |
| Politique de confidentialité | `https://nollier.github.io/anecto/legal/politique-confidentialite.html` |
| Suppression de compte | `https://nollier.github.io/anecto/legal/suppression-compte.html` |
| Assistance par email | `anecto@mail.fr` |

L'URL d'assistance portait la politique de confidentialité, qui n'explique pas
comment obtenir de l'aide. La page de téléchargement, elle, présente l'app et
donne l'adresse de contact en pied de page : c'est ce qu'Apple attend derrière
ce champ, et un examinateur clique dessus.

L'URL marketing peut rester vide tant qu'elle pointerait sur la même page :
deux liens identiques n'apportent rien à personne.

## Confidentialité de l'app (App Privacy) — 1.3.0

Rien à ajouter pour « Autour de moi ». Apple ne tient pas pour « collectée » une
donnée traitée seulement sur l'appareil
(https://developer.apple.com/app-store/app-privacy-details/). Ne pas cocher
« Location ». Les anecdotes ouvertes depuis l'onglet relèvent de « Product
Interaction », déjà déclaré.

## Confidentialité de l'app (App Privacy) — à ajouter pour la 1.2.0

Dans App Store Connect, App Privacy, ajouter :

- **Usage Data → Product Interaction** : ouvertures depuis une notification,
  quiz affiché, répondu, passé ou partagé, partages proposés, lancés ou
  aboutis, réponse à la demande de notifications, réponse à « Comment as-tu
  connu Anecto ? ».
  - Liée à l'identité de l'utilisateur : **oui** (rattachée au compte).
  - Utilisée pour le pistage (tracking) : **non**.
  - Finalité : **Analytics**. Les réponses au quiz servent aussi au score
    affiché : cocher également **App Functionality**.

Rien n'est partagé avec des tiers, tout est hébergé chez Supabase (UE) et
effacé à la suppression du compte.
