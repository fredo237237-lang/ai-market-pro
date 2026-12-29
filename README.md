# DIGITAL MARKET PRO

Plateforme e-commerce numérique complète (frontend React + Vite + Tailwind, backend Express + TypeScript, base de données PostgreSQL avec Drizzle ORM, authentification Firebase Auth, intégrations passerelles Flutterwave et CinetPay pour MTN Mobile Money, Orange Money, Visa et Mastercard).

## Architecture du projet

- `server.ts` — Serveur Express sécurisé (`helmet`, rate limiting, routes API, webhooks signés, téléchargements protégés HMAC, montage Vite en développement et fichiers statiques en production).
- `src/db/schema.ts` — Schéma PostgreSQL complet (18 tables : utilisateurs, catégories, produits, abonnements, commandes, paiements, logs webhooks, remboursements, téléchargements, parrainages, avis vérifiés, codes promo, newsletter, paramètres, transferts marchands, visites).
- `src/db/drizzle.config.ts` — Configuration Drizzle Kit pour migrations PostgreSQL.
- `src/db/seed.ts` — Initialisation idempotente des 10 catégories, produits de départ, fichiers numériques privés dans `./storage/private/`, formules d'abonnement (`BASIC`, `PREMIUM`, `BUSINESS`) et code promo `BIENVENUE10`.
- `src/lib/payments.ts` — Intégration serveur Flutterwave v3 & CinetPay v2 avec vérification serveur-à-serveur et contrôle de signature webhook (`verif-hash` / `x-token`).
- `src/lib/orderService.ts` — Confirmation atomique idempotente (protection contre les doubles paiements), activation des abonnements, déblocage des téléchargements et récompenses de parrainage basées uniquement sur les ventes réelles.
- `src/lib/security.ts` — Jetons de téléchargement signés (HMAC SHA-256, expiration 5 min), confinement de chemin fichier, sanitisation d'URL et limitation de débit.
- `src/components/` — Interface responsive Bleu Nuit, Violet et Blanc (`ProductCard`, `ProductModal`, `CartDrawer`, `AuthModal`, `AccountView`, `AdminDashboard`).

## Installation et exécution

1. Copier `.env.example` vers `.env` et renseigner les variables requises.
2. Installer les dépendances :
   ```bash
   npm install
   ```
3. Appliquer le schéma PostgreSQL :
   ```bash
   npx drizzle-kit push --config=src/db/drizzle.config.ts
   ```
4. Démarrer en développement :
   ```bash
   npm run dev
   ```
5. Compiler pour la production :
   ```bash
   npm run build
   npm start
   ```

## Comptes de paiement et mode test

Tant que les clés API Flutterwave ou CinetPay ne sont pas renseignées et que `PAYMENT_MODE=sandbox`, la plateforme expose explicitement un **mode test local** qui permet de valider toute la chaîne (commande → webhook signé journalisé → confirmation idempotente → téléchargement protégé → récompense de parrainage) **sans débiter d'argent réel**.

Consultez également :
- [PAYMENT_SETUP.md](./PAYMENT_SETUP.md) — Guide de configuration Flutterwave et CinetPay (MTN MoMo, Orange Money, Visa, Mastercard).
- [DEPLOYMENT_ANDROID.md](./DEPLOYMENT_ANDROID.md) — Guide pas-à-pas pour déployer et administrer la plateforme depuis un téléphone Android.

## Sécurité appliquée

- Requêtes PostgreSQL paramétrées via Drizzle ORM (aucune concaténation SQL).
- Validation stricte des entrées avec `zod`.
- Authentification vérifiée côté serveur (`firebase-admin` `verifyIdToken`).
- Contrôle d'accès administrateur (`role === 'admin'`, initialisé pour `ADMIN_EMAIL`).
- Aucune confirmation de paiement basée uniquement sur le navigateur.
- Vérification cryptographique des webhooks avec comparaison en temps constant (`timingSafeEqual`).
- Téléchargements privés hors dossier public, jetons expirables 5 minutes et contrôle de confinement `path.sep`.
- Clés secrètes exclusivement dans les variables d'environnement serveur.
