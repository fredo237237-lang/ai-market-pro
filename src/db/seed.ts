import fs from 'node:fs';
import path from 'node:path';
import { eq } from 'drizzle-orm';
import { db } from './index.ts';
import {
  categories,
  products,
  promoCodes,
  siteSettings,
  subscriptionPlans,
} from './schema.ts';

const PRIVATE_DIR = path.resolve(process.env['PRIVATE_STORAGE_DIR'] || './storage/private');

function ensureStarterDigitalFiles() {
  if (!fs.existsSync(PRIVATE_DIR)) {
    fs.mkdirSync(PRIVATE_DIR, { recursive: true });
  }

  const files: Record<string, string> = {
    'guide-business-digital-2026.md': `# Guide Stratégique : Lancer une Entreprise Numérique au Cameroun & à l'International\n\nMerci pour votre confiance envers **DIGITAL MARKET PRO**.\n\n## Sommaire\n1. Valider une offre numérique rentable en Afrique francophone et à l'international\n2. Structurer ses prix en FCFA (XAF) et en Euros (EUR)\n3. Accepter MTN Mobile Money, Orange Money, Visa et Mastercard\n4. Automatiser la livraison sécurisée des produits numériques\n5. Développer un tunnel d'acquisition WhatsApp, Facebook et TikTok\n\n## Checklist de lancement rapide\n- [ ] Définir une niche précise et un problème concret\n- [ ] Préparer 1 ressource gratuite (aimant à prospects) pour la formule BASIC\n- [ ] Configurer les comptes marchands Flutterwave ou CinetPay\n- [ ] Activer les webhooks signés et tester une transaction en sandbox\n- [ ] Mettre en place un programme de parrainage adossé aux ventes réelles\n`,
    'pack-cv-lettres-pro.html': `<!doctype html><html lang="fr"><head><meta charset="utf-8"><title>Modèle CV Exécutif — Digital Market Pro</title><style>body{font-family:Arial,sans-serif;max-width:780px;margin:40px auto;color:#0B1120;line-height:1.5;padding:24px;border:1px solid #e2e8f0}h1{color:#0B1120;margin-bottom:4px}h2{color:#6D28D9;border-bottom:1px solid #e2e8f0;padding-bottom:6px;margin-top:24px;font-size:15px;text-transform:uppercase;letter-spacing:.06em}</style></head><body><h1>PRÉNOM NOM</h1><p>Douala / Yaoundé / Remote · email@exemple.com · +237 6XX XXX XXX</p><h2>Profil</h2><p>Remplacez ce paragraphe par votre résumé exécutif en 3 lignes orientées résultats chiffrés.</p><h2>Expériences Professionnelles</h2><p><strong>Poste occupé — Entreprise</strong> (2023 – Présent)</p><ul><li>Réalisation mesurable 1</li><li>Réalisation mesurable 2</li></ul><h2>Formation &amp; Certifications</h2><p>Diplôme — Établissement (Année)</p><h2>Compétences Clés</h2><p>Gestion de projet · Analyse financière · Outils numériques · Langues (Français, Anglais)</p></body></html>`,
    'kit-templates-saas-landing.md': `# Kit Templates Landing Page & Tunnel de Vente — DIGITAL MARKET PRO\n\n## Contenu du kit\n- Structure complète de page d'accueil haute conversion\n- Blocs Hero, Preuve sociale, Grille tarifaire et FAQ\n- Palette Bleu Nuit (#0B1120), Violet (#6D28D9) et Blanc (#FFFFFF)\n- Guide d'adaptation mobile-first (Android & iPhone)\n- Checklist SEO (balises meta, OpenGraph, données structurées JSON-LD)\n`,
    'manuel-prompts-ia-entrepreneurs.md': `# Bibliothèque de 120 Prompts IA pour Entrepreneurs & Créateurs\n\n## Catégories incluses\n1. Marketing & Copywriting (WhatsApp, Facebook Ads, TikTok scripts)\n2. Rédaction de propositions commerciales & devis clients\n3. Structuration de formations et ebooks\n4. Service client automatisé & réponses rapides\n5. Planification financière et tableaux de bord\n\n## Exemple de prompt haute précision\n"Agis comme un directeur marketing spécialisé sur le marché camerounais et francophone. Rédige une séquence de 3 messages WhatsApp courts pour présenter [NOM DU PRODUIT] à [CIBLE], en mettant en avant le bénéfice mesurable et un appel à l'action clair."\n`,
    'pack-entrepreneur-starter-checklist.md': `# Pack Entrepreneur Digital — Modèles & Feuille de Route 90 Jours\n\n## Inclus dans votre pack\n- Modèle de plan d'affaires allégé (Lean Canvas)\n- Tableau de suivi des ventes, commissions passerelle et marge nette\n- Scripts de prospection B2B & suivi client\n- Contrat type de prestation de services digitaux\n- Checklist fiscale et administrative de démarrage\n`,
    'fiche-lancement-projet-web.md': `# Cahier des Charges Type — Développement Web & Identité Visuelle\n\n## Étapes du service\n1. Audit et cadrage des objectifs commerciaux\n2. Architecture UX/UI et validation des maquettes\n3. Développement responsive et intégration des paiements\n4. Tests de sécurité, SEO et performance mobile\n5. Mise en production et passation complète\n\nRépondez à votre email de confirmation avec vos objectifs et vos références visuelles pour démarrer l'accompagnement.\n`,
    'ebook-gratuit-demarrer-en-ligne.md': `# Ebook Gratuit : Les 7 Piliers d'une Activité Numérique Rentable\n\nRessource offerte aux membres **DIGITAL MARKET PRO (Formule BASIC)**.\n\n1. Résoudre un problème précis avant de créer un produit.\n2. Proposer des moyens de paiement locaux (MTN MoMo, Orange Money) et internationaux.\n3. Soigner la lisibilité mobile (majorité du trafic au Cameroun).\n4. Protéger les fichiers numériques contre le partage non autorisé.\n5. Mesurer ses vrais chiffres (visites, conversions, revenus nets).\n6. Fidéliser via les abonnements mensuels et annuels.\n7. Construire sa crédibilité uniquement avec de vrais avis vérifiés.\n`,
  };

  for (const [name, content] of Object.entries(files)) {
    const filePath = path.join(PRIVATE_DIR, name);
    if (!fs.existsSync(filePath)) {
      fs.writeFileSync(filePath, content, 'utf8');
    }
  }
}

