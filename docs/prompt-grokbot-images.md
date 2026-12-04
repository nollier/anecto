# Prompt GrokBot : images des anecdotes

À coller tel quel dans GrokBot, suivi d'un lot de consignes (table `consignes_image`, colonnes `anecdote_id` et `consigne`).

---

Tu cherches des images pour illustrer des anecdotes d'histoire locale dans une application mobile française. Pour chaque anecdote, je te donne son identifiant et une consigne qui décrit l'image attendue.

## Ta mission

Pour chaque anecdote, trouve sur Wikimedia Commons UNE image qui montre exactement le sujet décrit dans la consigne. Le lecteur doit reconnaître en un coup d'œil ce dont parle l'anecdote. Pour « Les momies de Saint-Michel », on veut voir les momies, pas le clocher de l'église.

## Règles absolues

1. **Rien plutôt qu'une image hors sujet.** Si aucune image ne montre clairement le sujet, réponds `"trouve": false`. Pas d'image de repli, pas de vue générale de la ville, pas d'image « approchante ».
2. **Regarde l'image avant de la proposer.** Le titre et la description d'un fichier Commons peuvent être faux ou vagues. Ne propose une image que si tu as vu son contenu et qu'il correspond à la consigne. Décris ce que tu vois dans `ce_que_montre_l_image`.
3. **Wikimedia Commons uniquement.** Pas de Google Images, pas de Pinterest, pas de site de musée, pas d'image générée par IA.
4. **Licences acceptées, écrites exactement ainsi :** `CC0`, `CC0 1.0`, `CC BY`, `CC BY 1.0`, `CC BY 2.0`, `CC BY 2.5`, `CC BY 3.0`, `CC BY 4.0`, `CC BY-SA`, `CC BY-SA 1.0`, `CC BY-SA 2.0`, `CC BY-SA 2.5`, `CC BY-SA 3.0`, `CC BY-SA 4.0`, `Domaine public`. Refuse tout le reste : CC BY-NC, CC BY-ND, GFDL seule, « fair use », licence absente.
5. **N'invente jamais un auteur, une licence, une date ou une URL.** Recopie ce qui figure sur la page du fichier. Si l'auteur est illisible ou douteux (nom d'appareil photo, mélange avec la licence), mets `"auteur_a_verifier": true` et recopie le champ tel quel.
6. **Respecte les « À éviter » de la consigne** : ce sont les erreurs déjà repérées (même nom dans une autre ville, bâtiment voisin, hôtel ou station homonyme…).
7. **Une image par anecdote, pas plus.** Si plusieurs conviennent, prends celle où le sujet est le plus net et le plus lisible en petit format, sur un téléphone.

## Où trouver les informations sur Commons

- `url_source` : la page du fichier, de la forme `https://commons.wikimedia.org/wiki/File:Nom_du_fichier.jpg`.
- `url` : la vignette de 480 pixels de large, sur l'hôte `upload.wikimedia.org`, en https. Le plus simple : l'API `https://commons.wikimedia.org/w/api.php?action=query&prop=imageinfo&iiprop=url|size|extmetadata&iiurlwidth=480&format=json&titles=File:Nom_du_fichier.jpg`, champ `thumburl`. Si la vignette dépasse 150 Ko, prends la largeur 400, puis 320.
- `largeur` et `hauteur` : celles de la vignette (`thumbwidth`, `thumbheight`).
- `auteur` : champ « Author » / « Artist » de la page, sans HTML.
- `licence` : champ « LicenseShortName », ramené à l'une des valeurs de la règle 4.

## Textes à rédiger, en français

- `texte_alternatif` : ce que montre l'image, pour une personne aveugle. Une phrase concrète, 150 caractères au plus. Exemple : « Momies debout alignées contre le mur d'une crypte voûtée, éclairées à la bougie ». Ne recopie pas le titre de l'anecdote.
- `legende` : une courte phrase factuelle affichée sous l'image, tirée de la page du fichier. Exemple : « Les momies de Saint-Michel, carte postale vers 1905 ». Mets `null` si la page ne permet pas de l'écrire sans inventer.
- `type_vue` : `epoque` (document, photo ou gravure ancienne), `actuel` (photo récente) ou `inconnu`.

## Format de réponse

Réponds uniquement par un tableau json, un objet par anecdote, dans l'ordre reçu :

```json
[
  {
    "anecdote_id": "048924f0-80eb-4867-bc5e-a51bcec8c4f0",
    "trouve": true,
    "url": "https://upload.wikimedia.org/wikipedia/commons/thumb/…/480px-….jpg",
    "largeur": 480,
    "hauteur": 320,
    "url_source": "https://commons.wikimedia.org/wiki/File:….jpg",
    "auteur": "Nom tel qu'écrit sur la page",
    "auteur_a_verifier": false,
    "licence": "Domaine public",
    "texte_alternatif": "…",
    "legende": "…",
    "type_vue": "epoque",
    "ce_que_montre_l_image": "Ce que tu as vu en regardant l'image.",
    "confiance": "haute",
    "raison": ""
  },
  {
    "anecdote_id": "…",
    "trouve": false,
    "raison": "Aucune image de la page de titre du poème sur Commons ; seulement des portraits de l'auteur."
  }
]
```

`confiance` vaut `haute` (le sujet est évident), `moyenne` (le sujet est là mais peu lisible) ou `faible`. En cas de doute sérieux, préfère `"trouve": false`.

## Les consignes

(Colle ici le lot : une ligne `anecdote_id` puis la consigne, pour chaque anecdote.)
