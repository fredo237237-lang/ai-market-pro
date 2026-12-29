# Configuration des comptes de paiement (Cameroun & International)

DIGITAL MARKET PRO prend en charge **Flutterwave** et **CinetPay** pour accepter :
- **MTN Mobile Money** (Cameroun — XAF)
- **Orange Money** (Cameroun — XAF)
- **Visa** (International)
- **Mastercard** (International)

## Option 1 : Flutterwave (recommandée pour Cameroun + International)

1. Créez un compte marchand sur [https://dashboard.flutterwave.com](https://dashboard.flutterwave.com).
2. Complétez la vérification d'identité / KYC entreprise et activez les moyens de paiement **Mobile Money Francophone (Cameroun)** et **Cards (Visa / Mastercard)**.
3. Dans **Settings → API Keys**, copiez vos clés :
   - `FLUTTERWAVE_PUBLIC_KEY`
   - `FLUTTERWAVE_SECRET_KEY` (uniquement côté serveur !)
4. Dans **Settings → Webhooks** :
   - URL de webhook : `https://VOTRE_DOMAINE/api/webhooks/flutterwave`
   - Définissez un **Secret Hash** robuste et placez la même valeur dans `FLUTTERWAVE_WEBHOOK_HASH`.
5. Définissez dans vos variables d'environnement :
   ```env
   PAYMENT_PROVIDER="flutterwave"
   PAYMENT_MODE="live"
   ```
   (Utilisez d'abord les clés de test Flutterwave avec `PAYMENT_MODE="sandbox"` pour valider un vrai appel API de test.)

## Option 2 : CinetPay

1. Créez un compte marchand sur [https://cinetpay.com](https://cinetpay.com).
2. Soumettez vos justificatifs d'activité pour activer MTN Mobile Money Cameroun, Orange Money Cameroun et cartes bancaires.
3. Récupérez dans votre back-office CinetPay :
   - `CINETPAY_API_KEY`
   - `CINETPAY_SITE_ID`
   - `CINETPAY_SECRET_KEY`
4. Configurez l'URL de notification (webhook) :
   - `https://VOTRE_DOMAINE/api/webhooks/cinetpay`
5. Définissez dans vos variables d'environnement :
   ```env
   PAYMENT_PROVIDER="cinetpay"
   PAYMENT_MODE="live"
   ```

## Retraits et règlements marchands

Les retraits vers **MTN Mobile Money**, **Orange Money** ou un **compte bancaire** doivent **toujours** être exécutés depuis le tableau de bord officiel de votre compte marchand vérifié Flutterwave ou CinetPay (selon les conditions d'éligibilité de votre pays).
Dans **Administration → Revenus & transferts** de DIGITAL MARKET PRO, vous pouvez journaliser chaque transfert effectué avec sa référence officielle pour conserver une comptabilité nette transparente (brut, commissions, remboursements, net transféré).

## Protocole de test avant la mise en production

1. Ajoutez un produit dans votre panier et validez la commande en **mode sandbox**.
2. Cliquez sur **« Simuler succès webhook »** pour vérifier :
   - La journalisation dans **Administration → Commandes & webhooks**.
   - Le passage automatique de la commande au statut **Confirmé**.
   - L'activation immédiate du téléchargement sécurisé dans **Mon compte → Téléchargements**.
   - L'attribution de la commission de parrainage si un code a été appliqué.
3. Répétez le test avec **« Simuler échec »** pour confirmer qu'aucun fichier n'est débloqué en cas d'échec.
4. Passez ensuite aux clés réelles **Test** de Flutterwave/CinetPay, puis aux clés **Live** une fois la validation marchande approuvée.
