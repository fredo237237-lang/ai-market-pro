import { ArrowRight, Check, ShieldCheck, Download, CreditCard, Layers } from 'lucide-react';
import type { Category, CurrencyCode, Product, SubscriptionPlan } from '../types.ts';
import { formatPrice, formatXaf } from '../lib/format.ts';
import { ProductCard } from './ProductCard.tsx';

const HERO_IMAGE = '/src/assets/images/hero_digital_marketplace_1798557988687.jpg';

const CATEGORY_SHOWCASE = [
  {
    slug: 'formations',
    title: 'Formations & Ebooks',
    subtitle: 'Parcours pratiques et manuels stratégiques',
    image: '/src/assets/images/cat_formations_ebook_1798557990280.jpg',
  },
  {
    slug: 'templates',
    title: 'Templates & Sites web',
    subtitle: 'Architectures prêtes à personnaliser',
    image: '/src/assets/images/cat_templates_web_1798557989074.jpg',
  },
  {
    slug: 'outils-ia',
    title: 'Outils IA & Logiciels',
    subtitle: 'Prompts professionnels et automatisations',
    image: '/src/assets/images/cat_ai_software_1798557990397.jpg',
  },
  {
    slug: 'services-web',
    title: 'Services graphiques & Web',
    subtitle: 'Accompagnement sur mesure par des experts',
    image: '/src/assets/images/cat_design_dev_services_1798557991049.jpg',
  },
];

interface HomeSectionsProps {
  categories: Category[];
  featuredProducts: Product[];
  plans: SubscriptionPlan[];
  currency: CurrencyCode;
  billingCycle: 'monthly' | 'annual';
  referralCommissionPercent: number;
  referralMinOrderXaf: number;
  onNavigateCatalog: (categorySlug?: string) => void;
  onNavigateSubscriptions: () => void;
  onNavigateReferral: () => void;
  onSelectProduct: (product: Product) => void;
  onAddToCart: (product: Product) => void;
  onSubscribePlan: (plan: SubscriptionPlan) => void;
  onSetBillingCycle: (cycle: 'monthly' | 'annual') => void;
}

