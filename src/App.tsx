import { useEffect, useState, type FormEvent } from 'react';
import { onAuthStateChanged } from 'firebase/auth';
import {
  ShoppingBag,
  Search,
  Check,
  Menu,
  X,
  Home,
  LayoutGrid,
  CreditCard,
  Share2,
  User,
  ShieldCheck,
} from 'lucide-react';
import { auth, authFetch } from './lib/firebase.ts';
import { formatPrice, formatXaf, getShareUrls } from './lib/format.ts';
import type {
  AppView,
  CartItem,
  Category,
  CurrencyCode,
  PaymentGatewayConfig,
  Product,
  SubscriptionPlan,
  UserProfile,
} from './types.ts';
import { BrandLogo } from './components/BrandLogo.tsx';
import { HomeSections } from './components/HomeSections.tsx';
import { ProductCard } from './components/ProductCard.tsx';
import { ProductModal } from './components/ProductModal.tsx';
import { CartDrawer } from './components/CartDrawer.tsx';
import { AuthModal } from './components/AuthModal.tsx';
import { AccountView } from './components/AccountView.tsx';
import { AdminDashboard } from './components/AdminDashboard.tsx';

export default function App() {
  const [view, setView] = useState<AppView>('home');
  const [categories, setCategories] = useState<Category[]>([]);
  const [products, setProducts] = useState<Product[]>([]);
  const [allProductsSnapshot, setAllProductsSnapshot] = useState<Product[]>([]);
  const [plans, setPlans] = useState<SubscriptionPlan[]>([]);
  const [banner, setBanner] = useState<{ enabled: boolean; text: string }>({
    enabled: false,
    text: '',
  });
  const [bannerDismissed, setBannerDismissed] = useState(false);
  const [referralRules, setReferralRules] = useState<{
    commissionPercent: number;
    minOrderXaf: number;
  }>({ commissionPercent: 10, minOrderXaf: 5000 });
  const [gatewayConfig, setGatewayConfig] = useState<PaymentGatewayConfig | null>(null);

  const [selectedCategory, setSelectedCategory] = useState('all');
  const [searchQuery, setSearchQuery] = useState('');
  const [currency, setCurrency] = useState<CurrencyCode>('XAF');
  const [billingCycle, setBillingCycle] = useState<'monthly' | 'annual'>('monthly');
  const [loadingCatalog, setLoadingCatalog] = useState(true);
  const [catalogError, setCatalogError] = useState('');

  const [cart, setCart] = useState<CartItem[]>([]);
  const [cartOpen, setCartOpen] = useState(false);
  const [selectedProduct, setSelectedProduct] = useState<Product | null>(null);
  const [authModalOpen, setAuthModalOpen] = useState(false);
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);

  const [userProfile, setUserProfile] = useState<UserProfile | null>(null);
  const [toast, setToast] = useState<string | null>(null);

  const [subNotice, setSubNotice] = useState<{ type: 'ok' | 'err'; text: string } | null>(null);
  const [pendingSubOrder, setPendingSubOrder] = useState<{
    orderNumber: string;
    planCode: string;
    totalXaf: number;
    checkoutUrl?: string;
    message: string;
  } | null>(null);

  const [newsEmail, setNewsEmail] = useState('');
  const [newsConsent, setNewsConsent] = useState(false);
  const [newsStatus, setNewsStatus] = useState<{ type: 'ok' | 'err'; text: string } | null>(null);
  const [newsLoading, setNewsLoading] = useState(false);

  function showToast(text: string) {
    setToast(text);
    setTimeout(() => setToast(null), 3500);
  }

  function navigateTo(target: AppView, categorySlug?: string) {
    setMobileMenuOpen(false);
    if (categorySlug) {
      setSelectedCategory(categorySlug);
    }
    setView(target);
    window.scrollTo({ top: 0, behavior: 'smooth' });
  }

  async function loadCatalog(cat = selectedCategory, q = searchQuery) {
    setLoadingCatalog(true);
    setCatalogError('');
    try {
      const params = new URLSearchParams();
      if (cat && cat !== 'all') params.set('category', cat);
      if (q.trim()) params.set('q', q.trim());
      const res = await fetch(`/api/catalog?${params.toString()}`);
      if (!res.ok) throw new Error('Erreur réseau');
      const data = await res.json();
      setCategories(Array.isArray(data.categories) ? data.categories : []);
      const fetchedProducts: Product[] = Array.isArray(data.products) ? data.products : [];
      setProducts(fetchedProducts);
      if (cat === 'all' && !q.trim()) {
        setAllProductsSnapshot(fetchedProducts);
      }
      setPlans(Array.isArray(data.plans) ? data.plans : []);
      if (data.banner) setBanner(data.banner);
      if (data.referralRules) setReferralRules(data.referralRules);
    } catch {
      setCatalogError('Impossible de charger le catalogue. Veuillez réessayer.');
    } finally {
      setLoadingCatalog(false);
    }
  }

  async function syncProfile() {
    if (!auth.currentUser) {
      setUserProfile(null);
      return;
    }
    try {
      const res = await authFetch('/api/me');
      if (res.ok) {
        const data = await res.json();
        setUserProfile(data.user);
        const pendingRef = localStorage.getItem('dmp_pending_ref');
        if (pendingRef && !data.user.referredByUserId && pendingRef !== data.user.referralCode) {
          await authFetch('/api/referrals/apply', {
            method: 'POST',
            body: JSON.stringify({ code: pendingRef }),
          });
          localStorage.removeItem('dmp_pending_ref');
        }
      }
    } catch {
      // silent background sync
    }
  }

  useEffect(() => {
    const params = new URLSearchParams(window.location.search);
    const refParam = params.get('ref');
    if (refParam) {
      localStorage.setItem('dmp_pending_ref', refParam.toUpperCase());
    }

    fetch('/api/config/payments')
      .then((r) => r.json())
      .then((cfg) => setGatewayConfig(cfg))
      .catch(() => {});

    fetch('/api/visits', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ path: window.location.pathname }),
    }).catch(() => {});

    loadCatalog('all', '');

    const unsubscribe = onAuthStateChanged(auth, (fbUser) => {
      if (fbUser) {
        syncProfile();
      } else {
        setUserProfile(null);
      }
    });

    return () => unsubscribe();
  }, []);

  useEffect(() => {
    const timer = setTimeout(() => {
      loadCatalog(selectedCategory, searchQuery);
    }, 200);
    return () => clearTimeout(timer);
  }, [selectedCategory, searchQuery]);

  useEffect(() => {
    const slug = new URLSearchParams(window.location.search).get('product');
    if (!slug || allProductsSnapshot.length === 0) return;
    const match = allProductsSnapshot.find((p) => p.slug === slug);
    if (match) setSelectedProduct(match);
  }, [allProductsSnapshot]);

  function handleAddToCart(product: Product) {
    setCart((prev) => {
      const existing = prev.find((i) => i.product.id === product.id);
      if (existing) {
        return prev.map((i) =>
          i.product.id === product.id ? { ...i, quantity: i.quantity + 1 } : i,
        );
      }
      return [...prev, { product, quantity: 1 }];
    });
    showToast(`${product.title} ajouté au panier.`);
  }

  function handleRemoveFromCart(productId: number) {
    setCart((prev) => prev.filter((i) => i.product.id !== productId));
  }

  function handleUpdateQty(productId: number, qty: number) {
    setCart((prev) =>
      prev.map((i) => (i.product.id === productId ? { ...i, quantity: qty } : i)),
    );
  }

  async function handleSubscribePlan(plan: SubscriptionPlan) {
    setSubNotice(null);
    if (!userProfile) {
      setAuthModalOpen(true);
      return;
    }
    try {
      const res = await authFetch('/api/subscriptions/checkout', {
        method: 'POST',
        body: JSON.stringify({
          planCode: plan.code,
          billingCycle,
          paymentMethod: 'mtn_momo',
          customerPhone: userProfile.phone || '',
        }),
      });
      const data = await res.json();
      if (!res.ok) {
        setSubNotice({ type: 'err', text: data.error || 'Impossible de souscrire à cette formule.' });
        return;
      }
      if (data.activated) {
        setSubNotice({ type: 'ok', text: data.message });
        showToast(data.message);
        return;
      }
      setPendingSubOrder({
        orderNumber: data.order.orderNumber,
        planCode: plan.code,
        totalXaf: data.order.totalXaf,
        checkoutUrl: data.payment?.checkoutUrl,
        message: data.payment?.message || '',
      });
      navigateTo('subscriptions');
    } catch {
      setSubNotice({ type: 'err', text: 'Erreur lors de la souscription.' });
    }
  }

  async function handleSandboxConfirmSub() {
    if (!pendingSubOrder) return;
    const res = await authFetch(
      `/api/orders/${encodeURIComponent(pendingSubOrder.orderNumber)}/sandbox-confirm`,
      {
        method: 'POST',
        body: JSON.stringify({ outcome: 'paid' }),
      },
    );
    const data = await res.json();
    if (res.ok) {
      setSubNotice({ type: 'ok', text: data.message });
      setPendingSubOrder(null);
    } else {
      setSubNotice({ type: 'err', text: data.error });
    }
  }

  async function handleNewsletterSubmit(e: FormEvent) {
    e.preventDefault();
    setNewsStatus(null);
    if (!newsConsent) {
      setNewsStatus({ type: 'err', text: 'Veuillez cocher la case de consentement.' });
      return;
    }
    setNewsLoading(true);
    try {
      const res = await fetch('/api/newsletter', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ email: newsEmail.trim(), consentAccepted: true }),
      });
      const data = await res.json();
      if (!res.ok) {
        setNewsStatus({ type: 'err', text: data.error || 'Inscription impossible.' });
      } else {
        setNewsStatus({ type: 'ok', text: data.message });
        setNewsEmail('');
        setNewsConsent(false);
      }
    } catch {
      setNewsStatus({ type: 'err', text: 'Erreur réseau.' });
    } finally {
      setNewsLoading(false);
    }
  }

  const totalCartCount = cart.reduce((sum, i) => sum + i.quantity, 0);
  const featuredProducts = allProductsSnapshot.filter((p) => p.isFeatured);
  const displayFeatured = featuredProducts.length > 0 ? featuredProducts : allProductsSnapshot;
  const siteShare = getShareUrls('DIGITAL MARKET PRO — Marketplace Numérique', window.location.origin);

  const footerButtons: Array<{
    label: string;
    icon: typeof Home;
    active: boolean;
    onClick: () => void;
  }> = [
    { label: 'Accueil', icon: Home, active: view === 'home', onClick: () => navigateTo('home') },
    {
      label: 'Catalogue',
      icon: LayoutGrid,
      active: view === 'catalog',
      onClick: () => navigateTo('catalog', 'all'),
    },
    {
      label: 'Abonnements',
      icon: CreditCard,
      active: view === 'subscriptions',
      onClick: () => navigateTo('subscriptions'),
    },
    {
      label: 'Parrainage',
      icon: Share2,
      active: view === 'referral',
      onClick: () => navigateTo('referral'),
    },
    {
      label: userProfile ? 'Mon compte' : 'Connexion',
      icon: User,
      active: view === 'account',
      onClick: () => {
        if (userProfile) navigateTo('account');
        else setAuthModalOpen(true);
      },
    },
    {
      label: `Panier (${totalCartCount})`,
      icon: ShoppingBag,
      active: cartOpen,
      onClick: () => setCartOpen(true),
    },
    ...(userProfile?.role === 'admin'
      ? [
          {
            label: 'Administration',
            icon: ShieldCheck,
            active: view === 'admin',
            onClick: () => navigateTo('admin'),
          },
        ]
      : []),
  ];

  if (view === 'admin' && userProfile?.role === 'admin') {
    return (
      <AdminDashboard
        categories={categories}
        onBackToStore={() => navigateTo('home')}
        onCatalogChanged={() => loadCatalog(selectedCategory, searchQuery)}
      />
    );
  }

  return (
    <div className="min-h-screen flex flex-col bg-[#F8FAFC] text-[#0B1120]">
      {banner.enabled && banner.text && !bannerDismissed && view === 'home' && (
        <div className="bg-[#6D28D9] text-white px-4 py-2 text-xs font-medium flex items-center justify-center gap-4">
          <span className="truncate">{banner.text}</span>
          <button
            type="button"
            onClick={() => setBannerDismissed(true)}
            aria-label="Fermer la bannière"
            className="text-white/80 hover:text-white shrink-0 cursor-pointer"
          >
            <X className="h-3.5 w-3.5" />
          </button>
        </div>
      )}

      {/* Top Bar Contract: 3 clean zones separated by gap-8 */}
      <header className="sticky top-0 z-40 bg-white/95 backdrop-blur-sm border-b border-slate-200">
        <div className="mx-auto max-w-7xl px-4 sm:px-6 h-16 flex items-center justify-between gap-8">
          <button
            type="button"
            onClick={() => navigateTo('home')}
            className="cursor-pointer focus:outline-none whitespace-nowrap shrink-0"
          >
            <BrandLogo variant="light" />
          </button>

          <nav className="hidden md:flex items-center gap-6 text-sm font-medium text-slate-600">
            <button
              type="button"
              onClick={() => navigateTo('home')}
              className={`hover:text-[#0B1120] transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                view === 'home' ? 'text-[#0B1120] font-semibold' : ''
              }`}
            >
              Accueil
            </button>
            <button
              type="button"
              onClick={() => navigateTo('catalog', 'all')}
              className={`hover:text-[#0B1120] transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                view === 'catalog' ? 'text-[#0B1120] font-semibold' : ''
              }`}
            >
              Catalogue
            </button>
            <button
              type="button"
              onClick={() => navigateTo('subscriptions')}
              className={`hover:text-[#0B1120] transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                view === 'subscriptions' ? 'text-[#0B1120] font-semibold' : ''
              }`}
            >
              Abonnements
            </button>
            <button
              type="button"
              onClick={() => navigateTo('referral')}
              className={`hover:text-[#0B1120] transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                view === 'referral' ? 'text-[#0B1120] font-semibold' : ''
              }`}
            >
              Parrainage
            </button>
            <button
              type="button"
              onClick={() => (userProfile ? navigateTo('account') : setAuthModalOpen(true))}
              className={`hover:text-[#0B1120] transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                view === 'account' ? 'text-[#0B1120] font-semibold' : ''
              }`}
            >
              {userProfile ? 'Mon compte' : 'Connexion'}
            </button>
          </nav>

          <div className="flex items-center gap-3 shrink-0">
            <button
              type="button"
              onClick={() => setCartOpen(true)}
              className="inline-flex items-center gap-2 rounded-lg bg-[#0B1120] px-4 py-2 text-xs font-semibold text-white hover:bg-[#6D28D9] transition-colors whitespace-nowrap shrink-0 min-h-[40px] cursor-pointer"
            >
              <ShoppingBag className="h-3.5 w-3.5" />
              <span>Panier ({totalCartCount})</span>
            </button>
            <button
              type="button"
              onClick={() => setMobileMenuOpen((v) => !v)}
              aria-label="Menu"
              className="md:hidden inline-flex h-10 w-10 items-center justify-center rounded-lg border border-slate-200 text-[#0B1120] cursor-pointer"
            >
              {mobileMenuOpen ? <X className="h-5 w-5" /> : <Menu className="h-5 w-5" />}
            </button>
          </div>
        </div>

        {mobileMenuOpen && (
          <div className="md:hidden border-t border-slate-200 bg-white px-4 py-3 flex flex-col gap-1.5 text-sm font-medium">
            {footerButtons.map(({ label, onClick, active }) => (
              <button
                key={label}
                type="button"
                onClick={() => {
                  setMobileMenuOpen(false);
                  onClick();
                }}
                className={`py-2 px-2 rounded-lg text-left cursor-pointer ${
                  active ? 'bg-violet-50 text-[#6D28D9] font-semibold' : 'text-slate-700'
                }`}
              >
                {label}
              </button>
            ))}
          </div>
        )}
      </header>

      <main className="flex-1">
        {view === 'home' && (
          <>
            <HomeSections
              categories={categories}
              featuredProducts={displayFeatured}
              plans={plans}
              currency={currency}
              billingCycle={billingCycle}
              referralCommissionPercent={referralRules.commissionPercent}
              referralMinOrderXaf={referralRules.minOrderXaf}
              onNavigateCatalog={(slug) => navigateTo('catalog', slug)}
              onNavigateSubscriptions={() => navigateTo('subscriptions')}
              onNavigateReferral={() => navigateTo('referral')}
              onSelectProduct={setSelectedProduct}
              onAddToCart={handleAddToCart}
              onSubscribePlan={handleSubscribePlan}
              onSetBillingCycle={setBillingCycle}
            />

            {/* Newsletter block on homepage */}
            <section className="mx-auto max-w-7xl px-4 sm:px-6 pb-16 sm:pb-20">
              <div className="rounded-2xl bg-white border border-slate-200 p-8 sm:p-10 grid grid-cols-1 lg:grid-cols-2 gap-8 items-center">
                <div>
                  <p className="text-xs font-medium text-[#6D28D9] mb-2">Newsletter</p>
                  <h2 className="font-display text-2xl sm:text-3xl font-bold text-[#0B1120]">
                    Recevez nos nouvelles ressources et offres exclusives
                  </h2>
                  <p className="mt-2 text-sm text-slate-600 leading-relaxed">
                    Inscription soumise à votre consentement explicite. Désinscription possible à
                    tout moment.
                  </p>
                </div>

                <form onSubmit={handleNewsletterSubmit} className="space-y-3">
                  <div className="flex flex-col sm:flex-row gap-2.5">
                    <input
                      type="email"
                      required
                      value={newsEmail}
                      onChange={(e) => setNewsEmail(e.target.value)}
                      placeholder="votre.email@exemple.com"
                      aria-label="Adresse email newsletter"
                      className="flex-1 rounded-lg border border-slate-200 px-4 py-3 text-sm text-[#0B1120] focus:border-[#6D28D9] focus:outline-none min-h-[44px]"
                    />
                    <button
                      type="submit"
                      disabled={newsLoading}
                      className="rounded-lg bg-[#0B1120] px-6 py-3 text-sm font-semibold text-white hover:bg-[#6D28D9] transition-colors min-h-[44px] whitespace-nowrap cursor-pointer disabled:opacity-50"
                    >
                      {newsLoading ? 'Envoi...' : "S'inscrire"}
                    </button>
                  </div>
                  <label className="flex items-start gap-2 text-xs text-slate-600 cursor-pointer">
                    <input
                      type="checkbox"
                      checked={newsConsent}
                      onChange={(e) => setNewsConsent(e.target.checked)}
                      className="mt-0.5 accent-[#6D28D9]"
                    />
                    <span>
                      J'accepte de recevoir les nouveautés et offres de DIGITAL MARKET PRO.
                    </span>
                  </label>
                  {newsStatus && (
                    <p
                      className={`text-xs font-medium ${
                        newsStatus.type === 'ok' ? 'text-emerald-700' : 'text-rose-700'
                      }`}
                    >
                      {newsStatus.text}
                    </p>
                  )}
                </form>
              </div>
            </section>
          </>
        )}

        {view === 'catalog' && (
          <section className="mx-auto max-w-7xl px-4 sm:px-6 py-12 sm:py-16">
            <div className="flex flex-col md:flex-row md:items-end justify-between gap-6 mb-8">
              <div>
                <h1 className="font-display text-3xl sm:text-4xl font-bold text-[#0B1120] tracking-tight">
                  Catalogue complet
                </h1>
                <p className="mt-2 text-sm text-slate-600 max-w-xl">
                  Explorez nos {categories.length} catégories de produits numériques, formations et
                  services digitaux.
                </p>
              </div>

              <div className="flex flex-wrap items-center gap-3">
                <div className="relative flex-1 sm:flex-initial">
                  <Search className="h-4 w-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
                  <input
                    type="search"
                    value={searchQuery}
                    onChange={(e) => setSearchQuery(e.target.value)}
                    placeholder="Rechercher un produit..."
                    aria-label="Rechercher un produit"
                    className="w-full sm:w-64 rounded-lg border border-slate-200 bg-white pl-9 pr-3 py-2 text-sm text-[#0B1120] focus:border-[#6D28D9] focus:outline-none min-h-[40px]"
                  />
                </div>

                <div className="inline-flex rounded-lg bg-slate-200/70 p-1">
                  {(['XAF', 'EUR'] as const).map((code) => (
                    <button
                      key={code}
                      type="button"
                      onClick={() => setCurrency(code)}
                      className={`px-3 py-1.5 text-xs font-semibold rounded-md transition-colors cursor-pointer ${
                        currency === code
                          ? 'bg-white text-[#0B1120] shadow-xs'
                          : 'text-slate-600 hover:text-[#0B1120]'
                      }`}
                    >
                      {code === 'XAF' ? 'FCFA' : 'EUR'}
                    </button>
                  ))}
                </div>
              </div>
            </div>

            <div className="flex gap-2 overflow-x-auto pb-4 mb-8 border-b border-slate-200">
              <button
                type="button"
                onClick={() => setSelectedCategory('all')}
                className={`px-3.5 py-2 rounded-lg text-xs font-semibold whitespace-nowrap shrink-0 transition-colors cursor-pointer ${
                  selectedCategory === 'all'
                    ? 'bg-[#0B1120] text-white'
                    : 'text-slate-600 hover:bg-slate-100 hover:text-[#0B1120]'
                }`}
              >
                Tout voir
              </button>
              {categories.map((cat) => (
                <button
                  key={cat.id}
                  type="button"
                  onClick={() => setSelectedCategory(cat.slug)}
                  className={`px-3.5 py-2 rounded-lg text-xs font-semibold whitespace-nowrap shrink-0 transition-colors cursor-pointer ${
                    selectedCategory === cat.slug
                      ? 'bg-[#0B1120] text-white'
                      : 'text-slate-600 hover:bg-slate-100 hover:text-[#0B1120]'
                  }`}
                >
                  {cat.name}
                </button>
              ))}
            </div>

            {catalogError && (
              <div className="rounded-xl border border-rose-200 bg-rose-50 p-5 text-sm text-rose-900 mb-6">
                {catalogError}
              </div>
            )}

            {loadingCatalog ? (
              <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-6">
                {[1, 2, 3].map((k) => (
                  <div
                    key={k}
                    className="h-96 rounded-xl bg-slate-200/60 animate-pulse border border-slate-200"
                  />
                ))}
              </div>
            ) : products.length === 0 ? (
              <div className="rounded-xl border border-slate-200 bg-white p-12 text-center">
                <p className="font-medium text-[#0B1120]">Aucun produit ne correspond à votre recherche.</p>
                <button
                  type="button"
                  onClick={() => {
                    setSelectedCategory('all');
                    setSearchQuery('');
                  }}
                  className="mt-4 rounded-lg bg-[#6D28D9] px-4 py-2 text-xs font-semibold text-white hover:bg-[#5B21B6] cursor-pointer"
                >
                  Réinitialiser les filtres
                </button>
              </div>
            ) : (
              <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-6 sm:gap-8">
                {products.map((product) => (
                  <ProductCard
                    key={product.id}
                    product={product}
                    currency={currency}
                    onSelect={setSelectedProduct}
                    onAddToCart={handleAddToCart}
                  />
                ))}
              </div>
            )}
          </section>
        )}

        {view === 'subscriptions' && (
          <section className="mx-auto max-w-7xl px-4 sm:px-6 py-12 sm:py-16">
            <div className="flex flex-col md:flex-row md:items-end justify-between gap-6 mb-10">
              <div>
                <h1 className="font-display text-3xl sm:text-4xl font-bold text-[#0B1120] tracking-tight">
                  Formules d'abonnement
                </h1>
                <p className="mt-2 text-sm text-slate-600 max-w-xl">
                  Choisissez la formule adaptée à vos objectifs avec facturation mensuelle ou
                  annuelle, renouvellement et annulation depuis votre compte.
                </p>
              </div>

              <div className="inline-flex rounded-lg bg-slate-200/70 p-1 self-start">
                <button
                  type="button"
                  onClick={() => setBillingCycle('monthly')}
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
                  onClick={() => setBillingCycle('annual')}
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

            {subNotice && (
              <div
                className={`mb-6 rounded-xl border px-4 py-3 text-sm ${
                  subNotice.type === 'ok'
                    ? 'border-emerald-200 bg-emerald-50 text-emerald-900'
                    : 'border-rose-200 bg-rose-50 text-rose-900'
                }`}
              >
                {subNotice.text}
              </div>
            )}

            {pendingSubOrder && (
              <div className="mb-8 rounded-xl bg-[#0B1120] text-white p-6 flex flex-wrap items-center justify-between gap-4">
                <div>
                  <p className="text-xs text-violet-300 font-medium">
                    Commande abonnement {pendingSubOrder.planCode} · {pendingSubOrder.orderNumber}
                  </p>
                  <p className="text-sm mt-1">{pendingSubOrder.message}</p>
                </div>
                <div className="flex gap-3">
                  {pendingSubOrder.checkoutUrl ? (
                    <a
                      href={pendingSubOrder.checkoutUrl}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="rounded-lg bg-[#6D28D9] px-4 py-2.5 text-xs font-semibold text-white hover:bg-[#5B21B6]"
                    >
                      Payer {formatXaf(pendingSubOrder.totalXaf)}
                    </a>
                  ) : (
                    <button
                      type="button"
                      onClick={handleSandboxConfirmSub}
                      className="rounded-lg bg-[#6D28D9] px-4 py-2.5 text-xs font-semibold text-white hover:bg-[#5B21B6] cursor-pointer"
                    >
                      Valider en mode test
                    </button>
                  )}
                  <button
                    type="button"
                    onClick={() => setPendingSubOrder(null)}
                    className="rounded-lg border border-white/25 px-3 py-2.5 text-xs cursor-pointer"
                  >
                    Fermer
                  </button>
                </div>
              </div>
            )}

            <div className="grid grid-cols-1 md:grid-cols-3 gap-6 items-stretch">
              {plans.map((plan) => {
                const isHighlighted = plan.code === 'PREMIUM';
                const priceXaf =
                  billingCycle === 'annual' ? plan.annualPriceXaf : plan.monthlyPriceXaf;
                const priceEurCents =
                  billingCycle === 'annual' ? plan.annualPriceEurCents : plan.monthlyPriceEurCents;

                return (
                  <div
                    key={plan.id}
                    className={`flex flex-col rounded-2xl p-7 border ${
                      isHighlighted
                        ? 'bg-[#0B1120] text-white border-[#0B1120]'
                        : 'bg-white text-[#0B1120] border-slate-200'
                    }`}
                  >
                    <h2 className="font-display text-xl font-bold tracking-wide">{plan.name}</h2>
                    <p
                      className={`mt-2 text-sm leading-relaxed ${
                        isHighlighted ? 'text-slate-300' : 'text-slate-600'
                      }`}
                    >
                      {plan.tagline}
                    </p>

                    <div className="mt-6 flex items-baseline gap-1.5">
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

                    <ul className="mt-6 space-y-3 text-sm flex-1">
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
                      onClick={() => handleSubscribePlan(plan)}
                      className={`mt-8 w-full rounded-lg px-4 py-3 text-sm font-semibold transition-colors min-h-[44px] cursor-pointer ${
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
          </section>
        )}

        {view === 'referral' && (
          <section className="mx-auto max-w-5xl px-4 sm:px-6 py-12 sm:py-16 space-y-8">
            <div className="rounded-2xl bg-[#0B1120] text-white p-8 sm:p-12">
              <p className="text-xs font-medium text-violet-300 mb-3">Programme de parrainage</p>
              <h1 className="font-display text-3xl sm:text-4xl font-bold leading-tight max-w-2xl">
                Recommandez DIGITAL MARKET PRO et gagnez {referralRules.commissionPercent}% sur les
                achats réels
              </h1>
              <p className="mt-4 text-sm text-slate-300 leading-relaxed max-w-2xl">
                Partagez votre lien personnel sur WhatsApp, Facebook ou TikTok. Les récompenses sont
                exclusivement liées aux ventes réelles confirmées (minimum{' '}
                {formatXaf(referralRules.minOrderXaf)}), sans aucun mécanisme pyramidal.
              </p>
              <div className="mt-8 flex flex-wrap gap-3">
                <button
                  type="button"
                  onClick={() => (userProfile ? navigateTo('account') : setAuthModalOpen(true))}
                  className="rounded-lg bg-[#6D28D9] px-6 py-3 text-sm font-semibold text-white hover:bg-[#5B21B6] cursor-pointer"
                >
                  {userProfile ? 'Ouvrir mon lien de parrainage' : 'Créer un compte pour parrainer'}
                </button>
                <button
                  type="button"
                  onClick={() => navigateTo('catalog', 'all')}
                  className="rounded-lg border border-white/25 px-6 py-3 text-sm font-semibold text-white hover:bg-white/10 cursor-pointer"
                >
                  Voir le catalogue
                </button>
              </div>
            </div>

            <div className="grid grid-cols-1 md:grid-cols-3 gap-6">
              {[
                {
                  step: '01.',
                  title: 'Partagez votre code',
                  text: 'Récupérez votre code unique et partagez-le facilement avec votre réseau.',
                },
                {
                  step: '02.',
                  title: 'Votre filleul commande',
                  text: 'Lorsqu\'il s\'inscrit et valide une commande éligible confirmée par le serveur.',
                },
                {
                  step: '03.',
                  title: 'Suivez vos gains',
                  text: `Votre commission de ${referralRules.commissionPercent}% s'affiche dans votre tableau de parrainage.`,
                },
              ].map((s) => (
                <div key={s.step} className="rounded-xl bg-white border border-slate-200 p-6">
                  <span className="font-mono text-sm font-semibold text-[#6D28D9]">{s.step}</span>
                  <h2 className="font-display text-lg font-semibold text-[#0B1120] mt-2">
                    {s.title}
                  </h2>
                  <p className="text-sm text-slate-600 mt-2 leading-relaxed">{s.text}</p>
                </div>
              ))}
            </div>
          </section>
        )}

        {view === 'account' && userProfile && (
          <AccountView
            userProfile={userProfile}
            plans={plans}
            gatewayConfig={gatewayConfig}
            onRefreshUser={syncProfile}
            onBackToStore={() => navigateTo('home')}
          />
        )}
      </main>

      {/* FOOTER WITH ORGANIZED NAVIGATION BUTTONS FOR EVERY MAJOR SECTION */}
      <footer className="bg-[#0B1120] text-slate-300 border-t border-white/10">
        <div className="mx-auto max-w-7xl px-4 sm:px-6 py-12 space-y-10">
          {/* Grouped site navigation buttons */}
          <div className="pb-8 border-b border-white/10">
            <p className="text-xs font-semibold text-white uppercase tracking-wider mb-4">
              Accès rapide aux sections du site
            </p>
            <div className="flex flex-wrap gap-2.5">
              {footerButtons.map(({ label, icon: Icon, active, onClick }) => (
                <button
                  key={label}
                  type="button"
                  onClick={onClick}
                  className={`inline-flex items-center gap-2 rounded-lg px-4 py-2.5 text-xs font-semibold transition-colors whitespace-nowrap min-h-[40px] cursor-pointer ${
                    active
                      ? 'bg-[#6D28D9] text-white'
                      : 'bg-white/10 text-slate-200 hover:bg-white/20 hover:text-white'
                  }`}
                >
                  <Icon className="h-3.5 w-3.5 shrink-0" />
                  <span>{label}</span>
                </button>
              ))}
            </div>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-4 gap-8 text-sm">
            <div className="space-y-3">
              <BrandLogo variant="dark" />
              <p className="text-xs text-slate-400 leading-relaxed max-w-xs">
                Plateforme e-commerce numérique accessible au Cameroun et à l'international.
              </p>
            </div>

            <div>
              <h4 className="font-semibold text-white text-xs uppercase tracking-wider mb-3">
                Catégories populaires
              </h4>
              <ul className="space-y-2 text-xs">
                {categories.slice(0, 4).map((cat) => (
                  <li key={cat.id}>
                    <button
                      type="button"
                      onClick={() => navigateTo('catalog', cat.slug)}
                      className="text-slate-400 hover:text-white cursor-pointer"
                    >
                      {cat.name}
                    </button>
                  </li>
                ))}
              </ul>
            </div>

            <div>
              <h4 className="font-semibold text-white text-xs uppercase tracking-wider mb-3">
                Paiements pris en charge
              </h4>
              <ul className="space-y-2 text-xs text-slate-400">
                <li>MTN Mobile Money (Cameroun)</li>
                <li>Orange Money (Cameroun)</li>
                <li>Visa &amp; Mastercard (International)</li>
              </ul>
            </div>

            <div>
              <h4 className="font-semibold text-white text-xs uppercase tracking-wider mb-3">
                Partager
              </h4>
              <div className="flex flex-wrap gap-4 text-xs">
                <a
                  href={siteShare.whatsapp}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="hover:text-white underline underline-offset-4"
                >
                  WhatsApp
                </a>
                <a
                  href={siteShare.facebook}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="hover:text-white underline underline-offset-4"
                >
                  Facebook
                </a>
                <a
                  href={siteShare.tiktok}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="hover:text-white underline underline-offset-4"
                >
                  TikTok
                </a>
              </div>
            </div>
          </div>
        </div>
        <div className="border-t border-white/10 px-4 py-5 text-center text-xs text-slate-500">
          © {new Date().getFullYear()} DIGITAL MARKET PRO. Tous droits réservés.
        </div>
      </footer>

      {toast && (
        <div className="fixed bottom-5 right-5 z-50 rounded-lg bg-[#0B1120] text-white px-4 py-3 text-xs font-medium shadow-lg border border-white/10">
          {toast}
        </div>
      )}

      <ProductModal
        product={selectedProduct}
        currency={currency}
        isSignedIn={Boolean(userProfile)}
        onClose={() => setSelectedProduct(null)}
        onAddToCart={handleAddToCart}
        onRequestAuth={() => setAuthModalOpen(true)}
      />

      <CartDrawer
        open={cartOpen}
        items={cart}
        currency={currency}
        isSignedIn={Boolean(userProfile)}
        gatewayConfig={gatewayConfig}
        onClose={() => setCartOpen(false)}
        onRemoveItem={handleRemoveFromCart}
        onUpdateQty={handleUpdateQty}
        onClearCart={() => setCart([])}
        onRequestAuth={() => {
          setCartOpen(false);
          setAuthModalOpen(true);
        }}
        onOrderConfirmed={() => {
          showToast('Commande confirmée ! Retrouvez vos fichiers dans Mon compte.');
          syncProfile();
        }}
      />

      <AuthModal
        open={authModalOpen}
        onClose={() => setAuthModalOpen(false)}
        onSuccess={async (isNewAccount) => {
          await syncProfile();
          navigateTo('home');
          showToast(
            isNewAccount
              ? 'Bienvenue sur DIGITAL MARKET PRO ! Votre compte est prêt.'
              : 'Connexion réussie.',
          );
        }}
      />
    </div>
  );
}
