# Sources des anecdotes : le tri

40 sources proposées le 26 décembre 2026, passées au crible du générateur
(`supabase/functions/generate-anecdote`). Une source y entre si :

1. une machine peut la lire, gratuitement et avec l'accord du site ;
2. elle se cherche par ville ;
3. un seul document porte un récit (1 100 caractères au moins), que le contrôle
   compare mot à mot avec les citations.

## Branchées

| Source | Rôle | Mesure |
| --- | --- | --- |
| Wikipédia | Déjà là, source principale | 641 sujets rédigés sur 840 |
| Mérimée (POP) | Déjà là, lecture refaite | 199 sujets sur 840. On ne lisait que les 300 premières notices, toujours les mêmes, sur 5 311 à Rennes ; La Rochelle, Saint-Paul et Saint-Grégoire étaient écartées pour homonymie |
| Palissy (POP) | Nouvelle : objets, notices de l'Inventaire | Récits : 11 sur 18 notices à Quimper, 6 sur 14 à Saint-Malo, 6 sur 35 à Rennes, 0 à Saint-Chamond |
| Muséofile (POP) | Nouvelle, hors liste : histoire des musées | 1 à 3 récits par ville dotée d'un musée de France |
| Wikimedia Commons | Déjà là, images seulement | |

L'Inventaire régional est couvert par Mérimée et Palissy, qui publient ses
notices.

## Écartées après essai

| Source | Raison |
| --- | --- |
| Persée | `robots.txt` interdit tout le site aux robots |
| Gallica | Connexions coupées, puis 403 |
| HAL | L'API répond, mais 5 résumés sur 111 racontables à Quimper, 10 sur 1 258 à Rennes, 0 dans les petites villes |
| Joconde (POP) | 1 076 413 notices, sans commune renseignée : l'œuvre n'est pas rattachée à la ville |
| Wikidata | Mène à peu d'articles nouveaux (Saint-Chamond : 12 pour 328 lieux) et limite vite les requêtes |
| data.gouv.fr, ministère de la Culture | Pour le patrimoine, mêmes notices que POP |

## Écartées sans essai

Jugées sur leur nature, pas mesurées.

| Source | Raison |
| --- | --- |
| Légifrance, Journal officiel | Clé d'accès à demander ; des textes de loi, rarement un récit |
| Europeana | Clé d'accès à demander ; notices d'objets, peu de texte |
| RetroNews, Cairn, INA | Accès payant ou sans API ouverte |
| INSEE, Géoportail, Météo-France | Des chiffres et des cartes, pas de récit |
| Sudoc, Thèses.fr | Catalogues : le texte n'y est pas |
| Archives nationales, départementales et municipales, FranceArchives | Inventaires et documents numérisés, sans texte à citer |
| Musées, universités et CNRS, INHA, École des chartes, CMN, Fondation du patrimoine, bibliothèques numériques locales | Un site par institution, sans accès commun |
| Offices de tourisme, sociétés d'histoire locale, presse locale | Niveau C : découverte seulement, et un site par ville |

OpenEdition est la piste à essayer ensuite : des articles d'histoire entiers,
souvent en accès libre. Ni son accès automatique ni son rendement par ville
n'ont été vérifiés.

## La règle des deux sources

La liste demande une source A, ou B solide, plus une confirmation indépendante,
et classe Wikipédia en C. Le générateur ne l'applique pas : il prouve chaque
anecdote par des citations retrouvées mot à mot dans **un** document, et trois
sujets sur quatre viennent de Wikipédia seule. L'appliquer arrêterait l'essentiel
de la production.

Les droits d'image restent vérifiés à part : les notices Palissy et Muséofile ne
fournissent aucune image.