export async function runSeed(): Promise<void> {
  ensureStarterDigitalFiles();

  // 1. Seed the 10 exact requested categories
  const categoryData = [
    { slug: 'formations', name: 'Formations numériques', description: 'Parcours pratiques et ateliers vidéo pour maîtriser les métiers du digital.', sortOrder: 1 },
    { slug: 'ebooks', name: 'Livres électroniques et ebooks', description: 'Guides complets et manuels stratégiques à lire sur mobile et ordinateur.', sortOrder: 2 },
    { slug: 'templates', name: 'Templates et modèles professionnels', description: 'Supports prêts à personnaliser pour accélérer vos présentations et campagnes.', sortOrder: 3 },
    { slug: 'cv', name: 'CV et lettres de motivation', description: 'Modèles exécutifs structurés pour décrocher des entretiens au Cameroun et à l\'international.', sortOrder: 4 },
    { slug: 'logiciels', name: 'Applications et logiciels', description: 'Outils de productivité et utilitaires prêts à déployer.', sortOrder: 5 },
    { slug: 'sites-web', name: 'Sites web prêts à l\'emploi', description: 'Architectures web modernes responsive prêtes à personnaliser.', sortOrder: 6 },
    { slug: 'outils-ia', name: 'Outils d\'intelligence artificielle', description: 'Bibliothèques de prompts, workflows d\'automatisation et guides IA appliqués.', sortOrder: 7 },
    { slug: 'packs-entrepreneurs', name: 'Packs pour entrepreneurs', description: 'Coffrets complets réunissant modèles, plans d\'action et contrats types.', sortOrder: 8 },
    { slug: 'services-graphiques', name: 'Services de création graphique', description: 'Identité visuelle, logos professionnels et kits réseaux sociaux sur mesure.', sortOrder: 9 },
    { slug: 'services-web', name: 'Services de développement web', description: 'Conception de sites e-commerce, plateformes SaaS et intégrations de paiement.', sortOrder: 10 },
  ];

  for (const cat of categoryData) {
    await db
      .insert(categories)
      .values(cat)
      .onConflictDoNothing({ target: categories.slug });
  }

  const allCategories = await db.select().from(categories);
  const catMap = new Map(allCategories.map((c) => [c.slug, c.id]));

  // 2. Seed initial real catalog items (using the 6 generated studio images)
  const productData = [
    {
      categorySlug: 'ebooks',
      slug: 'guide-7-piliers-activite-numerique',
      title: 'Les 7 piliers d\'une activité numérique rentable',
      shortDescription: 'Guide d\'introduction offert aux membres inscrits sur la formule Basic.',
      description: 'Un manuel clair et direct pour structurer votre offre numérique, accepter les paiements mobiles et internationaux et livrer vos fichiers de manière sécurisée.',
      productType: 'digital',
      priceXaf: 0,
      compareAtPriceXaf: null,
      priceEurCents: 0,
      imageUrl: '/src/assets/images/cat_formations_ebook_1798557990280.jpg',
      fileKey: 'ebook-gratuit-demarrer-en-ligne.md',
      fileName: '7-Piliers-Activite-Numerique.md',
      fileSizeLabel: 'Ressource gratuite · MD',
      minSubscriptionTier: 'BASIC',
      isFeatured: true,
    },
    {
      categorySlug: 'formations',
      slug: 'formation-business-digital-cameroun',
      title: 'Maîtriser le e-commerce numérique en Afrique',
      shortDescription: 'Stratégie complète de vente de produits digitaux, MTN MoMo, Orange Money et export international.',
      description: 'Une formation structurée autour de cas pratiques concrets : choix du créneau, tarification en FCFA et en EUR, tunnels WhatsApp et Facebook, sécurisation des téléchargements et suivi comptable net.',
      productType: 'digital',
      priceXaf: 9000,
      compareAtPriceXaf: 15000,
      priceEurCents: 1380,
      imageUrl: '/src/assets/images/cat_formations_ebook_1798557990280.jpg',
      fileKey: 'guide-business-digital-2026.md',
      fileName: 'Formation-Ecommerce-Numerique.md',
      fileSizeLabel: 'Module complet · MD',
      minSubscriptionTier: 'PREMIUM',
      isFeatured: true,
    },
    {
      categorySlug: 'cv',
      slug: 'pack-cv-executif-lettres',
      title: 'Pack CV exécutif & lettres de motivation',
      shortDescription: 'Modèle HTML épuré et trame de lettre de motivation adaptés aux recruteurs internationaux.',
      description: 'Structure claire, hiérarchie typographique lisible et sections orientées résultats pour présenter votre parcours professionnel avec rigueur. Exportable facilement en PDF depuis votre navigateur.',
      productType: 'digital',
      priceXaf: 3000,
      compareAtPriceXaf: 5000,
      priceEurCents: 480,
      imageUrl: '/src/assets/images/cat_entrepreneur_pack_1798557989977.jpg',
      fileKey: 'pack-cv-lettres-pro.html',
      fileName: 'Modele-CV-Executif.html',
      fileSizeLabel: 'Template modifiable · HTML',
      minSubscriptionTier: 'PREMIUM',
      isFeatured: true,
    },
    {
      categorySlug: 'templates',
      slug: 'kit-templates-landing-page',
      title: 'Kit templates landing page haute conversion',
      shortDescription: 'Architecture prête à l\'emploi pour vos pages de vente, abonnements et formulaires de contact.',
      description: 'Inclut la structure complète de page commerciale responsive, la checklist SEO OpenGraph/JSON-LD et la charte typographique Bleu Nuit, Violet et Blanc.',
      productType: 'digital',
      priceXaf: 7200,
      compareAtPriceXaf: 12000,
      priceEurCents: 1140,
      imageUrl: '/src/assets/images/cat_templates_web_1798557989074.jpg',
      fileKey: 'kit-templates-saas-landing.md',
      fileName: 'Kit-Templates-Landing-Page.md',
      fileSizeLabel: 'Kit structuré · MD',
      minSubscriptionTier: 'PREMIUM',
      isFeatured: true,
    },
    {
      categorySlug: 'outils-ia',
      slug: 'bibliotheque-120-prompts-ia-pro',
      title: 'Bibliothèque de 120 prompts IA pour business',
      shortDescription: 'Scénarios opérationnels pour le marketing WhatsApp, la prospection, la rédaction et l\'analyse.',
      description: 'Des instructions précises conçues pour gagner plusieurs heures par semaine sur vos scripts TikTok, campagnes Facebook, propositions commerciales et plans de formation.',
      productType: 'digital',
      priceXaf: 6000,
      compareAtPriceXaf: 10000,
      priceEurCents: 900,
      imageUrl: '/src/assets/images/cat_ai_software_1798557990397.jpg',
      fileKey: 'manuel-prompts-ia-entrepreneurs.md',
      fileName: 'Bibliotheque-Prompts-IA.md',
      fileSizeLabel: 'Guide pratique · MD',
      minSubscriptionTier: 'BUSINESS',
      isFeatured: true,
    },
    {
      categorySlug: 'packs-entrepreneurs',
      slug: 'pack-entrepreneur-starter-90-jours',
      title: 'Pack entrepreneur digital — 90 jours',
      shortDescription: 'Feuille de route, Lean Canvas, scripts B2B et modèle de contrat de prestation.',
      description: 'Tout le nécessaire pour cadrer votre activité numérique, calculer vos marges nettes après frais de passerelle et sécuriser vos premières missions clients.',
      productType: 'bundle',
      priceXaf: 15000,
      compareAtPriceXaf: 25000,
      priceEurCents: 2340,
      imageUrl: '/src/assets/images/cat_entrepreneur_pack_1798557989977.jpg',
      fileKey: 'pack-entrepreneur-starter-checklist.md',
      fileName: 'Pack-Entrepreneur-90-Jours.md',
      fileSizeLabel: 'Coffret complet · MD',
      minSubscriptionTier: 'BUSINESS',
      isFeatured: true,
    },
    {
      categorySlug: 'sites-web',
      slug: 'site-vitrine-ecommerce-pret-a-lemploi',
      title: 'Architecture e-commerce prête à l\'emploi',
      shortDescription: 'Spécifications complètes et gabarits de déploiement pour boutique numérique responsive.',
      description: 'Préparez rapidement la mise en ligne de votre vitrine commerciale avec suivi de commandes, téléchargements sécurisés et intégration mobile-first.',
      productType: 'digital',
      priceXaf: 27000,
      compareAtPriceXaf: 45000,
      priceEurCents: 4140,
      imageUrl: '/src/assets/images/cat_templates_web_1798557989074.jpg',
      fileKey: 'kit-templates-saas-landing.md',
      fileName: 'Architecture-Site-Ecommerce.md',
      fileSizeLabel: 'Documentation & plan · MD',
      minSubscriptionTier: 'BUSINESS',
      isFeatured: false,
    },
    {
      categorySlug: 'logiciels',
      slug: 'outil-gestion-clients-et-marges',
      title: 'Kit logiciel de suivi commercial & marges',
      shortDescription: 'Structure de pilotage des revenus bruts, commissions MTN/Orange et remboursements.',
      description: 'Un modèle rigoureux pour suivre vos transactions confirmées, identifier vos produits les plus rentables et préparer vos rapprochements comptables.',
      productType: 'digital',
      priceXaf: 10800,
      compareAtPriceXaf: 18000,
      priceEurCents: 1680,
      imageUrl: '/src/assets/images/cat_ai_software_1798557990397.jpg',
      fileKey: 'pack-entrepreneur-starter-checklist.md',
      fileName: 'Kit-Suivi-Commercial.md',
      fileSizeLabel: 'Modèle opérationnel · MD',
      minSubscriptionTier: 'BUSINESS',
      isFeatured: false,
    },
    {
      categorySlug: 'services-graphiques',
      slug: 'service-identite-visuelle-logo-pro',
      title: 'Service de création d\'identité visuelle & logo',
      shortDescription: 'Conception sur mesure de votre logo vectoriel, palette chromatique et déclinaisons réseaux.',
      description: 'Accompagnement personnalisé incluant 2 pistes créatives, déclinaisons claires/sombres, fiche typographique et fichiers prêts pour le web et l\'impression.',
      productType: 'service',
      priceXaf: 33000,
      compareAtPriceXaf: 55000,
      priceEurCents: 5100,
      imageUrl: '/src/assets/images/cat_design_dev_services_1798557991049.jpg',
      fileKey: 'fiche-lancement-projet-web.md',
      fileName: 'Brief-Identite-Visuelle.md',
      fileSizeLabel: 'Brief de démarrage · MD',
      minSubscriptionTier: 'none',
      isFeatured: false,
    },
    {
      categorySlug: 'services-web',
      slug: 'service-developpement-plateforme-sur-mesure',
      title: 'Service de développement web & paiement',
      shortDescription: 'Réalisation complète de site vitrine, boutique digitale ou outil métier connecté.',
      description: 'De l\'architecture PostgreSQL à l\'intégration Flutterwave/CinetPay sécurisée par webhook, nous concevons votre plateforme responsive prête pour la production.',
      productType: 'service',
      priceXaf: 90000,
      compareAtPriceXaf: 150000,
      priceEurCents: 13740,
      imageUrl: '/src/assets/images/cat_design_dev_services_1798557991049.jpg',
      fileKey: 'fiche-lancement-projet-web.md',
      fileName: 'Cahier-Des-Charges-Web.md',
      fileSizeLabel: 'Dossier projet · MD',
      minSubscriptionTier: 'none',
      isFeatured: false,
    },
  ];

  for (const prod of productData) {
    const categoryId = catMap.get(prod.categorySlug);
    if (!categoryId) continue;
    await db
      .insert(products)
      .values({
        categoryId,
        slug: prod.slug,
        title: prod.title,
        shortDescription: prod.shortDescription,
        description: prod.description,
        productType: prod.productType,
        priceXaf: prod.priceXaf,
        compareAtPriceXaf: prod.compareAtPriceXaf,
        priceEurCents: prod.priceEurCents,
        imageUrl: prod.imageUrl,
        fileKey: prod.fileKey,
        fileName: prod.fileName,
        fileSizeLabel: prod.fileSizeLabel,
        minSubscriptionTier: prod.minSubscriptionTier,
        isFeatured: prod.isFeatured,
        isActive: true,
      })
      .onConflictDoNothing({ target: products.slug });
  }

  // 3. Seed subscription plans (admin-editable)
  const plans = [
    {
      code: 'BASIC',
      name: 'BASIC',
      tagline: 'Accès aux ressources gratuites et espace client sécurisé',
      monthlyPriceXaf: 0,
      annualPriceXaf: 0,
      monthlyPriceEurCents: 0,
      annualPriceEurCents: 0,
      featuresJson: JSON.stringify([
        'Accès aux ebooks et guides gratuits',
        'Historique des commandes et factures',
        'Lien de parrainage personnel',
        'Support client par email',
      ]),
    },
    {
      code: 'PREMIUM',
      name: 'PREMIUM',
      tagline: 'Idéal pour les créateurs, freelances et professionnels actifs',
      monthlyPriceXaf: 4500,
      annualPriceXaf: 45000,
      monthlyPriceEurCents: 720,
      annualPriceEurCents: 6900,
      featuresJson: JSON.stringify([
        'Toutes les ressources du plan BASIC',
        'Accès illimité aux formations, CV et templates Premium',
        'Téléchargements sécurisés illimités sur vos appareils',
        'Mises à jour incluses pendant la durée de l\'abonnement',
      ]),
    },
    {
      code: 'BUSINESS',
      name: 'BUSINESS',
      tagline: 'Pour les entrepreneurs, agences et équipes en croissance',
      monthlyPriceXaf: 10800,
      annualPriceXaf: 108000,
      monthlyPriceEurCents: 1680,
      annualPriceEurCents: 16500,
      featuresJson: JSON.stringify([
        'Tout le contenu Premium inclus',
        'Accès complet aux outils IA, sites prêts et packs entrepreneurs',
        'Priorité sur les demandes de services graphiques et web',
        'Accompagnement dédié au lancement digital',
      ]),
    },
  ];

  for (const plan of plans) {
    await db
      .insert(subscriptionPlans)
      .values(plan)
      .onConflictDoNothing({ target: subscriptionPlans.code });
  }

  // 4. Seed initial promo code
  await db
    .insert(promoCodes)
    .values({
      code: 'BIENVENUE10',
      discountType: 'percent',
      discountValue: 10,
      minOrderXaf: 5000,
      maxUses: 500,
      usedCount: 0,
      isActive: true,
    })
    .onConflictDoNothing({ target: promoCodes.code });

  // 5. Seed default site settings
  const defaultSettings = [
    {
      key: 'referral_rules',
      valueJson: JSON.stringify({
        commissionPercent: 10,
        minOrderXaf: 5000,
        description: 'Récompense versée uniquement après confirmation d\'un achat réel éligible par un filleul.',
      }),
    },
    {
      key: 'merchant_config',
      valueJson: JSON.stringify({
        businessName: 'DIGITAL MARKET PRO',
        payoutChannel: 'mtn_momo',
        payoutNote: 'Configurez votre compte marchand vérifié auprès de Flutterwave ou CinetPay pour activer les règlements automatiques.',
        supportEmail: 'fredo237237@gmail.com',
        supportWhatsapp: '+237600000000',
      }),
    },
    {
      key: 'site_banner',
      valueJson: JSON.stringify({
        enabled: true,
        text: 'Offre de lancement : -10% sur votre première commande dès 5 000 FCFA avec le code BIENVENUE10.',
      }),
    },
  ];

  for (const setting of defaultSettings) {
    const existing = await db
      .select()
      .from(siteSettings)
      .where(eq(siteSettings.key, setting.key))
      .limit(1);
    if (existing.length === 0) {
      await db.insert(siteSettings).values(setting);
    }
  }
}
