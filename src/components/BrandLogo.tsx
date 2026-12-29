import { useId } from 'react';

interface BrandLogoProps {
  variant?: 'dark' | 'light';
}

export function BrandLogo({ variant = 'light' }: BrandLogoProps) {
  const gradId = useId();
  const textColor = variant === 'dark' ? 'text-white' : 'text-[#0B1120]';

  return (
    <span className="inline-flex items-center gap-2.5 whitespace-nowrap shrink-0">
      <svg
        width="32"
        height="32"
        viewBox="0 0 36 36"
        fill="none"
        xmlns="http://www.w3.org/2000/svg"
        aria-hidden="true"
        className="shrink-0"
      >
        <defs>
          <linearGradient id={`${gradId}-bg`} x1="2" y1="2" x2="34" y2="34" gradientUnits="userSpaceOnUse">
            <stop offset="0%" stopColor={variant === 'dark' ? '#7C3AED' : '#0B1120'} />
            <stop offset="100%" stopColor={variant === 'dark' ? '#4C1D95' : '#1E1B4B'} />
          </linearGradient>
          <linearGradient id={`${gradId}-accent`} x1="10" y1="8" x2="26" y2="28" gradientUnits="userSpaceOnUse">
            <stop offset="0%" stopColor="#FFFFFF" />
            <stop offset="100%" stopColor={variant === 'dark' ? '#DDD6FE' : '#A78BFA'} />
          </linearGradient>
        </defs>
        <rect x="1" y="1" width="34" height="34" rx="9" fill={`url(#${gradId}-bg)`} />
        <rect
          x="1.5"
          y="1.5"
          width="33"
          height="33"
          rx="8.5"
          stroke={variant === 'dark' ? 'rgba(255,255,255,0.22)' : 'rgba(139,92,246,0.35)'}
          strokeWidth="1"
        />
        {/* Architectural faceted D + upward growth chevron */}
        <path
          d="M11 10.5H18.2C22.4 10.5 25.5 13.5 25.5 18C25.5 22.5 22.4 25.5 18.2 25.5H11V10.5Z"
          stroke="#FFFFFF"
          strokeWidth="2.1"
          strokeLinejoin="round"
        />
        <path
          d="M15.2 21.2L19.8 16.6M19.8 16.6H16.2M19.8 16.6V20.2"
          stroke={`url(#${gradId}-accent)`}
          strokeWidth="2"
          strokeLinecap="round"
          strokeLinejoin="round"
        />
      </svg>
      <span className={`font-display text-[15px] sm:text-base font-bold tracking-tight ${textColor}`}>
        DIGITAL MARKET PRO
      </span>
    </span>
  );
}
