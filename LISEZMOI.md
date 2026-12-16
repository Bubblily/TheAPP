# Bubblily — version de test branchée sur Firebase

Cette version utilise la base Firebase **bubblily-test**. Ta base actuelle, **bubblily-gestion**, n'est jamais touchée.
Pour changer de base, il suffit de modifier `config.js`.

## 1. Mettre l'appli en ligne (GitHub Pages)
1. Sur GitHub, ouvre ton dépôt `bubblily-stock`, puis **Add file → Upload files**.
2. Glisse **le dossier `test` entier** (celui qui contient ce fichier) dans la page, puis clique sur **Commit changes**.
3. Une à deux minutes plus tard, l'appli est disponible à l'adresse
   `https://<ton-nom-github>.github.io/bubblily-stock/test/`.
   Ton appli actuelle, à la racine du dépôt, ne change pas.

## 2. Créer les comptes
Console Firebase → projet **bubblily-test** → Authentication → Utilisateurs → **Ajouter un utilisateur**.
- `abehrouz.nasreddine@gmail.com` : compte **Maître** (accès complet, journal des corrections).
- Tout autre e-mail : compte **Manager**.

## 3. Importer les données
Connecte-toi avec le compte Maître. Comme la base est vide, l'appli propose de **choisir le fichier d'export**.
Choisis l'export JSON de `stockapp`. Plus tard, tu peux recopier la base à tout moment depuis **Plus → Données de test**.

## 4. Installer sur les tablettes et téléphones
- **Le plus simple :** sous Android, ouvre l'adresse dans Chrome, puis menu ⋮ → **Installer l'application**.
  Chrome installe alors une vraie appli Android, avec son icône.
- **Fichier .apk à partager :** sur https://www.pwabuilder.com, colle l'adresse de l'appli, puis
  **Package for stores → Android → Download**. Le zip contient un fichier `.apk` à installer sur chaque appareil.
  Il faut autoriser « Installer des applis inconnues ».

Quand l'appli en ligne est mise à jour, les appareils ont la nouvelle version au prochain lancement, sans réinstaller.

## Page client (Click & Collect)
Le lien à partager aux clients est affiché dans l'onglet **Commandes** (c'est l'adresse de l'appli suivie de `#client`).
Les clients commandent sans compte. La tablette sonne à chaque nouvelle commande, à condition d'avoir touché l'écran une fois depuis l'ouverture de l'appli.

## Organisation de la base
- `stockapp/` : les données de gestion, dans le même format que ta base actuelle.
- `journal/` : le journal des corrections. Seul le Maître peut le lire ; tout le monde peut y ajouter une ligne, personne ne peut en effacer.
- `cc_orders/` : les commandes en ligne. Les clients peuvent seulement en créer.
- `public/` : la carte et les horaires lus par la page client. L'appli de l'équipe les met à jour automatiquement.
