import { useEffect, useState, type FormEvent } from 'react';
import { X, ShoppingBag, Share2, Star, ShieldCheck, FileText, Layers } from 'lucide-react';
import type { CurrencyCode, Product, ReviewItem } from '../types.ts';
import { formatDateFr, formatPrice, getShareUrls } from '../lib/format.ts';
import { authFetch } from '../lib/firebase.ts';

interface ProductModalProps {
  product: Product | null;
  currency: CurrencyCode;
  isSignedIn: boolean;
  onClose: () => void;
  onAddToCart: (product: Product) => void;
  onRequestAuth: () => void;
}

export function ProductModal({
  product,
  currency,
  isSignedIn,
  onClose,
  onAddToCart,
  onRequestAuth,
}: ProductModalProps) {
  const [reviews, setReviews] = useState<ReviewItem[]>([]);
  const [avgRating, setAvgRating] = useState<number | null>(null);
  const [loadingReviews, setLoadingReviews] = useState(false);
  const [imgError, setImgError] = useState(false);

  const [rating, setRating] = useState(5);
  const [comment, setComment] = useState('');
  const [reviewMsg, setReviewMsg] = useState<{ type: 'ok' | 'err'; text: string } | null>(null);
  const [submittingReview, setSubmittingReview] = useState(false);
  const [copied, setCopied] = useState(false);

  useEffect(() => {
    if (!product) return;
    setImgError(false);
    setReviewMsg(null);
    setLoadingReviews(true);
    fetch(`/api/products/${encodeURIComponent(product.slug)}`)
      .then((r) => r.json())
      .then((data) => {
        setReviews(Array.isArray(data.reviews) ? data.reviews : []);
        setAvgRating(typeof data.averageRating === 'number' ? data.averageRating : null);
      })
      .catch(() => {
        setReviews([]);
        setAvgRating(null);
      })
      .finally(() => setLoadingReviews(false));
  }, [product]);

  if (!product) return null;

  const shareUrl = `${window.location.origin}/?product=${encodeURIComponent(product.slug)}`;
  const shareLinks = getShareUrls(product.title, shareUrl);

  async function handleSubmitReview(e: FormEvent) {
    e.preventDefault();
    if (!product) return;
    if (!isSignedIn) {
      onRequestAuth();
      return;
    }
    setSubmittingReview(true);
    setReviewMsg(null);
    try {
      const res = await authFetch('/api/reviews', {
        method: 'POST',
        body: JSON.stringify({ productId: product.id, rating, comment }),
      });
      const data = await res.json();
      if (!res.ok) {
        setReviewMsg({ type: 'err', text: data.error || 'Impossible de publier votre avis.' });
      } else {
        setReviewMsg({ type: 'ok', text: 'Merci ! Votre avis vérifié est publié.' });
        setComment('');
        const refresh = await fetch(`/api/products/${encodeURIComponent(product.slug)}`).then((r) =>
          r.json(),
        );
        setReviews(Array.isArray(refresh.reviews) ? refresh.reviews : []);
        setAvgRating(typeof refresh.averageRating === 'number' ? refresh.averageRating : null);
      }
    } catch {
      setReviewMsg({ type: 'err', text: 'Erreur réseau lors de la publication.' });
    } finally {
      setSubmittingReview(false);
    }
  }

  async function handleCopyShareLink() {
    try {
      await navigator.clipboard.writeText(shareUrl);
      setCopied(true);
      setTimeout(() => setCopied(false), 2000);
    } catch {
      setCopied(false);
    }
  }

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-[#0B1120]/70 p-4 backdrop-blur-xs"
      role="dialog"
      aria-modal="true"
      aria-label={product.title}
    >
      <div className="relative flex max-h-[90vh] w-full max-w-4xl flex-col overflow-hidden rounded-2xl bg-white border border-slate-200">
        <button
          type="button"
          onClick={onClose}
          aria-label="Fermer"
          className="absolute right-4 top-4 z-10 inline-flex h-10 w-10 items-center justify-center rounded-full bg-white/95 text-[#0B1120] border border-slate-200 hover:bg-slate-100 transition-colors cursor-pointer"
        >
          <X className="h-5 w-5" />
        </button>

        <div className="overflow-y-auto">
          <div className="grid grid-cols-1 md:grid-cols-2 items-stretch">
            <div className="bg-[#131B31] aspect-[4/3] md:aspect-auto md:min-h-[340px]">
              {!imgError && product.imageUrl ? (
                <img
                  src={product.imageUrl}
                  alt={product.title}
                  referrerPolicy="no-referrer"
                  onError={() => setImgError(true)}
                  className="h-full w-full object-cover"
                />
              ) : (
                <div className="flex h-full w-full flex-col items-center justify-center bg-gradient-to-br from-[#0B1120] to-[#2E1065] text-white/80 p-8">
                  <Layers className="h-10 w-10 mb-3 text-violet-300" />
                  <p className="text-sm text-center">{product.title}</p>
                </div>
              )}
            </div>

            <div className="flex flex-col p-6 sm:p-8">
              <div className="flex items-center gap-2 text-xs text-slate-500 mb-2">
                <span>{product.categoryName}</span>
                <span aria-hidden="true">·</span>
                <span>{product.productType === 'service' ? 'Service digital' : 'Téléchargement sécurisé'}</span>
              </div>

              <h2 className="font-display text-2xl font-bold text-[#0B1120] leading-tight">
                {product.title}
              </h2>

              <div className="mt-4 flex items-baseline gap-3">
                <span className="font-mono text-2xl font-semibold text-[#0B1120] tabular-nums">
                  {formatPrice(product.priceXaf, product.priceEurCents, currency)}
                </span>
                {product.compareAtPriceXaf && product.compareAtPriceXaf > product.priceXaf && (
                  <span className="font-mono text-sm text-slate-400 line-through tabular-nums">
                    {formatPrice(product.compareAtPriceXaf, 0, currency)}
                  </span>
                )}
              </div>

              <p className="mt-4 text-sm text-slate-600 leading-relaxed whitespace-pre-line">
                {product.description}
              </p>

              <div className="mt-5 space-y-2 text-xs text-slate-600 border-t border-slate-100 pt-4">
                {product.fileSizeLabel && (
                  <div className="flex items-center gap-2">
                    <FileText className="h-4 w-4 text-[#6D28D9]" />
                    <span>{product.fileSizeLabel}</span>
                  </div>
                )}
                <div className="flex items-center gap-2">
                  <ShieldCheck className="h-4 w-4 text-[#6D28D9]" />
                  <span>Paiement vérifié côté serveur (MTN MoMo, Orange Money, Visa, Mastercard)</span>
                </div>
              </div>

              <div className="mt-6 flex flex-wrap gap-3">
                <button
                  type="button"
                  onClick={() => {
                    onAddToCart(product);
                    onClose();
                  }}
                  className="inline-flex flex-1 items-center justify-center gap-2 rounded-lg bg-[#6D28D9] px-5 py-3 text-sm font-semibold text-white hover:bg-[#5B21B6] transition-colors min-h-[44px] whitespace-nowrap cursor-pointer"
                >
                  <ShoppingBag className="h-4 w-4" />
                  <span>{product.priceXaf === 0 ? 'Ajouter gratuitement' : 'Ajouter au panier'}</span>
                </button>
              </div>

              <div className="mt-5 flex flex-wrap items-center gap-3 pt-4 border-t border-slate-100 text-xs">
                <span className="inline-flex items-center gap-1.5 text-slate-500">
                  <Share2 className="h-3.5 w-3.5" />
                  Partager :
                </span>
                <a
                  href={shareLinks.whatsapp}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="font-medium text-slate-700 hover:text-[#6D28D9] underline underline-offset-4"
                >
                  WhatsApp
                </a>
                <a
                  href={shareLinks.facebook}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="font-medium text-slate-700 hover:text-[#6D28D9] underline underline-offset-4"
                >
                  Facebook
                </a>
                <a
                  href={shareLinks.tiktok}
                  target="_blank"
                  rel="noopener noreferrer"
                  onClick={handleCopyShareLink}
                  className="font-medium text-slate-700 hover:text-[#6D28D9] underline underline-offset-4"
                >
                  TikTok
                </a>
                <button
                  type="button"
                  onClick={handleCopyShareLink}
                  className="font-medium text-[#6D28D9] hover:text-[#5B21B6] cursor-pointer"
                >
                  {copied ? 'Lien copié' : 'Copier le lien'}
                </button>
              </div>
            </div>
          </div>

          <section className="border-t border-slate-200 bg-slate-50/60 p-6 sm:p-8">
            <div className="flex items-center justify-between gap-4 mb-5">
              <div>
                <h3 className="font-display text-lg font-semibold text-[#0B1120]">
                  Avis clients vérifiés
                </h3>
                <p className="text-xs text-slate-500 mt-0.5">
                  Seuls les acheteurs disposant d'une commande payée peuvent laisser un avis.
                </p>
              </div>
              {avgRating !== null && (
                <div className="inline-flex items-center gap-1.5 font-mono text-sm font-semibold text-[#0B1120] tabular-nums">
                  <Star className="h-4 w-4 fill-amber-400 text-amber-400" />
                  <span>{avgRating} / 5</span>
                  <span className="text-xs font-normal text-slate-500">({reviews.length})</span>
                </div>
              )}
            </div>

            {loadingReviews ? (
              <p className="text-sm text-slate-500">Chargement des avis...</p>
            ) : reviews.length === 0 ? (
              <p className="text-sm text-slate-500">
                Aucun avis vérifié pour le moment. Soyez le premier acheteur à partager votre retour.
              </p>
            ) : (
              <div className="space-y-4 mb-6">
                {reviews.map((rev) => (
                  <div key={rev.id} className="bg-white border border-slate-200 rounded-lg p-4">
                    <div className="flex items-center justify-between gap-2 mb-1.5">
                      <span className="text-sm font-semibold text-[#0B1120]">
                        {rev.authorName || 'Client vérifié'}
                      </span>
                      <span className="text-xs text-slate-500">{formatDateFr(rev.createdAt)}</span>
                    </div>
                    <div className="flex items-center gap-1 mb-2">
                      {Array.from({ length: 5 }).map((_, i) => (
                        <Star
                          key={i}
                          className={`h-3.5 w-3.5 ${
                            i < rev.rating ? 'fill-amber-400 text-amber-400' : 'text-slate-200'
                          }`}
                        />
                      ))}
                      <span className="ml-2 text-xs text-[#6D28D9] font-medium">Achat vérifié</span>
                    </div>
                    <p className="text-sm text-slate-700 leading-relaxed">{rev.comment}</p>
                  </div>
                ))}
              </div>
            )}

            <form onSubmit={handleSubmitReview} className="bg-white border border-slate-200 rounded-lg p-4 space-y-3">
              <div className="flex items-center justify-between">
                <label className="text-sm font-semibold text-[#0B1120]">Laisser un avis</label>
                <div className="flex items-center gap-1">
                  {[1, 2, 3, 4, 5].map((num) => (
                    <button
                      key={num}
                      type="button"
                      onClick={() => setRating(num)}
                      aria-label={`${num} étoiles`}
                      className="p-1 cursor-pointer"
                    >
                      <Star
                        className={`h-4 w-4 ${
                          num <= rating ? 'fill-amber-400 text-amber-400' : 'text-slate-300'
                        }`}
                      />
                    </button>
                  ))}
                </div>
              </div>
              <textarea
                value={comment}
                onChange={(e) => setComment(e.target.value)}
                rows={2}
                required
                placeholder="Votre retour d'expérience après achat..."
                className="w-full rounded-lg border border-slate-200 px-3 py-2 text-sm text-[#0B1120] focus:border-[#6D28D9] focus:outline-none"
              />
              {reviewMsg && (
                <p
                  className={`text-xs font-medium ${
                    reviewMsg.type === 'ok' ? 'text-emerald-700' : 'text-rose-700'
                  }`}
                >
                  {reviewMsg.text}
                </p>
              )}
              <button
                type="submit"
                disabled={submittingReview}
                className="inline-flex items-center justify-center rounded-lg bg-[#0B1120] px-4 py-2 text-xs font-semibold text-white hover:bg-[#6D28D9] transition-colors disabled:opacity-50 cursor-pointer"
              >
                {submittingReview ? 'Envoi...' : 'Publier mon avis vérifié'}
              </button>
            </form>
          </section>
        </div>
      </div>
    </div>
  );
}