export function HomeSections({
  categories,
  featuredProducts,
  plans,
  currency,
  billingCycle,
  referralCommissionPercent,
  referralMinOrderXaf,
  onNavigateCatalog,
  onNavigateSubscriptions,
  onNavigateReferral,
  onSelectProduct,
  onAddToCart,
  onSubscribePlan,
  onSetBillingCycle,
}: HomeSectionsProps) {
  return (
    <>
      {/* 1. HERO SECTION */}
      <section className="bg-[#0B1120] text-white">
        <div className="mx-auto max-w-7xl px-4 sm:px-6 py-16 lg:py-24 grid grid-cols-1 lg:grid-cols-12 gap-10 items-stretch">
          <div className="lg:col-span-6 flex flex-col justify-center">
            <p className="text-xs font-medium text-violet-300 tracking-wide mb-4">
              Cameroun &amp; International · Plateforme numérique sécurisée
            </p>
            <h1 className="font-display text-[clamp(2.2rem,4vw,3.5rem)] font-bold leading-[1.08] tracking-tight max-w-xl">
              L'excellence numérique pour lancer et accélérer vos projets
            </h1>
            <p className="mt-5 text-base text-slate-300 leading-relaxed max-w-lg">
              Achetez des formations, ebooks, templates, CV, logiciels, outils IA et services
              digitaux avec paiement vérifié côté serveur et téléchargement immédiat sécurisé.
            </p>

            <div className="mt-8 flex flex-wrap items-center gap-4">
              <button
                type="button"
                onClick={() => onNavigateCatalog('all')}
                className="inline-flex items-center gap-2 rounded-lg bg-[#6D28D9] px-6 py-3.5 text-sm font-semibold text-white hover:bg-[#5B21B6] transition-colors min-h-[44px] whitespace-nowrap cursor-pointer"
              >
                <span>Découvrir le catalogue</span>
                <ArrowRight className="h-4 w-4" />
              </button>
              <button
                type="button"
                onClick={onNavigateSubscriptions}
                className="inline-flex items-center justify-center rounded-lg border border-white/25 px-6 py-3.5 text-sm font-semibold text-white hover:bg-white/10 transition-colors min-h-[44px] whitespace-nowrap cursor-pointer"
              >
                Voir les abonnements
              </button>
            </div>
          </div>

          <div className="lg:col-span-6 flex">
            <div className="relative w-full overflow-hidden rounded-2xl bg-[#131B31] border border-white/10 min-h-[260px] lg:min-h-full">
              <img
                src={HERO_IMAGE}
                alt="Espace de travail numérique DIGITAL MARKET PRO"
                referrerPolicy="no-referrer"
                className="h-full w-full object-cover"
              />
              <div className="absolute inset-0 bg-gradient-to-t from-[#0B1120]/60 via-transparent to-transparent" />
            </div>
          </div>
        </div>

        {/* Full-width factual platform overview strip */}
        <div className="border-t border-white/10 bg-[#0F172A]">
          <div className="mx-auto max-w-7xl px-4 sm:px-6 py-5 grid grid-cols-2 md:grid-cols-4 gap-6 text-left">
            <div>
              <p className="font-mono text-xl font-semibold text-white tabular-nums">
                {categories.length || 10}
              </p>
              <p className="text-xs text-slate-400 mt-0.5">Catégories spécialisées</p>
            </div>
            <div>
              <p className="font-mono text-xl font-semibold text-white tabular-nums">4</p>
              <p className="text-xs text-slate-400 mt-0.5">Moyens de paiement (MoMo, OM, Visa, MC)</p>
            </div>
            <div>
              <p className="font-mono text-xl font-semibold text-white tabular-nums">
                {plans.length || 3}
              </p>
              <p className="text-xs text-slate-400 mt-0.5">Formules mensuelles &amp; annuelles</p>
            </div>
            <div>
              <p className="font-mono text-xl font-semibold text-white tabular-nums">
                {referralCommissionPercent}%
              </p>
              <p className="text-xs text-slate-400 mt-0.5">Commission parrainage sur ventes réelles</p>
            </div>
          </div>
        </div>
      </section>

      {/* 2. DOMAINES PHARES (4 editorial visual category tiles) */}
      <section className="mx-auto max-w-7xl px-4 sm:px-6 py-16 sm:py-20">
        <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4 mb-10">
          <div>
            <h2 className="font-display text-3xl font-bold text-[#0B1120] tracking-tight">
              Explorez nos univers numériques
            </h2>
            <p className="mt-2 text-sm text-slate-600 max-w-xl">
              Des ressources conçues pour répondre aux besoins des étudiants, créateurs, freelances
              et entreprises au Cameroun et à l'international.
            </p>
          </div>
          <button
            type="button"
            onClick={() => onNavigateCatalog('all')}
            className="inline-flex items-center gap-1.5 text-sm font-semibold text-[#6D28D9] hover:text-[#5B21B6] whitespace-nowrap cursor-pointer"
          >
            <span>Voir les {categories.length || 10} catégories</span>
            <ArrowRight className="h-4 w-4" />
          </button>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-6">
          {CATEGORY_SHOWCASE.map((item) => (
            <button
              key={item.slug}
              type="button"
              onClick={() => onNavigateCatalog(item.slug)}
              className="group flex flex-col text-left rounded-xl overflow-hidden bg-white border border-slate-200 hover:border-slate-300 transition-all hover:-translate-y-0.5 cursor-pointer"
            >
              <div className="aspect-[4/3] w-full bg-[#131B31] overflow-hidden">
                <img
                  src={item.image}
                  alt={item.title}
                  referrerPolicy="no-referrer"
                  className="h-full w-full object-cover transition-transform duration-300 group-hover:scale-[1.04]"
                />
              </div>
              <div className="p-4">
                <h3 className="font-display text-base font-semibold text-[#0B1120] group-hover:text-[#6D28D9] transition-colors">
                  {item.title}
                </h3>
                <p className="text-xs text-slate-500 mt-1">{item.subtitle}</p>
              </div>
            </button>
          ))}
        </div>
      </section>

      {/* 3. SÉLECTION À LA UNE */}
      <section className="bg-white border-y border-slate-200 py-16 sm:py-20">
        <div className="mx-auto max-w-7xl px-4 sm:px-6">
          <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4 mb-10">
            <div>
              <h2 className="font-display text-3xl font-bold text-[#0B1120] tracking-tight">
                Sélection à la une
              </h2>
              <p className="mt-2 text-sm text-slate-600">
                Nos produits et ressources numériques prêts à être téléchargés dès confirmation.
              </p>
            </div>
            <button
              type="button"
              onClick={() => onNavigateCatalog('all')}
              className="inline-flex items-center gap-1.5 rounded-lg bg-[#0B1120] px-4 py-2.5 text-xs font-semibold text-white hover:bg-[#6D28D9] transition-colors whitespace-nowrap cursor-pointer"
            >
              <span>Tout le catalogue</span>
              <ArrowRight className="h-3.5 w-3.5" />
            </button>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-6 sm:gap-8">
            {featuredProducts.slice(0, 6).map((product) => (
              <ProductCard
                key={product.id}
                product={product}
                currency={currency}
                onSelect={onSelectProduct}
                onAddToCart={onAddToCart}
              />
            ))}
          </div>
        </div>
      </section>

      {/* 4. COMMENT ÇA FONCTIONNE */}
      <section className="mx-auto max-w-7xl px-4 sm:px-6 py-16 sm:py-20">
        <div className="max-w-2xl mb-12">
          <h2 className="font-display text-3xl font-bold text-[#0B1120] tracking-tight">
            Un parcours simple et sécurisé en trois étapes
          </h2>
          <p className="mt-2 text-sm text-slate-600">
            Chaque transaction est vérifiée auprès de la passerelle de paiement avant l'ouverture du
            lien de téléchargement.
          </p>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-3 gap-8">
          {[
            {
              num: '01.',
              icon: Layers,
              title: 'Choisissez vos ressources',
              desc: 'Parcourez nos 10 catégories, consultez les détails et ajoutez vos produits ou abonnements au panier.',
            },
            {
              num: '02.',
              icon: CreditCard,
              title: 'Réglez en toute sécurité',
              desc: 'Payez par MTN Mobile Money, Orange Money, Visa ou Mastercard. Confirmation uniquement côté serveur.',
            },
            {
              num: '03.',
              icon: Download,
              title: 'Téléchargez immédiatement',
              desc: 'Retrouvez vos fichiers dans votre espace client via des liens privés signés temporaires.',
            },
          ].map(({ num, icon: Icon, title, desc }) => (
            <div key={num} className="bg-white border border-slate-200 rounded-xl p-7">
              <div className="flex items-center justify-between mb-5">
                <span className="font-mono text-sm font-semibold text-[#6D28D9]">{num}</span>
                <Icon className="h-5 w-5 text-[#0B1120]" />
              </div>
              <h3 className="font-display text-lg font-semibold text-[#0B1120]">{title}</h3>
              <p className="mt-2 text-sm text-slate-600 leading-relaxed">{desc}</p>
            </div>
          ))}
        </div>
      </section>

      {/* 5. FORMULES D'ABONNEMENT (APERÇU) */}
      <section className="bg-white border-y border-slate-200 py-16 sm:py-20">
        <div className="mx-auto max-w-7xl px-4 sm:px-6">
          <div className="flex flex-col md:flex-row md:items-end justify-between gap-6 mb-10">
            <div>
              <h2 className="font-display text-3xl font-bold text-[#0B1120] tracking-tight">
                Abonnements flexibles
              </h2>
              <p className="mt-2 text-sm text-slate-600 max-w-xl">
                Commencez gratuitement avec BASIC ou débloquez l'ensemble de nos ressources avec
                PREMIUM et BUSINESS.
              </p>
            </div>

            <div className="inline-flex rounded-lg bg-slate-100 p-1 self-start">
              <button
                type="button"
                onClick={() => onSetBillingCycle('monthly')}
                className={`px-4 py-2 text-xs font-semibold rounded-md transition-colors cursor-pointer ${
                  billingCycle === 'monthly'
                    ? 'bg-white text-[#0B1120] shadow-xs'
                    : 'text-slate-600 hover:text-[#0B1120]'
                }`}
              >
                Mensuel
              </button>
              <button
                type="button"
                onClick={() => onSetBillingCycle('annual')}
                className={`px-4 py-2 text-xs font-semibold rounded-md transition-colors cursor-pointer ${
                  billingCycle === 'annual'
                    ? 'bg-white text-[#0B1120] shadow-xs'
                    : 'text-slate-600 hover:text-[#0B1120]'
                }`}
              >
                Annuel
              </button>
            </div>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-3 gap-6 items-stretch">
            {plans.map((plan) => {
              const isHighlighted = plan.code === 'PREMIUM';
              const priceXaf = billingCycle === 'annual' ? plan.annualPriceXaf : plan.monthlyPriceXaf;
              const priceEurCents =
                billingCycle === 'annual' ? plan.annualPriceEurCents : plan.monthlyPriceEurCents;

              return (
                <div
                  key={plan.id}
                  className={`flex flex-col rounded-2xl p-7 border ${
                    isHighlighted
                      ? 'bg-[#0B1120] text-white border-[#0B1120]'
                      : 'bg-[#F8FAFC] text-[#0B1120] border-slate-200'
                  }`}
                >
                  <h3 className="font-display text-lg font-bold">{plan.name}</h3>
                  <p
                    className={`mt-2 text-sm leading-relaxed ${
                      isHighlighted ? 'text-slate-300' : 'text-slate-600'
                    }`}
                  >
                    {plan.tagline}
                  </p>
                  <div className="mt-5 flex items-baseline gap-1.5">
                    <span className="font-mono text-3xl font-semibold tabular-nums">
                      {formatPrice(priceXaf, priceEurCents, currency)}
                    </span>
                    {priceXaf > 0 && (
                      <span
                        className={`text-xs ${
                          isHighlighted ? 'text-slate-400' : 'text-slate-500'
                        }`}
                      >
                        / {billingCycle === 'annual' ? 'an' : 'mois'}
                      </span>
                    )}
                  </div>
                  <ul className="mt-5 space-y-2.5 text-sm flex-1">
                    {plan.features.map((feat, idx) => (
                      <li key={idx} className="flex items-start gap-2.5">
                        <Check
                          className={`h-4 w-4 shrink-0 mt-0.5 ${
                            isHighlighted ? 'text-violet-400' : 'text-[#6D28D9]'
                          }`}
                        />
                        <span className={isHighlighted ? 'text-slate-200' : 'text-slate-700'}>
                          {feat}
                        </span>
                      </li>
                    ))}
                  </ul>
                  <button
                    type="button"
                    onClick={() => onSubscribePlan(plan)}
                    className={`mt-7 w-full rounded-lg px-4 py-3 text-sm font-semibold transition-colors min-h-[44px] cursor-pointer ${
                      isHighlighted
                        ? 'bg-[#6D28D9] text-white hover:bg-[#5B21B6]'
                        : 'bg-[#0B1120] text-white hover:bg-[#6D28D9]'
                    }`}
                  >
                    {priceXaf === 0 ? 'Activer gratuitement' : `Choisir ${plan.name}`}
                  </button>
                </div>
              );
            })}
          </div>
        </div>
      </section>

      {/* 6. CONFIANCE & PARRAINAGE CTA */}
      <section className="mx-auto max-w-7xl px-4 sm:px-6 py-16">
        <div className="rounded-2xl bg-[#0B1120] text-white p-8 sm:p-12 flex flex-col lg:flex-row lg:items-center justify-between gap-8">
          <div className="max-w-xl">
            <div className="inline-flex items-center gap-2 text-xs text-violet-300 font-medium mb-3">
              <ShieldCheck className="h-4 w-4" />
              <span>Programme transparent basé sur les ventes réelles</span>
            </div>
            <h2 className="font-display text-2xl sm:text-3xl font-bold leading-tight">
              Invitez votre réseau et percevez {referralCommissionPercent}% sur chaque commande
              éligible
            </h2>
            <p className="mt-3 text-sm text-slate-300 leading-relaxed">
              Dès {formatXaf(referralMinOrderXaf)} d'achat confirmé par un filleul inscrit via votre
              lien personnel, la récompense est enregistrée dans votre espace client.
            </p>
          </div>
          <div className="flex flex-wrap gap-3 shrink-0">
            <button
              type="button"
              onClick={onNavigateReferral}
              className="rounded-lg bg-[#6D28D9] px-6 py-3.5 text-sm font-semibold text-white hover:bg-[#5B21B6] transition-colors cursor-pointer"
            >
              Découvrir le parrainage
            </button>
          </div>
        </div>
      </section>
    </>
  );
}
