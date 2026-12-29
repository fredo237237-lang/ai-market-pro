import type { CurrencyCode } from '../types.ts';

export function formatPrice(priceXaf: number, priceEurCents: number, currency: CurrencyCode): string {
  if (priceXaf === 0) return 'Gratuit';
  if (currency === 'EUR') {
    const eur = priceEurCents > 0 ? priceEurCents / 100 : Math.round((priceXaf / 655.957) * 100) / 100;
    return `${eur.toLocaleString('fr-FR', { minimumFractionDigits: 0, maximumFractionDigits: 2 })} €`;
  }
  return `${priceXaf.toLocaleString('fr-FR')} FCFA`;
}

export function formatXaf(amount: number): string {
  return `${Math.round(amount).toLocaleString('fr-FR')} FCFA`;
}

export function formatDateFr(input: string | Date | null | undefined): string {
  if (!input) return '—';
  const d = typeof input === 'string' ? new Date(input) : input;
  if (Number.isNaN(d.getTime())) return '—';
  return d.toLocaleDateString('fr-FR', {
    day: '2-digit',
    month: 'short',
    year: 'numeric',
  });
}

export function getPaymentMethodLabel(method: string): string {
  switch (method) {
    case 'mtn_momo':
      return 'MTN Mobile Money';
    case 'orange_money':
      return 'Orange Money';
    case 'visa':
      return 'Visa';
    case 'mastercard':
      return 'Mastercard';
    default:
      return method;
  }
}

export function getStatusLabel(status: string): string {
  switch (status) {
    case 'paid':
    case 'confirmed':
      return 'Confirmé';
    case 'pending':
      return 'En attente';
    case 'failed':
      return 'Échoué';
    case 'refunded':
      return 'Remboursé';
    case 'cancelled':
      return 'Annulé';
    case 'active':
      return 'Actif';
    case 'expired':
      return 'Expiré';
    case 'rewarded':
      return 'Récompensé';
    case 'signed_up':
      return 'Inscrit';
    default:
      return status;
  }
}

export function getShareUrls(title: string, url: string) {
  const encodedUrl = encodeURIComponent(url);
  const encodedText = encodeURIComponent(`${title} — DIGITAL MARKET PRO`);
  return {
    whatsapp: `https://wa.me/?text=${encodedText}%20${encodedUrl}`,
    facebook: `https://www.facebook.com/sharer/sharer.php?u=${encodedUrl}`,
    tiktok: `https://www.tiktok.com/`,
  };
}
