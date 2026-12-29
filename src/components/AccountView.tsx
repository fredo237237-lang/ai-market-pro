import { useEffect, useState, type FormEvent } from 'react';
import {
  Download,
  User,
  Package,
  CreditCard,
  Share2,
  Copy,
  Check,
  ShieldCheck,
  LogOut,
  RefreshCw,
} from 'lucide-react';
import { authFetch, logOut, resendVerification } from '../lib/firebase.ts';
import {
  formatDateFr,
  formatXaf,
  getPaymentMethodLabel,
  getShareUrls,
  getStatusLabel,
} from '../lib/format.ts';
import type { PaymentGatewayConfig, SubscriptionPlan, UserProfile } from '../types.ts';

interface AccountViewProps {
  userProfile: UserProfile;
  plans: SubscriptionPlan[];
  gatewayConfig: PaymentGatewayConfig | null;
  onRefreshUser: () => void;
  onBackToStore: () => void;
}

type AccountTab = 'downloads' | 'orders' | 'subscription' | 'referrals' | 'profile';

interface OrderRecord {
  id: number;
  orderNumber: string;
  status: string;
  totalXaf: number;
  paymentMethod: string;
  paymentProvider: string;
  paymentReference: string;
  createdAt: string;
  paidAt: string | null;
  items: Array<{ id: number; titleSnapshot: string; quantity: number; unitPriceXaf: number }>;
  payment: { status: string; providerTxId: string; verifiedAt: string | null } | null;
}

interface DownloadRecord {
  productId: number;
  title: string;
  fileName: string;
  fileSizeLabel: string;
  accessSource: string;
  downloadCount: number;
}

