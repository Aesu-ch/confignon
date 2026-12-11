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
| le reste (? / ?) | — | À discuter |

Un seul « Non » suffit à écarter une photo — c'est volontaire : si une famille ne
veut pas, la façade ne se fera pas. Un refus sans motif est signalé dans
l'interface, parce qu'un « non » sans raison ne fait pas avancer la discussion.

## Technique

Page statique servie par GitHub Pages, sans build ni dépendance à installer.
Trois fichiers : `index.html`, `styles.css`, `app.js`. Les bibliothèques
(supabase-js, JSZip) viennent d'un CDN.

Les données et les photos sont dans Supabase (projet *Baby Miam*, schéma `public`,
objets préfixés `confignon_`, bucket privé `confignon-photos`). Le projet est
partagé avec babymiam.ch mais totalement cloisonné : tables séparées, bucket
séparé, et les comptes famille n'ont aucun accès aux données de Baby Miam
(celles-ci exigent `is_admin()`).

La clé Supabase présente dans `app.js` est la clé **publiable** : elle est faite
pour vivre dans la page. Toute la sécurité repose sur les règles RLS côté base :

- rien n'est lisible sans être connecté **et** rattaché à une famille ;
- on ne peut proposer une photo qu'au nom de sa propre famille ;
- on ne peut écrire que la ligne de vote de sa propre famille ;
- on ne peut modifier ou supprimer que ses propres photos ;
- la table des codes d'invitation n'est jamais exposée par l'API.

## Premier accès

Chaque personne crée son compte avec son email, un mot de passe, et le code
d'invitation de sa famille. Le code détermine le camp : impossible de voter à la
place de l'autre famille.

## Export

Le bouton **Exporter tout** produit un ZIP contenant :

- toutes les photos dans leur **fichier d'origine**, octet pour octet, sans
  recompression ni redimensionnement, rangées en dossiers par catégorie et
  nommées `statut__titre__famille.ext` ;
- `recapitulatif.csv` — titre, catégorie, auteur, statut, les deux votes, les
  deux motifs, lien source, date, nom et taille d'origine. Séparateur
  point-virgule et BOM UTF-8, donc lisible directement dans Excel.

C'est l'assurance anti-enfermement : à tout moment vous récupérez l'intégralité
du contenu, utilisable tel quel par un architecte ou une entreprise.

## Catégories

Fenêtres & menuiseries · Façade & crépi · Toiture · Volets & stores ·
Garde-corps · Portail & clôture · Terrasse · Éclairage extérieur ·
Couleurs & teintes · Divers
