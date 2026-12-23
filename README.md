# Confignon — villas-surbeauvent.ch

Mood board des deux villas jumelles du chemin de Sur Beauvent, à Confignon.
Trois espaces : **Villa Lovera**, **Villa Walder**, et l'**extérieur**, qui se
regarde une villa à la fois puisque les deux façades doivent s'accorder.

La couverture est le plan d'origine — façades nord-est, Gérard Samel architecte,
Genève, 13 avril 1961, échelle 1:50.

## Comment c'est rangé

Une photo porte elle-même son classement, il n'y a rien à créer :

| | Intérieur | Extérieur |
|---|---|---|
| Niveau 1 | Villa Lovera ou Walder | Extérieur |
| Niveau 2 | étage : sous-sol, rez-de-chaussée, premier | partie : façade, garage, jardin, terrasse |
| Niveau 3 | espace, choisi dans une liste figée | — |

L'extérieur est **commun aux deux villas** : un seul mood board, toutes les
photos ensemble, puisque les deux façades doivent s'accorder. Il a aussi son
propre brief, à côté de celui de chaque villa.

Les listes d'espaces sont dans `app.js`, constante `SPACES`. L'étage conditionne
la liste : tant qu'il n'est pas choisi, on ne peut pas choisir d'espace.

## Comment ça s'utilise

1. Le mot de passe, une fois par appareil. Puis la couverture plein écran.
2. Le menu, en haut à gauche, donne les trois espaces. Les villas se déplient
   par étage, l'extérieur par villa puis par partie.
3. Une villa s'ouvre en **une seule page qui défile**, un bandeau par étage,
   la mosaïque dessous. Les photos gardent leurs proportions d'origine.
4. Un clic sur une photo l'ouvre en grand, avec sa description et son
   classement. De là : **Modifier** ou **Supprimer**.

**Ajouter une photo** est dans le menu, et nulle part ailleurs. Une photo à la
fois, avec sa section, son classement et une description facultative.

Supprimer demande confirmation, puis laisse sept secondes pour **Annuler** —
tant que le bandeau est là, ni la ligne ni les fichiers n'ont bougé.

## Le mot de passe

Un seul, partagé. Il **n'est pas dans le code** : il vit dans l'authentification
Supabase. Sans session, la base ne rend rien. Pour le changer : tableau de bord
Supabase → Authentication → `maison@confignon.ch`. Rien à redéployer.

Les **fichiers photo** restent servis par un bucket public, pour que le CDN les
mette en cache et qu'ils s'affichent vite. Leurs adresses sont des UUID, donc
non devinables, mais une adresse de photo partagée reste ouvrable sans mot de
passe. C'est le prix de la rapidité, assumé pour des photos d'inspiration.

## Les photos

Redimensionnées et converties en **WebP sur l'appareil** avant l'envoi, en deux
tailles : 900 px pour les mosaïques, 2000 px pour le plein écran. L'original
n'est pas conservé.

- envoyer depuis un téléphone prend quelques secondes au lieu d'une minute ;
- une mosaïque de vingt photos pèse quelques centaines de kilo-octets ;
- le HEIC des iPhone devient lisible partout, puisqu'il est converti à l'envoi ;
- le gigaoctet gratuit de Supabase tient environ deux mille photos.

Les vignettes portent leurs dimensions dans le HTML : la mosaïque ne saute pas
pendant le chargement. Chargement différé, décodage asynchrone, cache d'un an
sur les fichiers.

## Technique

Page statique, aucun build. `index.html`, `styles.css`, `app.js`, `cover.jpg`,
`netlify.toml`. La seule bibliothèque est `supabase-js`, chargée d'un CDN.
L'écran courant vit dans le `#` de l'URL, pour que le bouton retour du
téléphone fasse ce qu'on attend de lui.

**Hébergement** : Netlify, branché sur ce dépôt — un `git push` sur `main`
met le site à jour. Domaine `villas-surbeauvent.ch`, enregistré chez Infomaniak.

### Données

Projet Supabase **Baby Miam** (`gfpffprwjxkkfxxelgiw`), partagé avec un autre
site, d'où le préfixe sur tout :

| Objet | Rôle |
|---|---|
| `confignon_images` | une ligne par photo : classement, description, chemins, dimensions |
| bucket `confignon-photos` | les fichiers, rangés par section |

Une contrainte en base garantit qu'une photo est soit d'intérieur (étage +
espace), soit d'extérieur (villa + partie), jamais les deux. Lecture et
écriture réservées au rôle `authenticated`.

La clé Supabase dans `app.js` est la clé **publiable** : faite pour vivre dans
la page, elle ne donne accès à rien sans session.

## Développement

```bash
python3 -m http.server 8765
```
