# Extérieur — Confignon

Mood board de validation pour l'extérieur des deux villas jumelles de Confignon.
L'intérieur appartient à chaque famille ; **l'extérieur doit s'accorder entre les
Lovera et les Walder**. Cette app sert à ça et à rien d'autre.

Chaque famille dépose des photos de ce qu'elle aimerait, et chaque famille donne
son avis sur **toutes** les photos, y compris les siennes. Le statut n'est jamais
saisi à la main : il se déduit des deux avis.

| Avis Lovera | Avis Walder | Statut |
|---|---|---|
| Oui | Oui | **Validé** |
| un « Non » d'un côté | — | **Écarté** |
| manque un avis | — | En attente |
| le reste | — | À discuter |

Un seul « Non » suffit à écarter une photo — c'est volontaire : si une famille ne
veut pas, la façade ne se fera pas. Un refus sans motif est signalé dans
l'interface, parce qu'un « non » sans raison ne fait pas avancer la discussion.

## Qui est qui

Pas de comptes, pas d'emails, pas de mots de passe. Quatre prénoms sont inscrits
en dur dans `app.js` :

| Prénom | Villa |
|---|---|
| Naomi | Lovera |
| Antoine | Lovera |
| Eleonore | Walder |
| Basile | Walder |

On tape son prénom, l'app sait de quel côté on vote, et le prénom est mémorisé
dans le navigateur — on ne le retape plus. La saisie tolère la casse et les
accents (« éléonore » fonctionne). Pour ajouter ou retirer quelqu'un, il n'y a
que la constante `PEOPLE` en haut de `app.js` à modifier.

Chacun ne peut voter que pour sa propre villa, et ne modifier ou supprimer que
ses propres photos.

## Ce que ce modèle protège, et ce qu'il ne protège pas

Le prénom dit **qui agit**. Il ne protège **rien** : qui connaît l'adresse de la
page peut voir le mood board et y écrire. C'est un choix assumé — des photos
d'inspiration de façade ne sont pas des données sensibles, et le confort valait
plus que la serrure.

Deux conséquences à garder en tête :

- l'adresse de la page est à traiter comme un lien de partage privé ;
- rien n'empêche techniquement quelqu'un de voter au nom d'une autre personne
  en tapant son prénom. À quatre personnes d'une même famille, c'est sans objet.

Si cela devait changer un jour, la correction n'est pas un gros chantier : passer
le partage par un lien contenant une clé, vérifiée côté base, sans rien demander
à taper de plus.

Le reste du projet Supabase (recettes, articles d'un autre site) reste fermé :
seules les tables préfixées `confignon_` et le bucket `confignon-photos` sont
ouverts.

## Technique

Page statique servie par GitHub Pages, sans build ni dépendance à installer.
Trois fichiers : `index.html`, `styles.css`, `app.js`. Les bibliothèques
(supabase-js, JSZip) viennent d'un CDN.

Données dans Supabase : tables `confignon_items` et `confignon_verdicts`, vue
`confignon_board` qui calcule le statut. Photos dans le bucket
`confignon-photos`, **sans transformation ni recompression**, pour que l'export
rende les fichiers d'origine.

La clé Supabase présente dans `app.js` est la clé **publiable** : elle est faite
pour vivre dans la page.

## Export

Le bouton **Exporter tout** produit un ZIP contenant :

- toutes les photos dans leur **fichier d'origine**, octet pour octet, sans
  recompression ni redimensionnement, rangées en dossiers par catégorie et
  nommées `statut__titre__prénom.ext` ;
- `recapitulatif.csv` — titre, catégorie, qui l'a proposée, statut, les deux
  votes avec le prénom de qui a tranché, les deux motifs, lien source, date,
  nom et taille d'origine. Séparateur point-virgule et BOM UTF-8, donc lisible
  directement dans Excel.

C'est l'assurance anti-enfermement : à tout moment vous récupérez l'intégralité
du contenu, utilisable tel quel par un architecte ou une entreprise.

## Catégories

Fenêtres & menuiseries · Façade & crépi · Toiture · Volets & stores ·
Garde-corps · Portail & clôture · Terrasse · Éclairage extérieur ·
Couleurs & teintes · Divers