export function AccountView({
  userProfile,
  plans,
  gatewayConfig,
  onRefreshUser,
  onBackToStore,
}: AccountViewProps) {
  const [tab, setTab] = useState<AccountTab>('downloads');
  const [orders, setOrders] = useState<OrderRecord[]>([]);
  const [downloads, setDownloads] = useState<DownloadRecord[]>([]);
  const [activeTier, setActiveTier] = useState('BASIC');
  const [subHistory, setSubHistory] = useState<
    Array<{
      id: number;
      planCode: string;
      billingCycle: string;
      status: string;
      currentPeriodEnd: string;
      autoRenew: boolean;
    }>
  >([]);
  const [referralData, setReferralData] = useState<{
    code: string;
    count: number;
    rewardedCount: number;
    totalEarnedXaf: number;
  }>({ code: userProfile.referralCode, count: 0, rewardedCount: 0, totalEarnedXaf: 0 });

  const [fullName, setFullName] = useState(userProfile.fullName);
  const [phone, setPhone] = useState(userProfile.phone);
  const [country, setCountry] = useState(userProfile.country || 'CM');
  const [referralInput, setReferralInput] = useState('');
  const [copiedRef, setCopiedRef] = useState(false);
  const [statusMessage, setStatusMessage] = useState<{ type: 'ok' | 'err'; text: string } | null>(null);
  const [loading, setLoading] = useState(true);
  const [actionBusy, setActionBusy] = useState(false);

  async function loadAccountData() {
    setLoading(true);
    try {
      const [meRes, ordersRes, dlRes] = await Promise.all([
        authFetch('/api/me'),
        authFetch('/api/orders'),
        authFetch('/api/downloads'),
      ]);
      if (meRes.ok) {
        const me = await meRes.json();
        setActiveTier(me.activeTier || 'BASIC');
        setSubHistory(Array.isArray(me.subscriptions) ? me.subscriptions : []);
        if (me.referrals) setReferralData(me.referrals);
      }
      if (ordersRes.ok) {
        const ord = await ordersRes.json();
        setOrders(Array.isArray(ord.orders) ? ord.orders : []);
      }
      if (dlRes.ok) {
        const dl = await dlRes.json();
        setDownloads(Array.isArray(dl.items) ? dl.items : []);
      }
    } catch {
      setStatusMessage({ type: 'err', text: 'Impossible de charger certaines données de votre compte.' });
    } finally {
      setLoading(false);
    }
  }

  useEffect(() => {
    loadAccountData();
  }, []);

  async function handleDownload(productId: number) {
    setStatusMessage(null);
    try {
      const res = await authFetch(`/api/downloads/${productId}/token`, { method: 'POST' });
      const data = await res.json();
      if (!res.ok || !data.downloadUrl) {
        setStatusMessage({ type: 'err', text: data.error || 'Téléchargement refusé.' });
        return;
      }
      const a = document.createElement('a');
      a.href = data.downloadUrl;
      a.rel = 'noopener noreferrer';
      document.body.appendChild(a);
      a.click();
      document.body.removeChild(a);
      setStatusMessage({ type: 'ok', text: 'Téléchargement sécurisé démarré (lien signé 5 min).' });
    } catch {
      setStatusMessage({ type: 'err', text: 'Erreur lors du téléchargement.' });
    }
  }

  async function handleVerifyOrder(orderNumber: string) {
    setActionBusy(true);
    setStatusMessage(null);
    try {
      const res = await authFetch(`/api/orders/${encodeURIComponent(orderNumber)}/verify`, {
        method: 'POST',
      });
      const data = await res.json();
      setStatusMessage({ type: data.verified ? 'ok' : 'err', text: data.message });
      await loadAccountData();
    } catch {
      setStatusMessage({ type: 'err', text: 'Erreur lors de la vérification serveur.' });
    } finally {
      setActionBusy(false);
    }
  }

  async function handleSandboxConfirm(orderNumber: string) {
    setActionBusy(true);
    setStatusMessage(null);
    try {
      const res = await authFetch(`/api/orders/${encodeURIComponent(orderNumber)}/sandbox-confirm`, {
        method: 'POST',
        body: JSON.stringify({ outcome: 'paid' }),
      });
      const data = await res.json();
      setStatusMessage({ type: res.ok ? 'ok' : 'err', text: data.message || data.error });
      await loadAccountData();
    } finally {
      setActionBusy(false);
    }
  }

  async function handleCancelSub() {
    setActionBusy(true);
    setStatusMessage(null);
    try {
      const res = await authFetch('/api/subscriptions/cancel', { method: 'POST' });
      const data = await res.json();
      setStatusMessage({ type: res.ok ? 'ok' : 'err', text: data.message || data.error });
      await loadAccountData();
    } finally {
      setActionBusy(false);
    }
  }

  async function handleSaveProfile(e: FormEvent) {
    e.preventDefault();
    setActionBusy(true);
    setStatusMessage(null);
    try {
      const res = await authFetch('/api/me', {
        method: 'PATCH',
        body: JSON.stringify({ fullName, phone, country }),
      });
      const data = await res.json();
      if (!res.ok) {
        setStatusMessage({ type: 'err', text: data.error });
      } else {
        setStatusMessage({ type: 'ok', text: 'Profil mis à jour.' });
        onRefreshUser();
      }
    } finally {
      setActionBusy(false);
    }
  }

  async function handleApplyReferral(e: FormEvent) {
    e.preventDefault();
    setActionBusy(true);
    setStatusMessage(null);
    try {
      const res = await authFetch('/api/referrals/apply', {
        method: 'POST',
        body: JSON.stringify({ code: referralInput.trim() }),
      });
      const data = await res.json();
      setStatusMessage({ type: res.ok ? 'ok' : 'err', text: data.message || data.error });
      if (res.ok) setReferralInput('');
    } finally {
      setActionBusy(false);
    }
  }

  const refUrl = `${window.location.origin}/?ref=${encodeURIComponent(referralData.code)}`;
  const shareLinks = getShareUrls('Rejoignez DIGITAL MARKET PRO', refUrl);

  async function copyReferral() {
    try {
      await navigator.clipboard.writeText(refUrl);
      setCopiedRef(true);
      setTimeout(() => setCopiedRef(false), 2000);
    } catch {
      setCopiedRef(false);
    }
  }

  const tabs: Array<{ id: AccountTab; label: string; icon: typeof User }> = [
    { id: 'downloads', label: 'Téléchargements', icon: Download },
    { id: 'orders', label: 'Commandes & paiements', icon: Package },
    { id: 'subscription', label: 'Abonnement', icon: CreditCard },
    { id: 'referrals', label: 'Parrainage', icon: Share2 },
    { id: 'profile', label: 'Profil', icon: User },
  ];

  return (
    <main className="mx-auto max-w-6xl px-4 sm:px-6 py-10">
      <div className="flex flex-wrap items-center justify-between gap-4 pb-6 border-b border-slate-200">
        <div>
          <button
            type="button"
            onClick={onBackToStore}
            className="text-xs font-medium text-[#6D28D9] hover:underline mb-2 cursor-pointer"
          >
            ← Retour à la boutique
          </button>
          <h1 className="font-display text-2xl sm:text-3xl font-bold text-[#0B1120]">
            Mon espace client
          </h1>
          <p className="text-sm text-slate-600 mt-1">
            {userProfile.fullName || userProfile.email} · Formule active :{' '}
            <span className="font-semibold text-[#6D28D9]">{activeTier}</span>
          </p>
        </div>

        <div className="flex items-center gap-3">
          {!userProfile.emailVerified && (
            <button
              type="button"
              onClick={async () => {
                try {
                  await resendVerification();
                  setStatusMessage({ type: 'ok', text: 'Email de vérification renvoyé.' });
                } catch {
                  setStatusMessage({ type: 'err', text: 'Impossible de renvoyer l\'email.' });
                }
              }}
              className="rounded-lg border border-amber-300 bg-amber-50 px-3.5 py-2 text-xs font-semibold text-amber-900 hover:bg-amber-100 cursor-pointer"
            >
              Vérifier mon email
            </button>
          )}
          <button
            type="button"
            onClick={async () => {
              await logOut();
              onBackToStore();
            }}
            className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-3.5 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-50 cursor-pointer"
          >
            <LogOut className="h-3.5 w-3.5" />
            <span>Déconnexion</span>
          </button>
        </div>
      </div>

      <nav className="mt-6 flex gap-1 overflow-x-auto pb-2 border-b border-slate-200">
        {tabs.map(({ id, label, icon: Icon }) => (
          <button
            key={id}
            type="button"
            onClick={() => setTab(id)}
            className={`inline-flex items-center gap-2 rounded-lg px-4 py-2.5 text-sm font-medium whitespace-nowrap shrink-0 transition-colors cursor-pointer ${
              tab === id
                ? 'bg-[#0B1120] text-white'
                : 'text-slate-600 hover:bg-slate-100 hover:text-[#0B1120]'
            }`}
          >
            <Icon className="h-4 w-4" />
            <span>{label}</span>
          </button>
        ))}
      </nav>

      {statusMessage && (
        <div
          className={`mt-5 rounded-lg border px-4 py-3 text-sm ${
            statusMessage.type === 'ok'
              ? 'border-emerald-200 bg-emerald-50 text-emerald-900'
              : 'border-rose-200 bg-rose-50 text-rose-900'
          }`}
        >
          {statusMessage.text}
        </div>
      )}

      {loading ? (
        <div className="py-16 text-center text-sm text-slate-500">Chargement de votre espace...</div>
      ) : (
        <div className="mt-8">
          {tab === 'downloads' && (
            <div>
              <h2 className="font-display text-xl font-semibold text-[#0B1120] mb-1">
                Espace de téléchargement sécurisé
              </h2>
              <p className="text-sm text-slate-600 mb-6">
                Chaque lien généré est signé côté serveur et expire automatiquement après 5 minutes.
              </p>
              {downloads.length === 0 ? (
                <div className="rounded-xl border border-slate-200 bg-white p-10 text-center">
                  <p className="text-sm font-medium text-[#0B1120]">Aucun fichier disponible pour le moment.</p>
                  <button
                    type="button"
                    onClick={onBackToStore}
                    className="mt-4 rounded-lg bg-[#6D28D9] px-4 py-2.5 text-sm font-semibold text-white hover:bg-[#5B21B6] cursor-pointer"
                  >
                    Découvrir le catalogue
                  </button>
                </div>
              ) : (
                <div className="divide-y divide-slate-200 border border-slate-200 rounded-xl bg-white overflow-hidden">
                  {downloads.map((item) => (
                    <div
                      key={item.productId}
                      className="flex flex-wrap items-center justify-between gap-4 p-5 hover:bg-slate-50/70"
                    >
                      <div className="min-w-0">
                        <p className="font-semibold text-[#0B1120]">{item.title}</p>
                        <p className="text-xs text-slate-500 mt-1">
                          {item.fileName} · {item.fileSizeLabel} · {item.accessSource}
                        </p>
                      </div>
                      <button
                        type="button"
                        onClick={() => handleDownload(item.productId)}
                        className="inline-flex items-center gap-2 rounded-lg bg-[#0B1120] px-4 py-2 text-xs font-semibold text-white hover:bg-[#6D28D9] transition-colors whitespace-nowrap cursor-pointer"
                      >
                        <Download className="h-3.5 w-3.5" />
                        <span>Télécharger</span>
                      </button>
                    </div>
                  ))}
                </div>
              )}
            </div>
          )}

          {tab === 'orders' && (
            <div>
              <h2 className="font-display text-xl font-semibold text-[#0B1120] mb-6">
                Historique des commandes et paiements
              </h2>
              {orders.length === 0 ? (
                <div className="rounded-xl border border-slate-200 bg-white p-10 text-center text-sm text-slate-500">
                  Vous n'avez pas encore passé de commande.
                </div>
              ) : (
                <div className="overflow-x-auto border border-slate-200 rounded-xl bg-white">
                  <table className="w-full text-left text-sm">
                    <thead className="border-b border-slate-200 bg-slate-50 text-xs font-semibold text-slate-600">
                      <tr>
                        <th className="px-4 py-3">Commande</th>
                        <th className="px-4 py-3">Date</th>
                        <th className="px-4 py-3">Contenu</th>
                        <th className="px-4 py-3">Paiement</th>
                        <th className="px-4 py-3 text-right">Montant</th>
                        <th className="px-4 py-3">Statut</th>
                        <th className="px-4 py-3 text-right">Action</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-100">
                      {orders.map((ord) => (
                        <tr key={ord.id} className="hover:bg-slate-50/70">
                          <td className="px-4 py-3 font-mono text-xs font-semibold text-[#0B1120] whitespace-nowrap">
                            {ord.orderNumber}
                          </td>
                          <td className="px-4 py-3 text-xs text-slate-600 whitespace-nowrap">
                            {formatDateFr(ord.createdAt)}
                          </td>
                          <td className="px-4 py-3 text-xs text-slate-700 max-w-xs truncate">
                            {ord.items.map((i) => i.titleSnapshot).join(', ')}
                          </td>
                          <td className="px-4 py-3 text-xs text-slate-600 whitespace-nowrap">
                            {getPaymentMethodLabel(ord.paymentMethod)}
                          </td>
                          <td className="px-4 py-3 text-right font-mono text-xs font-semibold tabular-nums whitespace-nowrap">
                            {formatXaf(ord.totalXaf)}
                          </td>
                          <td className="px-4 py-3 text-xs font-medium whitespace-nowrap">
                            <span
                              className={
                                ord.status === 'paid'
                                  ? 'text-emerald-700'
                                  : ord.status === 'failed'
                                    ? 'text-rose-700'
                                    : 'text-amber-700'
                              }
                            >
                              {getStatusLabel(ord.status)}
                            </span>
                          </td>
                          <td className="px-4 py-3 text-right whitespace-nowrap">
                            {ord.status === 'pending' ? (
                              <div className="inline-flex gap-2">
                                <button
                                  type="button"
                                  disabled={actionBusy}
                                  onClick={() => handleVerifyOrder(ord.orderNumber)}
                                  className="inline-flex items-center gap-1 text-xs font-semibold text-[#6D28D9] hover:underline cursor-pointer"
                                >
                                  <RefreshCw className="h-3 w-3" />
                                  Vérifier
                                </button>
                                {!gatewayConfig?.configured && (
                                  <button
                                    type="button"
                                    disabled={actionBusy}
                                    onClick={() => handleSandboxConfirm(ord.orderNumber)}
                                    className="text-xs font-semibold text-slate-600 hover:text-[#0B1120] cursor-pointer"
                                  >
                                    (Test)
                                  </button>
                                )}
                              </div>
                            ) : (
                              <span className="text-xs text-slate-400">—</span>
                            )}
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              )}
            </div>
          )}

          {tab === 'subscription' && (
            <div className="space-y-6">
              <div className="rounded-xl border border-slate-200 bg-white p-6 flex flex-wrap items-center justify-between gap-4">
                <div>
                  <p className="text-xs text-slate-500">Formule actuelle</p>
                  <p className="font-display text-2xl font-bold text-[#0B1120] mt-1">{activeTier}</p>
                  {subHistory[0] && subHistory[0].status === 'active' && (
                    <p className="text-xs text-slate-600 mt-1">
                      Échéance : {formatDateFr(subHistory[0].currentPeriodEnd)} · Cycle{' '}
                      {subHistory[0].billingCycle === 'annual' ? 'annuel' : 'mensuel'}
                    </p>
                  )}
                </div>
                <div className="flex gap-3">
                  {activeTier !== 'BASIC' && (
                    <button
                      type="button"
                      disabled={actionBusy}
                      onClick={handleCancelSub}
                      className="rounded-lg border border-rose-200 bg-rose-50 px-4 py-2 text-xs font-semibold text-rose-800 hover:bg-rose-100 cursor-pointer"
                    >
                      Annuler l'abonnement
                    </button>
                  )}
                  <button
                    type="button"
                    onClick={onBackToStore}
                    className="rounded-lg bg-[#6D28D9] px-4 py-2 text-xs font-semibold text-white hover:bg-[#5B21B6] cursor-pointer"
                  >
                    Voir les formules ({plans.length})
                  </button>
                </div>
              </div>

              {subHistory.length > 0 && (
                <div className="border border-slate-200 rounded-xl bg-white overflow-x-auto">
                  <table className="w-full text-left text-sm">
                    <thead className="border-b border-slate-200 bg-slate-50 text-xs font-semibold text-slate-600">
                      <tr>
                        <th className="px-4 py-3">Formule</th>
                        <th className="px-4 py-3">Cycle</th>
                        <th className="px-4 py-3">Expiration</th>
                        <th className="px-4 py-3">Statut</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-100">
                      {subHistory.map((s) => (
                        <tr key={s.id}>
                          <td className="px-4 py-3 font-semibold text-[#0B1120]">{s.planCode}</td>
                          <td className="px-4 py-3 text-xs text-slate-600">
                            {s.billingCycle === 'annual' ? 'Annuel' : 'Mensuel'}
                          </td>
                          <td className="px-4 py-3 text-xs text-slate-600">
                            {formatDateFr(s.currentPeriodEnd)}
                          </td>
                          <td className="px-4 py-3 text-xs font-medium">{getStatusLabel(s.status)}</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              )}
            </div>
          )}

          {tab === 'referrals' && (
            <div className="space-y-6">
              <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
                <div className="rounded-xl border border-slate-200 bg-white p-5">
                  <p className="text-xs text-slate-500">Inscriptions suivies</p>
                  <p className="mt-1 font-mono text-2xl font-semibold text-[#0B1120] tabular-nums">
                    {referralData.count}
                  </p>
                </div>
                <div className="rounded-xl border border-slate-200 bg-white p-5">
                  <p className="text-xs text-slate-500">Achats éligibles récompensés</p>
                  <p className="mt-1 font-mono text-2xl font-semibold text-[#0B1120] tabular-nums">
                    {referralData.rewardedCount}
                  </p>
                </div>
                <div className="rounded-xl border border-slate-200 bg-white p-5">
                  <p className="text-xs text-slate-500">Récompenses cumulées</p>
                  <p className="mt-1 font-mono text-2xl font-semibold text-[#6D28D9] tabular-nums">
                    {formatXaf(referralData.totalEarnedXaf)}
                  </p>
                </div>
              </div>

              <div className="rounded-xl border border-slate-200 bg-white p-6 space-y-4">
                <div className="flex items-center gap-2 text-xs text-slate-500">
                  <ShieldCheck className="h-4 w-4 text-[#6D28D9]" />
                  <span>
                    Programme adossé exclusivement aux ventes réelles confirmées (aucun système pyramidal).
                  </span>
                </div>
                <div className="flex flex-wrap items-center gap-3">
                  <code className="rounded-lg bg-slate-100 px-4 py-2.5 font-mono text-sm font-semibold text-[#0B1120]">
                    {referralData.code}
                  </code>
                  <button
                    type="button"
                    onClick={copyReferral}
                    className="inline-flex items-center gap-1.5 rounded-lg bg-[#0B1120] px-4 py-2.5 text-xs font-semibold text-white hover:bg-[#6D28D9] cursor-pointer"
                  >
                    {copiedRef ? <Check className="h-3.5 w-3.5" /> : <Copy className="h-3.5 w-3.5" />}
                    <span>{copiedRef ? 'Lien copié' : 'Copier le lien de partage'}</span>
                  </button>
                  <a
                    href={shareLinks.whatsapp}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="text-xs font-semibold text-[#6D28D9] hover:underline"
                  >
                    Partager sur WhatsApp
                  </a>
                  <a
                    href={shareLinks.facebook}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="text-xs font-semibold text-[#6D28D9] hover:underline"
                  >
                    Facebook
                  </a>
                </div>
              </div>

              {!userProfile.referredByUserId && (
                <form
                  onSubmit={handleApplyReferral}
                  className="rounded-xl border border-slate-200 bg-white p-6 space-y-3 max-w-lg"
                >
                  <h3 className="font-display text-base font-semibold text-[#0B1120]">
                    Vous avez été invité par un membre ?
                  </h3>
                  <div className="flex gap-2">
                    <input
                      type="text"
                      value={referralInput}
                      onChange={(e) => setReferralInput(e.target.value)}
                      placeholder="Code de parrainage (ex. DMP123ABC)"
                      className="flex-1 rounded-lg border border-slate-200 px-3 py-2 text-sm uppercase focus:border-[#6D28D9] focus:outline-none"
                    />
                    <button
                      type="submit"
                      disabled={actionBusy}
                      className="rounded-lg bg-[#6D28D9] px-4 py-2 text-xs font-semibold text-white hover:bg-[#5B21B6] cursor-pointer"
                    >
                      Valider
                    </button>
                  </div>
                </form>
              )}
            </div>
          )}

          {tab === 'profile' && (
            <form
              onSubmit={handleSaveProfile}
              className="max-w-lg rounded-xl border border-slate-200 bg-white p-6 space-y-4"
            >
              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">Email</label>
                <input
                  type="email"
                  value={userProfile.email}
                  disabled
                  className="w-full rounded-lg border border-slate-200 bg-slate-50 px-3 py-2.5 text-sm text-slate-500"
                />
              </div>
              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">Nom complet</label>
                <input
                  type="text"
                  required
                  value={fullName}
                  onChange={(e) => setFullName(e.target.value)}
                  className="w-full rounded-lg border border-slate-200 px-3 py-2.5 text-sm focus:border-[#6D28D9] focus:outline-none"
                />
              </div>
              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">
                  Téléphone (Mobile Money)
                </label>
                <input
                  type="tel"
                  value={phone}
                  onChange={(e) => setPhone(e.target.value)}
                  placeholder="+237 6XX XXX XXX"
                  className="w-full rounded-lg border border-slate-200 px-3 py-2.5 text-sm focus:border-[#6D28D9] focus:outline-none"
                />
              </div>
              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">Pays</label>
                <select
                  value={country}
                  onChange={(e) => setCountry(e.target.value)}
                  className="w-full rounded-lg border border-slate-200 px-3 py-2.5 text-sm bg-white focus:border-[#6D28D9] focus:outline-none"
                >
                  <option value="CM">Cameroun</option>
                  <option value="CI">Côte d'Ivoire</option>
                  <option value="SN">Sénégal</option>
                  <option value="GA">Gabon</option>
                  <option value="FR">France</option>
                  <option value="BE">Belgique</option>
                  <option value="CA">Canada</option>
                  <option value="OTHER">International</option>
                </select>
              </div>
              <button
                type="submit"
                disabled={actionBusy}
                className="rounded-lg bg-[#6D28D9] px-5 py-2.5 text-sm font-semibold text-white hover:bg-[#5B21B6] cursor-pointer"
              >
                Enregistrer les modifications
              </button>
            </form>
          )}
        </div>
      )}
    </main>
  );
}
