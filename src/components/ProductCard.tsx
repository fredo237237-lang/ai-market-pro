import { useState } from 'react';
import { ShoppingBag, Layers } from 'lucide-react';
import type { CurrencyCode, Product } from '../types.ts';
import { formatPrice } from '../lib/format.ts';

interface ProductCardProps {
  product: Product;
  currency: CurrencyCode;
  onSelect: (product: Product) => void;
  onAddToCart: (product: Product) => void;
}

export function ProductCard({ product, currency, onSelect, onAddToCart }: ProductCardProps) {
  const [imgError, setImgError] = useState(false);

  return (
    <article className="group flex flex-col bg-white border border-slate-200 rounded-xl overflow-hidden transition-all duration-200 hover:-translate-y-0.5 hover:border-slate-300">
      <button
        type="button"
        onClick={() => onSelect(product)}
        className="relative aspect-[4/3] w-full bg-[#131B31] overflow-hidden text-left focus:outline-none focus-visible:ring-2 focus-visible:ring-[#6D28D9]"
      >
        {!imgError && product.imageUrl ? (
          <img
            src={product.imageUrl}
            alt={product.title}
            referrerPolicy="no-referrer"
            onError={() => setImgError(true)}
            className="h-full w-full object-cover transition-transform duration-300 group-hover:scale-[1.03]"
          />
        ) : (
          <div className="flex h-full w-full flex-col items-center justify-center bg-gradient-to-br from-[#0B1120] to-[#2E1065] p-6 text-white/85">
            <Layers className="h-8 w-8 mb-2 text-violet-300" />
            <span className="text-xs text-center font-medium line-clamp-2">{product.title}</span>
          </div>
        )}
      </button>

      <div className="flex flex-1 flex-col p-5">
        <div className="flex items-center gap-1.5 text-xs text-slate-500 mb-2">
          <span className="truncate">{product.categoryName}</span>
          {product.minSubscriptionTier !== 'none' && (
            <>
              <span aria-hidden="true">·</span>
              <span className="shrink-0 text-[#6D28D9] font-medium">
                {product.minSubscriptionTier === 'BASIC' ? 'Gratuit Basic' : `Inclus ${product.minSubscriptionTier}`}
              </span>
            </>
          )}
        </div>

        <button
          type="button"
          onClick={() => onSelect(product)}
          className="text-left focus:outline-none focus-visible:underline"
        >
          <h3 className="font-display text-[17px] font-semibold leading-snug text-[#0B1120] group-hover:text-[#6D28D9] transition-colors line-clamp-2">
            {product.title}
          </h3>
        </button>

        <p className="mt-2 text-sm text-slate-600 leading-relaxed line-clamp-2 flex-1">
          {product.shortDescription}
        </p>

        <div className="mt-5 pt-4 border-t border-slate-100 flex items-center justify-between gap-3">
          <div className="flex flex-col">
            <span className="font-mono text-[15px] font-semibold text-[#0B1120] tabular-nums">
              {formatPrice(product.priceXaf, product.priceEurCents, currency)}
            </span>
            {product.compareAtPriceXaf && product.compareAtPriceXaf > product.priceXaf && (
              <span className="font-mono text-xs text-slate-400 line-through tabular-nums">
                {formatPrice(product.compareAtPriceXaf, 0, currency)}
              </span>
            )}
          </div>

          <button
            type="button"
            onClick={() => onAddToCart(product)}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold text-white bg-[#0B1120] hover:bg-[#6D28D9] rounded-lg transition-colors whitespace-nowrap shrink-0 min-h-[40px] cursor-pointer"
          >
            <ShoppingBag className="w-3.5 h-3.5" />
            <span>{product.priceXaf === 0 ? 'Obtenir' : 'Ajouter'}</span>
          </button>
        </div>
      </div>
    </article>
  );
}
