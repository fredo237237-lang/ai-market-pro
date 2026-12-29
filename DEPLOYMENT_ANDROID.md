# Guide de déploiement depuis un téléphone Android

Vous pouvez déployer, configurer et administrer **DIGITAL MARKET PRO** directement depuis votre navigateur mobile Android (Chrome).

## 1. Préparer le code source sur GitHub

1. Depuis Google AI Studio, utilisez l'option **Export / Sync to GitHub** pour envoyer le projet dans un dépôt **privé** GitHub.
2. Vérifiez qu'aucun fichier `.env` contenant des clés secrètes n'est présent dans le dépôt (seul `.env.example` doit être versionné).

## 2. Déployer la plateforme en quelques clics

### Option A — Publication directe via Google AI Studio / Cloud Run (recommandée)
1. Appuyez sur **Publish / Deploy** depuis Google AI Studio sur Chrome.
2. Cloud SQL (PostgreSQL) et Firebase Authentication sont déjà provisionnés automatiquement.
3. Ouvrez **Settings → Secrets** et ajoutez vos variables de paiement (`PAYMENT_PROVIDER`, `PAYMENT_MODE`, `FLUTTERWAVE_*` ou `CINETPAY_*`).

### Option B — Hébergement externe économique (Render, Railway ou VPS)
1. Ouvrez [https://render.com](https://render.com) ou [https://railway.app](https://railway.app) dans Chrome.
2. Connectez votre compte GitHub et sélectionnez le dépôt **DIGITAL MARKET PRO**.
3. Configurez les commandes :
   - **Build Command** : `npm install && npm run build`
   - **Start Command** : `npm start`
4. Ajoutez une base de données PostgreSQL managée et copiez les variables `SQL_HOST`, `SQL_USER`, `SQL_PASSWORD`, `SQL_DB_NAME`, `APP_URL`, `ADMIN_EMAIL` et vos clés de paiement dans l'onglet **Environment**.
5. Exécutez la migration initiale (`npx drizzle-kit push --config=src/db/drizzle.config.ts`) depuis la console web du service.

## 3. Activer l'authentification Email / Mot de passe (optionnel)

La connexion Google fonctionne immédiatement. Pour activer également l'inscription classique par email et mot de passe :
1. Ouvrez la [console Firebase](https://console.firebase.google.com) sur Chrome.
2. Sélectionnez votre projet → **Authentication → Sign-in method**.
3. Activez **Email/Password** puis enregistrez.

## 4. Administrer le site depuis Android

1. Connectez-vous sur votre domaine public avec l'adresse définie dans `ADMIN_EMAIL` (`fredo237237@gmail.com`).
2. Ouvrez le menu mobile → **Admin**.
3. Vous pouvez ajouter des produits, téléverser des fichiers, modifier les prix des abonnements, créer des codes promo, consulter vos ventes et exporter une sauvegarde JSON directement depuis votre téléphone.
