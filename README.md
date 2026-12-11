# Confignon

Mood board des deux villas jumelles de Confignon. Trois espaces : **Lovera ·
intérieur**, **Walder · intérieur**, et **Extérieur · partagé** — les intérieurs
appartiennent à chaque famille, l'extérieur doit s'accorder entre les deux.

Chaque espace contient des **pièces** — salle de bain, entrée, dressing, couloir,
porte d'entrée, n'importe quelle partie de la maison. Chaque pièce a sa
description et autant de photos qu'on veut, chacune avec sa légende. Une carte
spéciale en tête de grille porte la **description de la maison** en texte
enrichi.

## Comment ça s'utilise

1. On ouvre la page, on entre le mot de passe. Une seule fois par appareil.
2. On choisit un mood board. Le toggle en haut permet d'en changer sans revenir
   en arrière.
3. On clique une pièce pour la regarder : sa description, puis une mosaïque de
   photos. Un appui sur une photo l'ouvre en plein écran avec sa légende.

Il y a deux endroits où l'on modifie, et ils ne se mélangent pas :

| Bouton | Ce qu'il ouvre |
|---|---|
| **Modifier** sur un mood board | ajouter une pièce, supprimer une pièce |
| **Modifier** dans une pièce | photos, légendes, nom et description de la pièce |

Pendant qu'on modifie un board, les deux autres sont verrouillés : on ne touche
pas chez les voisins par distraction.

Les suppressions sont immédiates, sans fenêtre de confirmation, mais un bandeau
**Annuler** reste sept secondes en bas de l'écran. Tant qu'il est là, rien n'est
perdu : la ligne revient et les fichiers n'ont pas bougé.

## Le mot de passe

Un seul mot de passe, partagé entre les quatre. Il **n'est pas dans le code** :
il vit dans l'authentification Supabase, et la page se contente de le lui
soumettre. Sans lui, la base ne rend rien — ni les pièces, ni les légendes, ni
les descriptions.

Ce que ça protège et ce que ça ne protège pas :

- un inconnu qui tombe sur l'adresse ne voit rien et ne peut rien supprimer ;
- les **fichiers photo** restent servis par un bucket public, pour que le CDN
  les mette en cache et qu'elles s'affichent vite. Leurs adresses sont des UUID,
  donc non devinables, mais une adresse de photo partagée reste ouvrable sans
  mot de passe. C'est le prix de la rapidité, assumé pour des photos
  d'inspiration.

Pour changer le mot de passe : tableau de bord Supabase → Authentication →
l'utilisateur `maison@confignon.ch` → réinitialiser. Rien à redéployer.

## Les photos

Elles sont redimensionnées et converties en **WebP sur l'appareil** avant
l'envoi, en deux tailles : une vignette de 900 px pour les grilles, une grande
de 1800 px pour le plein écran. L'original n'est pas conservé.

Conséquences voulues :

- envoyer depuis un téléphone en 4G prend quelques secondes au lieu d'une
  minute — on envoie ~400 Ko au lieu de 5 Mo ;
- une grille de vingt pièces se charge en quelques centaines de kilo-octets ;
- le HEIC des iPhone devient visible sur Android et sur n'importe quel
  navigateur, puisqu'il est converti à l'envoi ;
- le gigaoctet gratuit de Supabase tient environ deux mille photos.

## Technique

Page statique servie par GitHub Pages. Aucun build, aucune dépendance à
installer. Trois fichiers :

- `index.html` — la coquille et les polices ;
- `styles.css` — toute la mise en forme, mode sombre compris ;
- `app.js` — l'application entière.

La seule bibliothèque est `supabase-js`, chargée depuis un CDN. L'adresse de
l'écran courant vit dans le `#` de l'URL, pour que le bouton retour du téléphone
fasse ce qu'on attend de lui.

### Données

Projet Supabase **Baby Miam** (`gfpffprwjxkkfxxelgiw`), partagé avec un autre
site — tout est préfixé pour rester cloisonné :

| Objet | Rôle |
|---|---|
| `confignon_rooms` | les pièces : board, nom, description, ordre |
| `confignon_photos` | les photos : pièce, chemins vignette et grande, légende, ordre |
| `confignon_descriptions` | une description de maison par board, en HTML |
| bucket `confignon-photos` | les fichiers, rangés en `board/pièce/photo` |

Lecture et écriture sont réservées au rôle `authenticated` : sans session, les
trois tables ne renvoient rien. Le reste du projet (recettes, articles) reste
fermé de son côté, derrière sa propre règle `is_admin()`, que ce compte ne
satisfait pas.

La clé Supabase présente dans `app.js` est la clé **publiable** : elle est faite
pour vivre dans la page et ne donne accès à rien sans session.

## Développement

```bash
python3 -m http.server 8765
```

Puis `http://localhost:8765`. Il n'y a rien d'autre à lancer.
