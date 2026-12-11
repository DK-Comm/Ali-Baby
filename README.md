# Ali-Baby

Application Android de suivi des biberons d'un nouveau-né, partagée entre les deux parents.

## Ce que fait l'appli

- **Saisie à une main**, dans un bandeau fixe en bas de l'accueil : le biberon (curseurs) et le bouton côte à côte.
- **« Biberon maintenant »** horodate la prise ; l'heure ne se saisit pas à la main (correction possible en cas d'oubli).
- **Deux curseurs dans le même biberon**, 0 à 300 ml par pas de 5 ml : quantité préparée, puis niveau restant. Bu = préparé − reste.
- **Compléments** : plusieurs biberons dans une même session (pics de croissance), sans décaler l'alarme.
- **Bandeau biberon repliable** : languette à tirer vers le haut / le bas (ou appui, ou geste retour) ; cases Urine / Selle / Vit. D / Nombril, température et observation (saisie ou dictée) visibles en permanence, même avant de lancer le biberon.
- **Réinitialiser** (Réglages, confirmation en deux étapes) : efface biberons et mesures sur les deux téléphones, garde les réglages. Le tableur Google fige les lignes déjà écrites et les nouvelles saisies s’ajoutent à la suite.
- **Accueil personnalisable** : cartes réorganisables par glisser-déposer (appui long ou poignée), ajout / retrait de cartes (« Personnaliser l’accueil »), le tout mémorisé par téléphone ; bouton clair / sombre.
- **Alarme sonore** : à l’heure du biberon moins le temps de préparation (réglable sur l’accueil, par téléphone). Module Android natif (`android/app/src/main/java/com/dkcomm/alibaby/Alarm*.java`) : sonne sur le flux « alarme », en boucle, 3 min au plus ; les rappels 15 / 10 / 5 min restent de simples notifications.
- **Sein** : un chrono par côté (gauche, droit) affiché en temps réel, début / fin d'un appui ; molettes pour corriger.
- **Cases** urine, selle, vitamine D, nombril, **température** et **observation dictée** directement dans le bandeau pendant la session ; fiche complète pour le reste.
- **Calculs automatiques** : laps réel depuis le biberon précédent, cumul du jour, prochain biberon (heure + intervalle réglable, 3 h par défaut).
- **Dose quotidienne recommandée** recalculée selon l'âge (date de naissance) ou le poids ; paliers modifiables.
- **Rappels** du prochain biberon : 15, 10, 5 min avant et à l'heure par défaut ; liste modifiable par téléphone (ajout, suppression, pas de 5 min), annulée et reprogrammée à chaque nouvelle saisie.
- **Graphiques** : cumul du jour sur l'accueil ; par jour, semaine, mois, tout ; profil horaire.
- **Prévision** de la quantité à préparer et suivi du lait jeté (préparé − bu).
- **Journal** en cartes de session, une ligne par biberon, avec « Saisi par ».
- **Tableur Google rempli automatiquement** après chaque saisie (sauvegarde .xlsx possible dans Réglages).
- **Croissance (silo « Poids »)** : poids, taille et périmètre crânien saisis sur une réglette, courbes avec percentiles OMS (P3 à P97, filles / garçons) et prise de poids par jour ; code dans `src/growth/`, données dans `data/growth.json`.
- **Lait non bu** : par biberon, par jour et en cumul.

## Partage des données

Les données sont des fichiers JSON (`data/AAAA-MM.json`, `data/settings.json`) dans un **dépôt GitHub privé**, distinct de celui-ci. L'appli refuse un dépôt public.

1. Créer un dépôt privé, par exemple `ali-baby-data`.
2. Chaque parent crée un jeton *fine-grained* limité à ce dépôt, permission **Contents : Read and write**.
3. Dans l'appli : prénom, `propriétaire/dépôt`, jeton.

Les saisies hors ligne sont conservées sur le téléphone puis fusionnées au retour du réseau.

## Relier le tableur Google

À faire une fois, dans le tableur :

1. Extensions → Apps Script, coller le contenu de `google-sheet/Code.gs`, enregistrer.
2. Déployer → Nouveau déploiement → Application Web ; exécuter en tant que « Moi », accès « Tout le monde ».
3. Copier l'URL (terminée par `/exec`) dans l'appli : Réglages → Tableur Google.

L'appli réécrit alors les onglets `Ali-Baby` (une ligne par biberon) et `Synthèse par jour`. Le réglage est partagé avec l'autre parent via le dépôt de données.

## Obtenir l'APK

Chaque `push` lance le workflow **APK Android**, qui publie l'APK dans les *Releases* du dépôt.

À faire une fois, pour que les mises à jour s'installent par-dessus l'ancienne version :

```bash
./scripts/setup-signing.sh
```

## Développement

```bash
npm install
npm run dev      # appli dans le navigateur
npm test         # tests des calculs
npm run android  # build web + synchronisation du projet Android
```

Pile technique : React, Vite, TypeScript, Capacitor 8.

## Sources

Courbes de croissance : normes OMS (Child Growth Standards), paramètres L, M, S repris du paquet `pygrowup` (UNICEF, licence BSD) et embarqués dans `src/growth/who.ts`.
