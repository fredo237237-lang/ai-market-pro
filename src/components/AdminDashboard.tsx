import { useEffect, useState, type ChangeEvent, type FormEvent } from 'react';
import {
  BarChart3,
  Package,
  CreditCard,
  Users,
  Tag,
  Settings,
  ArrowLeft,
  Plus,
  Trash2,
  Download,
  Upload,
  RotateCcw,
} from 'lucide-react';
import {
  Bar,
  BarChart,
  CartesianGrid,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import { authFetch } from '../lib/firebase.ts';
import { formatDateFr, formatXaf, getPaymentMethodLabel, getStatusLabel } from '../lib/format.ts';
import type { Category, PaymentGatewayConfig, Product, SubscriptionPlan } from '../types.ts';

interface AdminDashboardProps {
  categories: Category[];
  onBackToStore: () => void;
  onCatalogChanged: () => void;
}

type AdminTab =
  | 'overview'
  | 'products'
  | 'orders'
  | 'plans'
  | 'promos'
  | 'users'
  | 'payouts'
  | 'settings';

interface AdminOverview {
  stats: {
    visitors: number;
    clients: number;
    orders: number;
    totalRevenueXaf: number;
    dayRevenueXaf: number;
    monthRevenueXaf: number;
    commissionsXaf: number;
    netRevenueXaf: number;
    failedPaymentsCount: number;
    refundedTotalXaf: number;
    transfersTotalXaf: number;
  };
  topProducts: Array<{ id: number; title: string; salesCount: number; priceXaf: number; categoryName: string }>;
  revenueSeries: Array<{ date: string; amountXaf: number }>;
  gateway: PaymentGatewayConfig;
}

const IMAGE_PRESETS = [
  { label: 'Formations & Ebooks', url: '/src/assets/images/cat_formations_ebook_1798557990280.jpg' },
  { label: 'Templates & Sites Web', url: '/src/assets/images/cat_templates_web_1798557989074.jpg' },
  { label: 'IA & Logiciels', url: '/src/assets/images/cat_ai_software_1798557990397.jpg' },
  { label: 'Packs Entrepreneurs & CV', url: '/src/assets/images/cat_entrepreneur_pack_1798557989977.jpg' },
  { label: 'Design & Dev Services', url: '/src/assets/images/cat_design_dev_services_1798557991049.jpg' },
];

export function AdminDashboard({
  categories,
  onBackToStore,
  onCatalogChanged,
}: AdminDashboardProps) {
  const [tab, setTab] = useState<AdminTab>('overview');
  const [overview, setOverview] = useState<AdminOverview | null>(null);
  const [products, setProducts] = useState<Product[]>([]);
  const [orders, setOrders] = useState<Array<{ id: number; orderNumber: string; customerEmail: string; totalXaf: number; paymentMethod: string; status: string; createdAt: string }>>([]);
  const [payments, setPayments] = useState<Array<{ id: number; transactionRef: string; provider: string; method: string; amountXaf: number; commissionXaf: number; netAmountXaf: number; status: string; createdAt: string }>>([]);
  const [webhooks, setWebhooks] = useState<Array<{ id: number; provider: string; eventType: string; transactionRef: string; signatureValid: boolean; processed: boolean; receivedAt: string }>>([]);
  const [plans, setPlans] = useState<SubscriptionPlan[]>([]);
  const [promos, setPromos] = useState<Array<{ id: number; code: string; discountType: string; discountValue: number; minOrderXaf: number; usedCount: number; maxUses: number; isActive: boolean }>>([]);
  const [usersList, setUsersList] = useState<Array<{ id: number; email: string; fullName: string; role: string; emailVerified: boolean; referralCode: string; createdAt: string }>>([]);
  const [payouts, setPayouts] = useState<Array<{ id: number; reference: string; amountXaf: number; destinationType: string; destinationLabel: string; provider: string; status: string; createdAt: string }>>([]);
  const [newsletterCount, setNewsletterCount] = useState(0);
  const [settings, setSettings] = useState<{
    bannerText: string;
    bannerEnabled: boolean;
    referralPercent: number;
    referralMinOrder: number;
    merchantNote: string;
    payoutChannel: string;
  }>({
    bannerText: '',
    bannerEnabled: true,
    referralPercent: 10,
    referralMinOrder: 5000,
    merchantNote: '',
    payoutChannel: 'mtn_momo',
  });

  const [msg, setMsg] = useState<{ type: 'ok' | 'err'; text: string } | null>(null);
  const [loading, setLoading] = useState(true);

  // Product editor state
  const [editingId, setEditingId] = useState<number | null>(null);
  const [pTitle, setPTitle] = useState('');
  const [pCatId, setPCatId] = useState<number>(categories[0]?.id || 1);
  const [pType, setPType] = useState<'digital' | 'service' | 'bundle'>('digital');
  const [pPrice, setPPrice] = useState(10000);
  const [pEur, setPEur] = useState(15);
  const [pShort, setPShort] = useState('');
  const [pDesc, setPDesc] = useState('');
  const [pImage, setPImage] = useState(IMAGE_PRESETS[0].url);
  const [pTier, setPTier] = useState<'none' | 'BASIC' | 'PREMIUM' | 'BUSINESS'>('none');
  const [pFileKey, setPFileKey] = useState('');
  const [pFileName, setPFileName] = useState('');
  const [pFileSize, setPFileSize] = useState('');
  const [uploading, setUploading] = useState(false);

  // Promo form
  const [newPromoCode, setNewPromoCode] = useState('');
  const [newPromoType, setNewPromoType] = useState<'percent' | 'fixed_xaf'>('percent');
  const [newPromoValue, setNewPromoValue] = useState(15);
  const [newPromoMin, setNewPromoMin] = useState(5000);

  // Payout form
  const [payoutRef, setPayoutRef] = useState('');
  const [payoutAmount, setPayoutAmount] = useState(0);
  const [payoutDestType, setPayoutDestType] = useState<'mtn_momo' | 'orange_money' | 'bank'>('mtn_momo');
  const [payoutDestLabel, setPayoutDestLabel] = useState('');
  const [payoutProvider, setPayoutProvider] = useState<'flutterwave' | 'cinetpay' | 'manual_bank'>('flutterwave');

  // Refund form
  const [refundOrderId, setRefundOrderId] = useState<number | null>(null);
  const [refundReason, setRefundReason] = useState('');
  const [refundAmount, setRefundAmount] = useState(0);

  async function loadAll() {
    setLoading(true);
    try {
      const [ov, pr, ords, pays, subs, prm, usrs, payOut, sets, news] = await Promise.all([
        authFetch('/api/admin/overview').then((r) => r.json()),
        authFetch('/api/admin/products').then((r) => r.json()),
        authFetch('/api/admin/orders').then((r) => r.json()),
        authFetch('/api/admin/payments').then((r) => r.json()),
        authFetch('/api/admin/subscriptions').then((r) => r.json()),
        authFetch('/api/admin/promos').then((r) => r.json()),
        authFetch('/api/admin/users').then((r) => r.json()),
        authFetch('/api/admin/payouts').then((r) => r.json()),
        authFetch('/api/admin/settings').then((r) => r.json()),
        authFetch('/api/admin/newsletter').then((r) => r.json()),
      ]);
      if (ov?.stats) setOverview(ov);
      if (Array.isArray(pr?.products)) setProducts(pr.products);
      if (Array.isArray(ords?.orders)) setOrders(ords.orders);
      if (Array.isArray(pays?.payments)) setPayments(pays.payments);
      if (Array.isArray(pays?.webhooks)) setWebhooks(pays.webhooks);
      if (Array.isArray(subs?.plans)) setPlans(subs.plans);
      if (Array.isArray(prm?.promos)) setPromos(prm.promos);
      if (Array.isArray(usrs?.users)) setUsersList(usrs.users);
      if (Array.isArray(payOut?.payouts)) setPayouts(payOut.payouts);
      if (Array.isArray(news?.subscribers)) setNewsletterCount(news.subscribers.length);
      if (sets?.settings) {
        const b = sets.settings.site_banner || {};
        const r = sets.settings.referral_rules || {};
        const m = sets.settings.merchant_config || {};
        setSettings({
          bannerText: b.text || '',
          bannerEnabled: Boolean(b.enabled),
          referralPercent: Number(r.commissionPercent ?? 10),
          referralMinOrder: Number(r.minOrderXaf ?? 5000),
          merchantNote: m.payoutNote || '',
          payoutChannel: m.payoutChannel || 'mtn_momo',
        });
      }
    } catch {
      setMsg({ type: 'err', text: 'Erreur lors du chargement des données administrateur.' });
    } finally {
      setLoading(false);
    }
  }

  useEffect(() => {
    loadAll();
  }, []);

  function resetProductForm() {
    setEditingId(null);
    setPTitle('');
    setPCatId(categories[0]?.id || 1);
    setPType('digital');
    setPPrice(10000);
    setPEur(15);
    setPShort('');
    setPDesc('');
    setPImage(IMAGE_PRESETS[0].url);
    setPTier('none');
    setPFileKey('');
    setPFileName('');
    setPFileSize('');
  }

  function startEditProduct(p: Product) {
    setEditingId(p.id);
    setPTitle(p.title);
    setPCatId(p.categoryId);
    setPType((p.productType as 'digital' | 'service' | 'bundle') || 'digital');
    setPPrice(p.priceXaf);
    setPEur(Math.round((p.priceEurCents || 0) / 100));
    setPShort(p.shortDescription);
    setPDesc(p.description);
    setPImage(p.imageUrl);
    setPTier((p.minSubscriptionTier as 'none' | 'BASIC' | 'PREMIUM' | 'BUSINESS') || 'none');
    setPFileKey(p.fileKey || '');
    setPFileName(p.fileName || '');
    setPFileSize(p.fileSizeLabel || '');
  }

  async function handleFileUpload(e: ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0];
    if (!file) return;
    setUploading(true);
    setMsg(null);
    try {
      const reader = new FileReader();
      reader.onload = async () => {
        const result = String(reader.result || '');
        const base64 = result.includes(',') ? result.split(',')[1] : result;
        const res = await authFetch('/api/admin/upload', {
          method: 'POST',
          body: JSON.stringify({ fileName: file.name, contentBase64: base64 }),
        });
        const data = await res.json();
        if (res.ok) {
          setPFileKey(data.fileKey);
          setPFileName(data.fileName);
          setPFileSize(data.fileSizeLabel);
          setMsg({ type: 'ok', text: `Fichier sécurisé téléversé (${data.fileSizeLabel}).` });
        } else {
          setMsg({ type: 'err', text: data.error || 'Échec du téléversement.' });
        }
        setUploading(false);
      };
      reader.readAsDataURL(file);
    } catch {
      setMsg({ type: 'err', text: 'Impossible de lire ce fichier.' });
      setUploading(false);
    }
  }

  async function handleSaveProduct(e: FormEvent) {
    e.preventDefault();
    setMsg(null);
    const payload = {
      categoryId: Number(pCatId),
      title: pTitle,
      shortDescription: pShort,
      description: pDesc,
      productType: pType,
      priceXaf: Number(pPrice),
      priceEurCents: Number(pEur) * 100,
      imageUrl: pImage,
      fileKey: pFileKey,
      fileName: pFileName,
      fileSizeLabel: pFileSize,
      minSubscriptionTier: pTier,
      isActive: true,
    };
    const res = await authFetch(
      editingId ? `/api/admin/products/${editingId}` : '/api/admin/products',
      {
        method: editingId ? 'PATCH' : 'POST',
        body: JSON.stringify(payload),
      },
    );
    const data = await res.json();
    if (!res.ok) {
      setMsg({ type: 'err', text: data.error || 'Erreur lors de la sauvegarde.' });
      return;
    }
    setMsg({ type: 'ok', text: editingId ? 'Produit mis à jour.' : 'Produit ajouté au catalogue.' });
    resetProductForm();
    await loadAll();
    onCatalogChanged();
  }

  async function handleArchiveProduct(id: number) {
    await authFetch(`/api/admin/products/${id}`, { method: 'DELETE' });
    setMsg({ type: 'ok', text: 'Produit retiré de la vitrine.' });
    await loadAll();
    onCatalogChanged();
  }

  async function handleCreatePromo(e: FormEvent) {
    e.preventDefault();
    const res = await authFetch('/api/admin/promos', {
      method: 'POST',
      body: JSON.stringify({
        code: newPromoCode.trim(),
        discountType: newPromoType,
        discountValue: Number(newPromoValue),
        minOrderXaf: Number(newPromoMin),
      }),
    });
    const data = await res.json();
    if (!res.ok) {
      setMsg({ type: 'err', text: data.error || 'Erreur création code promo.' });
      return;
    }
    setNewPromoCode('');
    setMsg({ type: 'ok', text: 'Code promotionnel créé.' });
    await loadAll();
  }

  async function handleUpdatePlan(plan: SubscriptionPlan) {
    const res = await authFetch(`/api/admin/plans/${plan.id}`, {
      method: 'PATCH',
      body: JSON.stringify({
        monthlyPriceXaf: Number(plan.monthlyPriceXaf),
        annualPriceXaf: Number(plan.annualPriceXaf),
        tagline: plan.tagline,
      }),
    });
    if (res.ok) {
      setMsg({ type: 'ok', text: `Tarifs ${plan.code} enregistrés.` });
      onCatalogChanged();
    } else {
      setMsg({ type: 'err', text: 'Impossible de sauvegarder le tarif.' });
    }
  }

  async function handleCreatePayout(e: FormEvent) {
    e.preventDefault();
    const res = await authFetch('/api/admin/payouts', {
      method: 'POST',
      body: JSON.stringify({
        reference: payoutRef,
        amountXaf: Number(payoutAmount),
        destinationType: payoutDestType,
        destinationLabel: payoutDestLabel,
        provider: payoutProvider,
      }),
    });
    const data = await res.json();
    if (!res.ok) {
      setMsg({ type: 'err', text: data.error || 'Impossible d\'enregistrer ce règlement.' });
      return;
    }
    setPayoutRef('');
    setPayoutAmount(0);
    setPayoutDestLabel('');
    setMsg({ type: 'ok', text: 'Transfert marchand journalisé.' });
    await loadAll();
  }

  async function handleRefund(e: FormEvent) {
    e.preventDefault();
    if (!refundOrderId) return;
    const res = await authFetch('/api/admin/refunds', {
      method: 'POST',
      body: JSON.stringify({
        orderId: refundOrderId,
        amountXaf: Number(refundAmount),
        reason: refundReason,
      }),
    });
    const data = await res.json();
    if (!res.ok) {
      setMsg({ type: 'err', text: data.error || 'Impossible de traiter le remboursement.' });
      return;
    }
    setRefundOrderId(null);
    setRefundReason('');
    setMsg({ type: 'ok', text: 'Remboursement enregistré dans le journal.' });
    await loadAll();
  }

  async function handleSaveSettings(e: FormEvent) {
    e.preventDefault();
    await Promise.all([
      authFetch('/api/admin/settings', {
        method: 'PATCH',
        body: JSON.stringify({
          key: 'site_banner',
          value: { enabled: settings.bannerEnabled, text: settings.bannerText },
        }),
      }),
      authFetch('/api/admin/settings', {
        method: 'PATCH',
        body: JSON.stringify({
          key: 'referral_rules',
          value: {
            commissionPercent: Number(settings.referralPercent),
            minOrderXaf: Number(settings.referralMinOrder),
          },
        }),
      }),
      authFetch('/api/admin/settings', {
        method: 'PATCH',
        body: JSON.stringify({
          key: 'merchant_config',
          value: {
            payoutChannel: settings.payoutChannel,
            payoutNote: settings.merchantNote,
          },
        }),
      }),
    ]);
    setMsg({ type: 'ok', text: 'Paramètres du site sauvegardés.' });
    onCatalogChanged();
  }

  async function handleExportBackup() {
    try {
      const res = await authFetch('/api/admin/backup');
      const blob = await res.blob();
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = `dmp-backup-${new Date().toISOString().slice(0, 10)}.json`;
      document.body.appendChild(a);
      a.click();
      document.body.removeChild(a);
      URL.revokeObjectURL(url);
      setMsg({ type: 'ok', text: 'Sauvegarde JSON exportée avec succès.' });
    } catch {
      setMsg({ type: 'err', text: 'Échec de l\'export de sauvegarde.' });
    }
  }

  const navItems: Array<{ id: AdminTab; label: string; icon: typeof BarChart3 }> = [
    { id: 'overview', label: 'Vue d\'ensemble', icon: BarChart3 },
    { id: 'products', label: 'Produits & fichiers', icon: Package },
    { id: 'orders', label: 'Commandes & webhooks', icon: CreditCard },
    { id: 'plans', label: 'Abonnements', icon: RotateCcw },
    { id: 'promos', label: 'Codes promo', icon: Tag },
    { id: 'users', label: 'Utilisateurs', icon: Users },
    { id: 'payouts', label: 'Revenus & transferts', icon: Download },
    { id: 'settings', label: 'Paramètres', icon: Settings },
  ];

  return (
    <div className="min-h-screen bg-[#F8FAFC] flex flex-col lg:flex-row">
      <aside className="w-full lg:w-64 bg-[#0B1120] text-white shrink-0 flex flex-col">
        <div className="p-5 border-b border-white/10">
          <button
            type="button"
            onClick={onBackToStore}
            className="inline-flex items-center gap-1.5 text-xs text-violet-300 hover:text-white cursor-pointer mb-2"
          >
            <ArrowLeft className="h-3.5 w-3.5" />
            <span>Retour à la boutique</span>
          </button>
          <h1 className="font-display text-lg font-bold">Administration</h1>
          <p className="text-xs text-slate-400">DIGITAL MARKET PRO</p>
        </div>

        <nav className="p-3 flex lg:flex-col gap-1 overflow-x-auto">
          {navItems.map(({ id, label, icon: Icon }) => (
            <button
              key={id}
              type="button"
              onClick={() => {
                setTab(id);
                setMsg(null);
              }}
              className={`inline-flex items-center gap-2.5 rounded-lg px-3.5 py-2.5 text-sm font-medium whitespace-nowrap transition-colors cursor-pointer ${
                tab === id
                  ? 'bg-[#6D28D9] text-white'
                  : 'text-slate-300 hover:bg-white/10 hover:text-white'
              }`}
            >
              <Icon className="h-4 w-4 shrink-0" />
              <span>{label}</span>
            </button>
          ))}
        </nav>

        <div className="mt-auto hidden lg:block p-4 border-t border-white/10">
          <button
            type="button"
            onClick={handleExportBackup}
            className="w-full inline-flex items-center justify-center gap-2 rounded-lg border border-white/20 px-3 py-2 text-xs font-semibold text-white hover:bg-white/10 cursor-pointer"
          >
            <Download className="h-3.5 w-3.5" />
            <span>Sauvegarde JSON</span>
          </button>
        </div>
      </aside>

      <main className="flex-1 p-5 sm:p-8 max-w-6xl w-full">
        {msg && (
          <div
            className={`mb-5 rounded-lg border px-4 py-3 text-sm ${
              msg.type === 'ok'
                ? 'border-emerald-200 bg-emerald-50 text-emerald-900'
                : 'border-rose-200 bg-rose-50 text-rose-900'
            }`}
          >
            {msg.text}
          </div>
        )}

        {loading ? (
          <div className="py-16 text-center text-sm text-slate-500">Chargement du tableau de bord...</div>
        ) : (
          <>
            {tab === 'overview' && overview && (
              <div className="space-y-8">
                <div className="flex flex-wrap items-center justify-between gap-4">
                  <div>
                    <h2 className="font-display text-2xl font-bold text-[#0B1120]">Vue d'ensemble</h2>
                    <p className="text-sm text-slate-600">
                      Passerelle active : {overview.gateway.provider.toUpperCase()} ·{' '}
                      {overview.gateway.configured
                        ? 'Clés configurées'
                        : 'Mode test (clés API à configurer)'}
                    </p>
                  </div>
                  <button
                    type="button"
                    onClick={handleExportBackup}
                    className="lg:hidden rounded-lg bg-[#0B1120] px-4 py-2 text-xs font-semibold text-white cursor-pointer"
                  >
                    Exporter sauvegarde
                  </button>
                </div>

                <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
                  {[
                    { label: 'Chiffre d\'affaires total', value: formatXaf(overview.stats.totalRevenueXaf) },
                    { label: 'Revenus du jour', value: formatXaf(overview.stats.dayRevenueXaf) },
                    { label: 'Revenus du mois', value: formatXaf(overview.stats.monthRevenueXaf) },
                    { label: 'Revenus nets estimés', value: formatXaf(overview.stats.netRevenueXaf) },
                    { label: 'Visiteurs uniques', value: String(overview.stats.visitors) },
                    { label: 'Clients inscrits', value: String(overview.stats.clients) },
                    { label: 'Commandes totales', value: String(overview.stats.orders) },
                    { label: 'Inscrits newsletter', value: String(newsletterCount) },
                  ].map((kpi) => (
                    <div key={kpi.label} className="rounded-xl border border-slate-200 bg-white p-5">
                      <p className="text-xs text-slate-500">{kpi.label}</p>
                      <p className="mt-1.5 font-mono text-xl font-semibold text-[#0B1120] tabular-nums">
                        {kpi.value}
                      </p>
                    </div>
                  ))}
                </div>

                <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
                  <div className="lg:col-span-2 rounded-xl border border-slate-200 bg-white p-6">
                    <h3 className="font-display text-base font-semibold text-[#0B1120] mb-4">
                      Ventes confirmées (7 derniers jours)
                    </h3>
                    <div className="h-64 w-full">
                      <ResponsiveContainer width="100%" height="100%">
                        <BarChart data={overview.revenueSeries}>
                          <CartesianGrid strokeDasharray="3 3" stroke="#E2E8F0" vertical={false} />
                          <XAxis dataKey="date" tick={{ fontSize: 12, fill: '#64748B' }} />
                          <YAxis tick={{ fontSize: 12, fill: '#64748B' }} />
                          <Tooltip
                            formatter={(val: unknown) => [formatXaf(Number(val)), 'Revenu']}
                          />
                          <Bar dataKey="amountXaf" fill="#6D28D9" radius={[6, 6, 0, 0]} />
                        </BarChart>
                      </ResponsiveContainer>
                    </div>
                  </div>

                  <div className="rounded-xl border border-slate-200 bg-white p-6">
                    <h3 className="font-display text-base font-semibold text-[#0B1120] mb-4">
                      Produits les plus vendus
                    </h3>
                    <div className="divide-y divide-slate-100">
                      {overview.topProducts.map((tp) => (
                        <div key={tp.id} className="py-2.5 flex items-center justify-between gap-3 text-sm">
                          <span className="truncate text-slate-800">{tp.title}</span>
                          <span className="font-mono text-xs text-slate-500 tabular-nums shrink-0">
                            {tp.salesCount} vente{tp.salesCount > 1 ? 's' : ''}
                          </span>
                        </div>
                      ))}
                    </div>
                  </div>
                </div>
              </div>
            )}

            {tab === 'products' && (
              <div className="space-y-8">
                <form
                  onSubmit={handleSaveProduct}
                  className="rounded-xl border border-slate-200 bg-white p-6 space-y-4"
                >
                  <div className="flex items-center justify-between">
                    <h2 className="font-display text-xl font-bold text-[#0B1120]">
                      {editingId ? 'Modifier le produit' : 'Ajouter un produit ou service'}
                    </h2>
                    {editingId && (
                      <button
                        type="button"
                        onClick={resetProductForm}
                        className="text-xs font-semibold text-slate-600 hover:underline cursor-pointer"
                      >
                        Annuler l'édition
                      </button>
                    )}
                  </div>

                  <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                    <input
                      type="text"
                      required
                      value={pTitle}
                      onChange={(e) => setPTitle(e.target.value)}
                      placeholder="Titre du produit ou service"
                      className="rounded-lg border border-slate-200 px-3 py-2.5 text-sm focus:border-[#6D28D9] focus:outline-none"
                    />
                    <select
                      value={pCatId}
                      onChange={(e) => setPCatId(Number(e.target.value))}
                      className="rounded-lg border border-slate-200 bg-white px-3 py-2.5 text-sm focus:border-[#6D28D9] focus:outline-none"
                    >
                      {categories.map((c) => (
                        <option key={c.id} value={c.id}>
                          {c.name}
                        </option>
                      ))}
                    </select>
                    <input
                      type="number"
                      min={0}
                      required
                      value={pPrice}
                      onChange={(e) => setPPrice(Number(e.target.value))}
                      placeholder="Prix en FCFA"
                      className="rounded-lg border border-slate-200 px-3 py-2.5 text-sm focus:border-[#6D28D9] focus:outline-none"
                    />
                    <input
                      type="number"
                      min={0}
                      value={pEur}
                      onChange={(e) => setPEur(Number(e.target.value))}
                      placeholder="Prix indicatif EUR (€)"
                      className="rounded-lg border border-slate-200 px-3 py-2.5 text-sm focus:border-[#6D28D9] focus:outline-none"
                    />
                    <select
                      value={pType}
                      onChange={(e) => setPType(e.target.value as 'digital' | 'service' | 'bundle')}
                      className="rounded-lg border border-slate-200 bg-white px-3 py-2.5 text-sm focus:border-[#6D28D9] focus:outline-none"
                    >
                      <option value="digital">Produit numérique</option>
                      <option value="bundle">Pack / Coffret</option>
                      <option value="service">Service digital</option>
                    </select>
                    <select
                      value={pTier}
                      onChange={(e) => setPTier(e.target.value as 'none' | 'BASIC' | 'PREMIUM' | 'BUSINESS')}
                      className="rounded-lg border border-slate-200 bg-white px-3 py-2.5 text-sm focus:border-[#6D28D9] focus:outline-none"
                    >
                      <option value="none">Vente à l'unité uniquement</option>
                      <option value="BASIC">Inclus dès BASIC (gratuit)</option>
                      <option value="PREMIUM">Inclus dès PREMIUM</option>
                      <option value="BUSINESS">Inclus dès BUSINESS</option>
                    </select>
                  </div>

                  <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                    <select
                      value={pImage}
                      onChange={(e) => setPImage(e.target.value)}
                      className="rounded-lg border border-slate-200 bg-white px-3 py-2.5 text-sm focus:border-[#6D28D9] focus:outline-none"
                    >
                      {IMAGE_PRESETS.map((img) => (
                        <option key={img.url} value={img.url}>
                          Visuel : {img.label}
                        </option>
                      ))}
                    </select>
                    <label className="inline-flex items-center justify-center gap-2 rounded-lg border border-dashed border-slate-300 bg-slate-50 px-3 py-2.5 text-xs font-semibold text-slate-700 hover:bg-slate-100 cursor-pointer">
                      <Upload className="h-4 w-4 text-[#6D28D9]" />
                      <span>
                        {uploading
                          ? 'Téléversement...'
                          : pFileName
                            ? `Fichier lié : ${pFileName}`
                            : 'Téléverser le fichier numérique privé'}
                      </span>
                      <input type="file" onChange={handleFileUpload} className="sr-only" />
                    </label>
                  </div>

                  <input
                    type="text"
                    required
                    value={pShort}
                    onChange={(e) => setPShort(e.target.value)}
                    placeholder="Description courte (affichée sur la carte produit)"
                    className="w-full rounded-lg border border-slate-200 px-3 py-2.5 text-sm focus:border-[#6D28D9] focus:outline-none"
                  />
                  <textarea
                    required
                    rows={3}
                    value={pDesc}
                    onChange={(e) => setPDesc(e.target.value)}
                    placeholder="Description détaillée du produit ou service"
                    className="w-full rounded-lg border border-slate-200 px-3 py-2.5 text-sm focus:border-[#6D28D9] focus:outline-none"
                  />

                  <button
                    type="submit"
                    className="inline-flex items-center gap-2 rounded-lg bg-[#6D28D9] px-5 py-2.5 text-sm font-semibold text-white hover:bg-[#5B21B6] cursor-pointer"
                  >
                    <Plus className="h-4 w-4" />
                    <span>{editingId ? 'Enregistrer les modifications' : 'Publier le produit'}</span>
                  </button>
                </form>

                <div className="overflow-x-auto rounded-xl border border-slate-200 bg-white">
                  <table className="w-full text-left text-sm">
                    <thead className="border-b border-slate-200 bg-slate-50 text-xs font-semibold text-slate-600">
                      <tr>
                        <th className="px-4 py-3">Produit</th>
                        <th className="px-4 py-3">Catégorie</th>
                        <th className="px-4 py-3 text-right">Prix</th>
                        <th className="px-4 py-3 text-right">Ventes</th>
                        <th className="px-4 py-3">Statut</th>
                        <th className="px-4 py-3 text-right">Actions</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-100">
                      {products.map((p) => (
                        <tr key={p.id}>
                          <td className="px-4 py-3 font-medium text-[#0B1120]">{p.title}</td>
                          <td className="px-4 py-3 text-xs text-slate-600">{p.categoryName}</td>
                          <td className="px-4 py-3 text-right font-mono text-xs tabular-nums">
                            {formatXaf(p.priceXaf)}
                          </td>
                          <td className="px-4 py-3 text-right font-mono text-xs tabular-nums">
                            {p.salesCount}
                          </td>
                          <td className="px-4 py-3 text-xs">
                            {p.isActive ? (
                              <span className="text-emerald-700 font-medium">Actif</span>
                            ) : (
                              <span className="text-slate-400">Archivé</span>
                            )}
                          </td>
                          <td className="px-4 py-3 text-right whitespace-nowrap space-x-3">
                            <button
                              type="button"
                              onClick={() => startEditProduct(p)}
                              className="text-xs font-semibold text-[#6D28D9] hover:underline cursor-pointer"
                            >
                              Modifier
                            </button>
                            {p.isActive && (
                              <button
                                type="button"
                                onClick={() => handleArchiveProduct(p.id)}
                                className="text-xs font-semibold text-rose-600 hover:underline cursor-pointer"
                              >
                                Archiver
                              </button>
                            )}
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </div>
            )}

            {tab === 'orders' && (
              <div className="space-y-8">
                <div>
                  <h2 className="font-display text-xl font-bold text-[#0B1120] mb-4">
                    Commandes ({orders.length})
                  </h2>
                  <div className="overflow-x-auto rounded-xl border border-slate-200 bg-white">
                    <table className="w-full text-left text-sm">
                      <thead className="border-b border-slate-200 bg-slate-50 text-xs font-semibold text-slate-600">
                        <tr>
                          <th className="px-4 py-3">Réf.</th>
                          <th className="px-4 py-3">Client</th>
                          <th className="px-4 py-3">Méthode</th>
                          <th className="px-4 py-3 text-right">Total</th>
                          <th className="px-4 py-3">Statut</th>
                          <th className="px-4 py-3 text-right">Action</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-slate-100">
                        {orders.map((o) => (
                          <tr key={o.id}>
                            <td className="px-4 py-3 font-mono text-xs">{o.orderNumber}</td>
                            <td className="px-4 py-3 text-xs text-slate-600">{o.customerEmail}</td>
                            <td className="px-4 py-3 text-xs">{getPaymentMethodLabel(o.paymentMethod)}</td>
                            <td className="px-4 py-3 text-right font-mono text-xs tabular-nums">
                              {formatXaf(o.totalXaf)}
                            </td>
                            <td className="px-4 py-3 text-xs font-medium">{getStatusLabel(o.status)}</td>
                            <td className="px-4 py-3 text-right">
                              {o.status === 'paid' && (
                                <button
                                  type="button"
                                  onClick={() => {
                                    setRefundOrderId(o.id);
                                    setRefundAmount(o.totalXaf);
                                  }}
                                  className="text-xs font-semibold text-rose-600 hover:underline cursor-pointer"
                                >
                                  Rembourser
                                </button>
                              )}
                            </td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                </div>

                {refundOrderId && (
                  <form
                    onSubmit={handleRefund}
                    className="rounded-xl border border-rose-200 bg-rose-50/60 p-5 space-y-3 max-w-lg"
                  >
                    <h3 className="text-sm font-bold text-[#0B1120]">Enregistrer un remboursement</h3>
                    <input
                      type="number"
                      required
                      value={refundAmount}
                      onChange={(e) => setRefundAmount(Number(e.target.value))}
                      className="w-full rounded-lg border border-slate-200 bg-white px-3 py-2 text-sm"
                    />
                    <input
                      type="text"
                      required
                      value={refundReason}
                      onChange={(e) => setRefundReason(e.target.value)}
                      placeholder="Motif du remboursement"
                      className="w-full rounded-lg border border-slate-200 bg-white px-3 py-2 text-sm"
                    />
                    <div className="flex gap-2">
                      <button
                        type="submit"
                        className="rounded-lg bg-rose-700 px-4 py-2 text-xs font-semibold text-white cursor-pointer"
                      >
                        Confirmer
                      </button>
                      <button
                        type="button"
                        onClick={() => setRefundOrderId(null)}
                        className="rounded-lg border border-slate-300 bg-white px-4 py-2 text-xs font-semibold cursor-pointer"
                      >
                        Annuler
                      </button>
                    </div>
                  </form>
                )}

                <div>
                  <h3 className="font-display text-lg font-bold text-[#0B1120] mb-3">
                    Journal des transactions &amp; commissions
                  </h3>
                  <div className="overflow-x-auto rounded-xl border border-slate-200 bg-white">
                    <table className="w-full text-left text-xs">
                      <thead className="border-b border-slate-200 bg-slate-50 font-semibold text-slate-600">
                        <tr>
                          <th className="px-4 py-3">Transaction</th>
                          <th className="px-4 py-3">Passerelle</th>
                          <th className="px-4 py-3 text-right">Brut</th>
                          <th className="px-4 py-3 text-right">Commission</th>
                          <th className="px-4 py-3 text-right">Net</th>
                          <th className="px-4 py-3">Statut</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-slate-100">
                        {payments.map((pay) => (
                          <tr key={pay.id}>
                            <td className="px-4 py-3 font-mono">{pay.transactionRef}</td>
                            <td className="px-4 py-3">{pay.provider}</td>
                            <td className="px-4 py-3 text-right font-mono tabular-nums">{formatXaf(pay.amountXaf)}</td>
                            <td className="px-4 py-3 text-right font-mono tabular-nums">{formatXaf(pay.commissionXaf)}</td>
                            <td className="px-4 py-3 text-right font-mono tabular-nums font-semibold">{formatXaf(pay.netAmountXaf)}</td>
                            <td className="px-4 py-3">{getStatusLabel(pay.status)}</td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                </div>

                <div>
                  <h3 className="font-display text-lg font-bold text-[#0B1120] mb-3">
                    Journal des webhooks ({webhooks.length})
                  </h3>
                  <div className="overflow-x-auto rounded-xl border border-slate-200 bg-white">
                    <table className="w-full text-left text-xs">
                      <thead className="border-b border-slate-200 bg-slate-50 font-semibold text-slate-600">
                        <tr>
                          <th className="px-4 py-3">Date</th>
                          <th className="px-4 py-3">Source</th>
                          <th className="px-4 py-3">Événement</th>
                          <th className="px-4 py-3">Réf.</th>
                          <th className="px-4 py-3">Signature</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-slate-100">
                        {webhooks.map((w) => (
                          <tr key={w.id}>
                            <td className="px-4 py-3">{formatDateFr(w.receivedAt)}</td>
                            <td className="px-4 py-3">{w.provider}</td>
                            <td className="px-4 py-3 font-mono">{w.eventType}</td>
                            <td className="px-4 py-3 font-mono">{w.transactionRef}</td>
                            <td className="px-4 py-3">
                              {w.signatureValid ? 'Valide' : 'Refusée'}
                            </td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                </div>
              </div>
            )}

            {tab === 'plans' && (
              <div className="space-y-5">
                <h2 className="font-display text-2xl font-bold text-[#0B1120]">
                  Tarifs des abonnements
                </h2>
                <div className="grid grid-cols-1 md:grid-cols-3 gap-5">
                  {plans.map((plan, idx) => (
                    <div key={plan.id} className="rounded-xl border border-slate-200 bg-white p-5 space-y-3">
                      <h3 className="font-display text-lg font-bold text-[#0B1120]">{plan.name}</h3>
                      <input
                        type="text"
                        value={plan.tagline}
                        onChange={(e) => {
                          const copy = [...plans];
                          copy[idx] = { ...plan, tagline: e.target.value };
                          setPlans(copy);
                        }}
                        className="w-full rounded-lg border border-slate-200 px-3 py-2 text-xs"
                      />
                      <div>
                        <label className="text-[11px] text-slate-500">Mensuel (FCFA)</label>
                        <input
                          type="number"
                          value={plan.monthlyPriceXaf}
                          onChange={(e) => {
                            const copy = [...plans];
                            copy[idx] = { ...plan, monthlyPriceXaf: Number(e.target.value) };
                            setPlans(copy);
                          }}
                          className="w-full rounded-lg border border-slate-200 px-3 py-2 font-mono text-sm tabular-nums"
                        />
                      </div>
                      <div>
                        <label className="text-[11px] text-slate-500">Annuel (FCFA)</label>
                        <input
                          type="number"
                          value={plan.annualPriceXaf}
                          onChange={(e) => {
                            const copy = [...plans];
                            copy[idx] = { ...plan, annualPriceXaf: Number(e.target.value) };
                            setPlans(copy);
                          }}
                          className="w-full rounded-lg border border-slate-200 px-3 py-2 font-mono text-sm tabular-nums"
                        />
                      </div>
                      <button
                        type="button"
                        onClick={() => handleUpdatePlan(plan)}
                        className="w-full rounded-lg bg-[#0B1120] px-4 py-2 text-xs font-semibold text-white hover:bg-[#6D28D9] cursor-pointer"
                      >
                        Enregistrer
                      </button>
                    </div>
                  ))}
                </div>
              </div>
            )}

            {tab === 'promos' && (
              <div className="space-y-6">
                <form
                  onSubmit={handleCreatePromo}
                  className="rounded-xl border border-slate-200 bg-white p-6 grid grid-cols-1 sm:grid-cols-5 gap-3 items-end"
                >
                  <div>
                    <label className="text-xs text-slate-600 block mb-1">Code</label>
                    <input
                      type="text"
                      required
                      value={newPromoCode}
                      onChange={(e) => setNewPromoCode(e.target.value)}
                      placeholder="PROMO15"
                      className="w-full rounded-lg border border-slate-200 px-3 py-2 text-sm uppercase"
                    />
                  </div>
                  <div>
                    <label className="text-xs text-slate-600 block mb-1">Type</label>
                    <select
                      value={newPromoType}
                      onChange={(e) => setNewPromoType(e.target.value as 'percent' | 'fixed_xaf')}
                      className="w-full rounded-lg border border-slate-200 bg-white px-3 py-2 text-sm"
                    >
                      <option value="percent">Pourcentage (%)</option>
                      <option value="fixed_xaf">Montant (FCFA)</option>
                    </select>
                  </div>
                  <div>
                    <label className="text-xs text-slate-600 block mb-1">Valeur</label>
                    <input
                      type="number"
                      required
                      value={newPromoValue}
                      onChange={(e) => setNewPromoValue(Number(e.target.value))}
                      className="w-full rounded-lg border border-slate-200 px-3 py-2 text-sm"
                    />
                  </div>
                  <div>
                    <label className="text-xs text-slate-600 block mb-1">Min. (FCFA)</label>
                    <input
                      type="number"
                      value={newPromoMin}
                      onChange={(e) => setNewPromoMin(Number(e.target.value))}
                      className="w-full rounded-lg border border-slate-200 px-3 py-2 text-sm"
                    />
                  </div>
                  <button
                    type="submit"
                    className="rounded-lg bg-[#6D28D9] px-4 py-2 text-sm font-semibold text-white hover:bg-[#5B21B6] cursor-pointer h-[38px]"
                  >
                    Créer
                  </button>
                </form>

                <div className="overflow-x-auto rounded-xl border border-slate-200 bg-white">
                  <table className="w-full text-left text-sm">
                    <thead className="border-b border-slate-200 bg-slate-50 text-xs font-semibold text-slate-600">
                      <tr>
                        <th className="px-4 py-3">Code</th>
                        <th className="px-4 py-3">Remise</th>
                        <th className="px-4 py-3">Utilisations</th>
                        <th className="px-4 py-3">Statut</th>
                        <th className="px-4 py-3 text-right">Action</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-100">
                      {promos.map((p) => (
                        <tr key={p.id}>
                          <td className="px-4 py-3 font-mono font-semibold">{p.code}</td>
                          <td className="px-4 py-3 text-xs">
                            {p.discountType === 'percent' ? `${p.discountValue}%` : formatXaf(p.discountValue)}
                          </td>
                          <td className="px-4 py-3 font-mono text-xs tabular-nums">
                            {p.usedCount} / {p.maxUses}
                          </td>
                          <td className="px-4 py-3 text-xs">{p.isActive ? 'Actif' : 'Désactivé'}</td>
                          <td className="px-4 py-3 text-right">
                            {p.isActive && (
                              <button
                                type="button"
                                onClick={async () => {
                                  await authFetch(`/api/admin/promos/${p.id}`, { method: 'DELETE' });
                                  await loadAll();
                                }}
                                className="text-rose-600 hover:underline text-xs font-semibold cursor-pointer"
                              >
                                <Trash2 className="h-3.5 w-3.5 inline" />
                              </button>
                            )}
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </div>
            )}

            {tab === 'users' && (
              <div className="overflow-x-auto rounded-xl border border-slate-200 bg-white">
                <table className="w-full text-left text-sm">
                  <thead className="border-b border-slate-200 bg-slate-50 text-xs font-semibold text-slate-600">
                    <tr>
                      <th className="px-4 py-3">Email</th>
                      <th className="px-4 py-3">Nom</th>
                      <th className="px-4 py-3">Code parrainage</th>
                      <th className="px-4 py-3">Rôle</th>
                      <th className="px-4 py-3">Inscrit le</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100">
                    {usersList.map((u) => (
                      <tr key={u.id}>
                        <td className="px-4 py-3 text-xs font-medium">{u.email}</td>
                        <td className="px-4 py-3 text-xs">{u.fullName || '—'}</td>
                        <td className="px-4 py-3 font-mono text-xs">{u.referralCode}</td>
                        <td className="px-4 py-3 text-xs font-semibold">
                          {u.role === 'admin' ? 'Administrateur' : 'Client'}
                        </td>
                        <td className="px-4 py-3 text-xs text-slate-500">{formatDateFr(u.createdAt)}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}

            {tab === 'payouts' && overview && (
              <div className="space-y-6">
                <div className="rounded-xl border border-slate-200 bg-white p-6">
                  <h2 className="font-display text-xl font-bold text-[#0B1120]">
                    Suivi des règlements marchands
                  </h2>
                  <p className="text-sm text-slate-600 mt-1">
                    Les fonds réels sont réglés directement depuis votre compte marchand vérifié
                    Flutterwave ou CinetPay vers MTN Mobile Money, Orange Money ou votre compte bancaire.
                    Utilisez ce registre pour suivre vos transferts confirmés (aucun portefeuille fictif).
                  </p>
                  <div className="mt-5 grid grid-cols-1 sm:grid-cols-3 gap-4">
                    <div className="rounded-lg bg-slate-50 p-4 border border-slate-200">
                      <p className="text-xs text-slate-500">Commissions passerelle</p>
                      <p className="font-mono text-lg font-semibold mt-1 tabular-nums">
                        {formatXaf(overview.stats.commissionsXaf)}
                      </p>
                    </div>
                    <div className="rounded-lg bg-slate-50 p-4 border border-slate-200">
                      <p className="text-xs text-slate-500">Remboursements traités</p>
                      <p className="font-mono text-lg font-semibold mt-1 tabular-nums">
                        {formatXaf(overview.stats.refundedTotalXaf)}
                      </p>
                    </div>
                    <div className="rounded-lg bg-slate-50 p-4 border border-slate-200">
                      <p className="text-xs text-slate-500">Transferts enregistrés</p>
                      <p className="font-mono text-lg font-semibold mt-1 tabular-nums">
                        {formatXaf(overview.stats.transfersTotalXaf)}
                      </p>
                    </div>
                  </div>
                </div>

                <form
                  onSubmit={handleCreatePayout}
                  className="rounded-xl border border-slate-200 bg-white p-6 grid grid-cols-1 sm:grid-cols-3 gap-3"
                >
                  <input
                    type="text"
                    required
                    value={payoutRef}
                    onChange={(e) => setPayoutRef(e.target.value)}
                    placeholder="Référence virement Flutterwave/CinetPay"
                    className="rounded-lg border border-slate-200 px-3 py-2 text-sm"
                  />
                  <input
                    type="number"
                    required
                    min={1}
                    value={payoutAmount || ''}
                    onChange={(e) => setPayoutAmount(Number(e.target.value))}
                    placeholder="Montant (FCFA)"
                    className="rounded-lg border border-slate-200 px-3 py-2 text-sm"
                  />
                  <select
                    value={payoutDestType}
                    onChange={(e) => setPayoutDestType(e.target.value as 'mtn_momo' | 'orange_money' | 'bank')}
                    className="rounded-lg border border-slate-200 bg-white px-3 py-2 text-sm"
                  >
                    <option value="mtn_momo">MTN Mobile Money</option>
                    <option value="orange_money">Orange Money</option>
                    <option value="bank">Virement bancaire</option>
                  </select>
                  <input
                    type="text"
                    required
                    value={payoutDestLabel}
                    onChange={(e) => setPayoutDestLabel(e.target.value)}
                    placeholder="Compte destinataire (ex. +237 6XX...)"
                    className="rounded-lg border border-slate-200 px-3 py-2 text-sm"
                  />
                  <select
                    value={payoutProvider}
                    onChange={(e) => setPayoutProvider(e.target.value as 'flutterwave' | 'cinetpay' | 'manual_bank')}
                    className="rounded-lg border border-slate-200 bg-white px-3 py-2 text-sm"
                  >
                    <option value="flutterwave">Flutterwave</option>
                    <option value="cinetpay">CinetPay</option>
                    <option value="manual_bank">Banque</option>
                  </select>
                  <button
                    type="submit"
                    className="rounded-lg bg-[#0B1120] px-4 py-2 text-xs font-semibold text-white hover:bg-[#6D28D9] cursor-pointer"
                  >
                    Journaliser le transfert
                  </button>
                </form>

                {payouts.length > 0 && (
                  <div className="overflow-x-auto rounded-xl border border-slate-200 bg-white">
                    <table className="w-full text-left text-xs">
                      <thead className="border-b border-slate-200 bg-slate-50 font-semibold text-slate-600">
                        <tr>
                          <th className="px-4 py-3">Référence</th>
                          <th className="px-4 py-3">Canal</th>
                          <th className="px-4 py-3">Destination</th>
                          <th className="px-4 py-3 text-right">Montant</th>
                          <th className="px-4 py-3">Date</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-slate-100">
                        {payouts.map((po) => (
                          <tr key={po.id}>
                            <td className="px-4 py-3 font-mono">{po.reference}</td>
                            <td className="px-4 py-3">{getPaymentMethodLabel(po.destinationType)}</td>
                            <td className="px-4 py-3">{po.destinationLabel}</td>
                            <td className="px-4 py-3 text-right font-mono tabular-nums">{formatXaf(po.amountXaf)}</td>
                            <td className="px-4 py-3">{formatDateFr(po.createdAt)}</td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                )}
              </div>
            )}

            {tab === 'settings' && (
              <form
                onSubmit={handleSaveSettings}
                className="max-w-2xl rounded-xl border border-slate-200 bg-white p-6 space-y-5"
              >
                <h2 className="font-display text-xl font-bold text-[#0B1120]">
                  Contenu du site &amp; règles commerciales
                </h2>

                <div className="space-y-2">
                  <label className="flex items-center gap-2 text-sm font-semibold text-[#0B1120]">
                    <input
                      type="checkbox"
                      checked={settings.bannerEnabled}
                      onChange={(e) => setSettings({ ...settings, bannerEnabled: e.target.checked })}
                    />
                    Afficher la bannière promotionnelle
                  </label>
                  <input
                    type="text"
                    value={settings.bannerText}
                    onChange={(e) => setSettings({ ...settings, bannerText: e.target.value })}
                    className="w-full rounded-lg border border-slate-200 px-3 py-2.5 text-sm"
                  />
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 pt-3 border-t border-slate-100">
                  <div>
                    <label className="block text-xs font-semibold text-slate-700 mb-1">
                      Commission parrainage (%)
                    </label>
                    <input
                      type="number"
                      min={1}
                      max={30}
                      value={settings.referralPercent}
                      onChange={(e) =>
                        setSettings({ ...settings, referralPercent: Number(e.target.value) })
                      }
                      className="w-full rounded-lg border border-slate-200 px-3 py-2.5 text-sm"
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-semibold text-slate-700 mb-1">
                      Commande minimale éligible (FCFA)
                    </label>
                    <input
                      type="number"
                      min={0}
                      value={settings.referralMinOrder}
                      onChange={(e) =>
                        setSettings({ ...settings, referralMinOrder: Number(e.target.value) })
                      }
                      className="w-full rounded-lg border border-slate-200 px-3 py-2.5 text-sm"
                    />
                  </div>
                </div>

                <div className="pt-3 border-t border-slate-100 space-y-2">
                  <label className="block text-xs font-semibold text-slate-700">
                    Canal de règlement marchand préféré
                  </label>
                  <select
                    value={settings.payoutChannel}
                    onChange={(e) => setSettings({ ...settings, payoutChannel: e.target.value })}
                    className="w-full rounded-lg border border-slate-200 bg-white px-3 py-2.5 text-sm"
                  >
                    <option value="mtn_momo">MTN Mobile Money (via Flutterwave / CinetPay)</option>
                    <option value="orange_money">Orange Money (via Flutterwave / CinetPay)</option>
                    <option value="bank">Compte bancaire professionnel</option>
                  </select>
                  <textarea
                    rows={2}
                    value={settings.merchantNote}
                    onChange={(e) => setSettings({ ...settings, merchantNote: e.target.value })}
                    className="w-full rounded-lg border border-slate-200 px-3 py-2 text-sm"
                  />
                </div>

                <button
                  type="submit"
                  className="rounded-lg bg-[#6D28D9] px-5 py-2.5 text-sm font-semibold text-white hover:bg-[#5B21B6] cursor-pointer"
                >
                  Enregistrer la configuration
                </button>
              </form>
            )}
          </>
        )}
      </main>
    </div>
  );
}
