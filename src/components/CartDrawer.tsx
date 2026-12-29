import { useState } from 'react';
import { X, Trash2, ShieldCheck, CheckCircle2, AlertCircle, Smartphone, CreditCard } from 'lucide-react';
import type { CartItem, CurrencyCode, PaymentGatewayConfig } from '../types.ts';
import { formatPrice, formatXaf, getPaymentMethodLabel } from '../lib/format.ts';
import { authFetch } from '../lib/firebase.ts';

interface CartDrawerProps {
  open: boolean;
  items: CartItem[];
  currency: CurrencyCode;
  isSignedIn: boolean;
  gatewayConfig: PaymentGatewayConfig | null;
  onClose: () => void;
  onRemoveItem: (productId: number) => void;
  onUpdateQty: (productId: number, qty: number) => void;
  onClearCart: () => void;
  onRequestAuth: () => void;
  onOrderConfirmed: () => void;
}

interface PendingOrderState {
  orderNumber: string;
  totalXaf: number;
  method: string;
  mode: 'gateway' | 'sandbox' | 'free';
  checkoutUrl?: string;
  message: string;
}

export function CartDrawer({
  open,
  items,
  currency,
  isSignedIn,
  gatewayConfig,
  onClose,
  onRemoveItem,
  onUpdateQty,
  onClearCart,
  onRequestAuth,
  onOrderConfirmed,
}: CartDrawerProps) {
  const [paymentMethod, setPaymentMethod] = useState<'mtn_momo' | 'orange_money' | 'visa' | 'mastercard'>('mtn_momo');
  const [customerPhone, setCustomerPhone] = useState('');
  const [customerName, setCustomerName] = useState('');
  const [promoInput, setPromoInput] = useState('');
  const [promoApplied, setPromoApplied] = useState<{ code: string; discountXaf: number; message: string } | null>(null);
  const [promoErr, setPromoErr] = useState('');
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');
  const [pendingOrder, setPendingOrder] = useState<PendingOrderState | null>(null);
  const [confirmMessage, setConfirmMessage] = useState('');

  if (!open) return null;

  const subtotalXaf = items.reduce((sum, i) => sum + i.product.priceXaf * i.quantity, 0);
  const discountXaf = promoApplied ? Math.min(subtotalXaf, promoApplied.discountXaf) : 0;
  const totalXaf = Math.max(0, subtotalXaf - discountXaf);

  async function handleApplyPromo() {
    setPromoErr('');
    if (!promoInput.trim()) return;
    try {
      const res = await fetch('/api/promo/validate', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ code: promoInput.trim(), subtotalXaf }),
      });
      const data = await res.json();
      if (!data.valid) {
        setPromoApplied(null);
        setPromoErr(data.message || 'Code invalide.');
      } else {
        setPromoApplied({
          code: data.code,
          discountXaf: data.discountXaf,
          message: data.message,
        });
      }
    } catch {
      setPromoErr('Erreur lors de la vérification du code.');
    }
  }

  async function handleCheckout() {
    setError('');
    if (!isSignedIn) {
      onRequestAuth();
      return;
    }
    if (items.length === 0) return;
    if ((paymentMethod === 'mtn_momo' || paymentMethod === 'orange_money') && totalXaf > 0 && customerPhone.trim().length < 8) {
      setError('Veuillez indiquer votre numéro MTN Mobile Money ou Orange Money.');
      return;
    }

    setLoading(true);
    try {
      const res = await authFetch('/api/orders', {
        method: 'POST',
        body: JSON.stringify({
          items: items.map((i) => ({ productId: i.product.id, quantity: i.quantity })),
          paymentMethod,
          customerPhone: customerPhone.trim(),
          customerName: customerName.trim(),
          promoCode: promoApplied?.code || '',
        }),
      });
      const data = await res.json();
      if (!res.ok) {
        setError(data.error || 'Impossible de créer la commande.');
        return;
      }

      if (data.payment?.mode === 'free') {
        setConfirmMessage(data.payment.message);
        onClearCart();
        onOrderConfirmed();
        return;
      }

      setPendingOrder({
        orderNumber: data.order.orderNumber,
        totalXaf: data.order.totalXaf,
        method: paymentMethod,
        mode: data.payment?.mode === 'gateway' ? 'gateway' : 'sandbox',
        checkoutUrl: data.payment?.checkoutUrl,
        message: data.payment?.message || '',
      });
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Erreur lors de la commande.');
    } finally {
      setLoading(false);
    }
  }

  async function handleVerifyServer() {
    if (!pendingOrder) return;
    setLoading(true);
    setError('');
    try {
      const res = await authFetch(`/api/orders/${encodeURIComponent(pendingOrder.orderNumber)}/verify`, {
        method: 'POST',
      });
      const data = await res.json();
      if (data.verified) {
        setConfirmMessage(data.message);
        setPendingOrder(null);
        onClearCart();
        onOrderConfirmed();
      } else {
        setError(data.message || 'Paiement non encore confirmé par la passerelle.');
      }
    } catch {
      setError('Impossible de vérifier la transaction pour le moment.');
    } finally {
      setLoading(false);
    }
  }

  async function handleSandboxOutcome(outcome: 'paid' | 'failed') {
    if (!pendingOrder) return;
    setLoading(true);
    setError('');
    try {
      const res = await authFetch(
        `/api/orders/${encodeURIComponent(pendingOrder.orderNumber)}/sandbox-confirm`,
        {
          method: 'POST',
          body: JSON.stringify({ outcome }),
        },
      );
      const data = await res.json();
      if (!res.ok) {
        setError(data.error || 'Erreur lors de la validation de test.');
        return;
      }
      if (outcome === 'paid') {
        setConfirmMessage(data.message);
        setPendingOrder(null);
        onClearCart();
        onOrderConfirmed();
      } else {
        setError(data.message);
        setPendingOrder(null);
      }
    } catch {
      setError('Erreur réseau.');
    } finally {
      setLoading(false);
    }
  }

  return (
    <div className="fixed inset-0 z-50 flex justify-end bg-[#0B1120]/60 backdrop-blur-xs" role="dialog" aria-modal="true" aria-label="Panier et commande">
      <div className="flex h-full w-full max-w-md flex-col bg-white border-l border-slate-200">
        <div className="flex items-center justify-between px-6 py-4 border-b border-slate-200">
          <h2 className="font-display text-lg font-bold text-[#0B1120]">
            Panier ({items.reduce((s, i) => s + i.quantity, 0)})
          </h2>
          <button
            type="button"
            onClick={() => {
              setConfirmMessage('');
              setError('');
              onClose();
            }}
            aria-label="Fermer le panier"
            className="inline-flex h-9 w-9 items-center justify-center rounded-full text-slate-500 hover:bg-slate-100 cursor-pointer"
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        <div className="flex-1 overflow-y-auto p-6 space-y-5">
          {confirmMessage && (
            <div className="rounded-xl bg-emerald-50 border border-emerald-200 p-4 text-sm text-emerald-900">
              <div className="flex items-start gap-2.5">
                <CheckCircle2 className="h-5 w-5 text-emerald-600 shrink-0 mt-0.5" />
                <div>
                  <p className="font-semibold">Commande confirmée</p>
                  <p className="mt-1 text-xs leading-relaxed">{confirmMessage}</p>
                </div>
              </div>
            </div>
          )}

          {pendingOrder && (
            <div className="rounded-xl bg-[#0B1120] p-5 text-white space-y-4">
              <div className="flex items-start justify-between gap-2">
                <div>
                  <p className="text-xs text-violet-300 font-medium">Commande créée</p>
                  <p className="font-mono text-base font-semibold mt-0.5">{pendingOrder.orderNumber}</p>
                </div>
                <span className="font-mono text-sm font-semibold tabular-nums">
                  {formatXaf(pendingOrder.totalXaf)}
                </span>
              </div>

              <p className="text-xs text-slate-300 leading-relaxed">{pendingOrder.message}</p>

              {pendingOrder.checkoutUrl ? (
                <div className="space-y-2.5">
                  <a
                    href={pendingOrder.checkoutUrl}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="flex w-full items-center justify-center rounded-lg bg-[#6D28D9] px-4 py-2.5 text-sm font-semibold text-white hover:bg-[#5B21B6] transition-colors"
                  >
                    Ouvrir la page de paiement sécurisée
                  </a>
                  <button
                    type="button"
                    onClick={handleVerifyServer}
                    disabled={loading}
                    className="w-full rounded-lg border border-white/25 px-4 py-2.5 text-xs font-semibold text-white hover:bg-white/10 transition-colors cursor-pointer"
                  >
                    {loading ? 'Vérification...' : 'Vérifier la confirmation côté serveur'}
                  </button>
                </div>
              ) : (
                <div className="space-y-2.5 pt-2 border-t border-white/15">
                  <div className="flex items-start gap-2 text-xs text-amber-200">
                    <AlertCircle className="h-4 w-4 shrink-0 mt-0.5" />
                    <span>
                      Passerelle {gatewayConfig?.provider?.toUpperCase() || 'FLUTTERWAVE'} non configurée.
                      Testez le webhook signé en mode bac à sable (aucun argent réel débité) :
                    </span>
                  </div>
                  <div className="grid grid-cols-2 gap-2">
                    <button
                      type="button"
                      onClick={() => handleSandboxOutcome('paid')}
                      disabled={loading}
                      className="rounded-lg bg-[#6D28D9] px-3 py-2.5 text-xs font-semibold text-white hover:bg-[#5B21B6] cursor-pointer disabled:opacity-50"
                    >
                      Simuler succès webhook
                    </button>
                    <button
                      type="button"
                      onClick={() => handleSandboxOutcome('failed')}
                      disabled={loading}
                      className="rounded-lg border border-white/25 px-3 py-2.5 text-xs font-semibold text-white hover:bg-white/10 cursor-pointer disabled:opacity-50"
                    >
                      Simuler échec
                    </button>
                  </div>
                </div>
              )}
            </div>
          )}

          {items.length === 0 && !pendingOrder && !confirmMessage ? (
            <div className="py-12 text-center">
              <p className="text-sm font-medium text-[#0B1120]">Votre panier est vide.</p>
              <p className="text-xs text-slate-500 mt-1">
                Ajoutez des formations, ebooks, templates ou services digitaux pour commander.
              </p>
            </div>
          ) : null}

          {!pendingOrder && items.length > 0 && (
            <>
              <div className="divide-y divide-slate-100">
                {items.map(({ product, quantity }) => (
                  <div key={product.id} className="flex gap-3 py-3.5">
                    <div className="flex-1 min-w-0">
                      <p className="text-sm font-semibold text-[#0B1120] truncate">{product.title}</p>
                      <p className="text-xs text-slate-500 mt-0.5">{product.categoryName}</p>
                      <div className="mt-2 flex items-center gap-3">
                        <div className="inline-flex items-center border border-slate-200 rounded-md">
                          <button
                            type="button"
                            onClick={() => onUpdateQty(product.id, Math.max(1, quantity - 1))}
                            className="px-2.5 py-1 text-xs font-semibold hover:bg-slate-50 cursor-pointer"
                          >
                            -
                          </button>
                          <span className="px-2 text-xs font-mono tabular-nums">{quantity}</span>
                          <button
                            type="button"
                            onClick={() => onUpdateQty(product.id, quantity + 1)}
                            className="px-2.5 py-1 text-xs font-semibold hover:bg-slate-50 cursor-pointer"
                          >
                            +
                          </button>
                        </div>
                        <span className="font-mono text-xs font-semibold text-[#0B1120] tabular-nums">
                          {formatPrice(product.priceXaf * quantity, product.priceEurCents * quantity, currency)}
                        </span>
                      </div>
                    </div>
                    <button
                      type="button"
                      onClick={() => onRemoveItem(product.id)}
                      aria-label={`Retirer ${product.title}`}
                      className="text-slate-400 hover:text-rose-600 p-1 cursor-pointer self-start"
                    >
                      <Trash2 className="h-4 w-4" />
                    </button>
                  </div>
                ))}
              </div>

              {totalXaf > 0 && (
                <>
                  <div className="pt-4 border-t border-slate-200 space-y-2">
                    <label className="text-xs font-semibold text-[#0B1120]">Code promotionnel</label>
                    <div className="flex gap-2">
                      <input
                        type="text"
                        value={promoInput}
                        onChange={(e) => setPromoInput(e.target.value)}
                        placeholder="Ex. BIENVENUE10"
                        className="flex-1 rounded-lg border border-slate-200 px-3 py-2 text-sm uppercase focus:border-[#6D28D9] focus:outline-none"
                      />
                      <button
                        type="button"
                        onClick={handleApplyPromo}
                        className="rounded-lg bg-slate-100 px-3.5 py-2 text-xs font-semibold text-[#0B1120] hover:bg-slate-200 cursor-pointer"
                      >
                        Appliquer
                      </button>
                    </div>
                    {promoApplied && <p className="text-xs text-emerald-700 font-medium">{promoApplied.message}</p>}
                    {promoErr && <p className="text-xs text-rose-700">{promoErr}</p>}
                  </div>

                  <div className="pt-4 border-t border-slate-200 space-y-3">
                    <label className="text-xs font-semibold text-[#0B1120] block">Moyen de paiement</label>
                    <div className="grid grid-cols-2 gap-2">
                      {(['mtn_momo', 'orange_money', 'visa', 'mastercard'] as const).map((method) => {
                        const active = paymentMethod === method;
                        const isMobile = method === 'mtn_momo' || method === 'orange_money';
                        return (
                          <button
                            key={method}
                            type="button"
                            onClick={() => setPaymentMethod(method)}
                            className={`flex items-center gap-2 rounded-lg border px-3 py-2.5 text-left text-xs font-semibold transition-colors cursor-pointer ${
                              active
                                ? 'border-[#6D28D9] bg-violet-50 text-[#0B1120]'
                                : 'border-slate-200 text-slate-600 hover:border-slate-300'
                            }`}
                          >
                            {isMobile ? (
                              <Smartphone className="h-3.5 w-3.5 text-[#6D28D9] shrink-0" />
                            ) : (
                              <CreditCard className="h-3.5 w-3.5 text-[#6D28D9] shrink-0" />
                            )}
                            <span className="truncate">{getPaymentMethodLabel(method)}</span>
                          </button>
                        );
                      })}
                    </div>

                    <div className="grid grid-cols-1 gap-2.5 pt-1">
                      <input
                        type="text"
                        value={customerName}
                        onChange={(e) => setCustomerName(e.target.value)}
                        placeholder="Votre nom complet"
                        className="w-full rounded-lg border border-slate-200 px-3 py-2 text-sm focus:border-[#6D28D9] focus:outline-none"
                      />
                      <input
                        type="tel"
                        value={customerPhone}
                        onChange={(e) => setCustomerPhone(e.target.value)}
                        placeholder="Téléphone (ex. +237 6XX XXX XXX)"
                        className="w-full rounded-lg border border-slate-200 px-3 py-2 text-sm focus:border-[#6D28D9] focus:outline-none"
                      />
                    </div>
                  </div>
                </>
              )}
            </>
          )}

          {error && (
            <p className="rounded-lg bg-rose-50 border border-rose-200 p-3 text-xs text-rose-800">
              {error}
            </p>
          )}
        </div>

        {!pendingOrder && items.length > 0 && (
          <div className="border-t border-slate-200 bg-slate-50 px-6 py-5 space-y-3">
            <div className="space-y-1.5 text-sm">
              <div className="flex justify-between text-slate-600">
                <span>Sous-total</span>
                <span className="font-mono tabular-nums">{formatXaf(subtotalXaf)}</span>
              </div>
              {discountXaf > 0 && (
                <div className="flex justify-between text-emerald-700">
                  <span>Réduction ({promoApplied?.code})</span>
                  <span className="font-mono tabular-nums">- {formatXaf(discountXaf)}</span>
                </div>
              )}
              <div className="flex justify-between font-bold text-[#0B1120] pt-1.5 border-t border-slate-200">
                <span>Total à régler</span>
                <span className="font-mono tabular-nums">{formatXaf(totalXaf)}</span>
              </div>
            </div>

            <button
              type="button"
              onClick={handleCheckout}
              disabled={loading}
              className="w-full rounded-lg bg-[#6D28D9] px-5 py-3 text-sm font-semibold text-white hover:bg-[#5B21B6] transition-colors min-h-[44px] cursor-pointer disabled:opacity-50"
            >
              {loading
                ? 'Initialisation sécurisée...'
                : !isSignedIn
                  ? 'Se connecter pour commander'
                  : totalXaf === 0
                    ? 'Confirmer l\'accès gratuit'
                    : `Payer ${formatXaf(totalXaf)}`}
            </button>

            <p className="flex items-center justify-center gap-1.5 text-[11px] text-slate-500 text-center">
              <ShieldCheck className="h-3.5 w-3.5 text-[#6D28D9] shrink-0" />
              <span>Transaction vérifiée par le serveur avant livraison du fichier.</span>
            </p>
          </div>
        )}
      </div>
    </div>
  );
}
