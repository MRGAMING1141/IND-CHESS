import { useId } from 'react';

interface IconProps {
  size?: number;
  className?: string;
}

export function CoinIcon({ size = 18, className = '' }: IconProps) {
  const uid = useId().replace(/:/g, '');
  const rimGrad = `coin-rim-${uid}`;
  const faceGrad = `coin-face-${uid}`;
  const sheenGrad = `coin-sheen-${uid}`;

  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 24 24"
      className={`shrink-0 drop-shadow-[0_1px_1px_rgba(0,0,0,0.28)] ${className}`}
      aria-hidden="true"
    >
      <defs>
        <linearGradient id={rimGrad} x1="0%" y1="0%" x2="100%" y2="100%">
          <stop offset="0%" stopColor="#FFF099" />
          <stop offset="45%" stopColor="#E8B400" />
          <stop offset="100%" stopColor="#8C5E00" />
        </linearGradient>
        <radialGradient id={faceGrad} cx="38%" cy="32%" r="68%">
          <stop offset="0%" stopColor="#FFF6B3" />
          <stop offset="42%" stopColor="#FACC15" />
          <stop offset="85%" stopColor="#D99B00" />
          <stop offset="100%" stopColor="#A16207" />
        </radialGradient>
        <linearGradient id={sheenGrad} x1="10%" y1="10%" x2="80%" y2="85%">
          <stop offset="0%" stopColor="#FFFFFF" stopOpacity="0.65" />
          <stop offset="55%" stopColor="#FFFFFF" stopOpacity="0" />
        </linearGradient>
      </defs>
      <circle cx="12" cy="12" r="10.2" fill={`url(#${rimGrad})`} stroke="#784B00" strokeWidth="0.9" />
      <circle cx="12" cy="12" r="8.1" fill={`url(#${faceGrad})`} stroke="#B47800" strokeWidth="0.7" />
      <circle cx="12" cy="12" r="6.4" fill="none" stroke="#FFF3B0" strokeOpacity="0.5" strokeWidth="0.6" />
      {/* Crown / Star Mint Emblem */}
      <path
        d="M8.1 14.8h7.8l.8-4.7-2.6 1.8-2.1-3-2.1 3-2.6-1.8.8 4.7zm0 1.4h7.8"
        fill="#854D0E"
        fillOpacity="0.88"
        stroke="#713F12"
        strokeWidth="0.8"
        strokeLinejoin="round"
        strokeLinecap="round"
      />
      <path d="M5.4 8.4A8.2 8.2 0 0 1 16.5 4.9" fill="none" stroke={`url(#${sheenGrad})`} strokeWidth="1.6" strokeLinecap="round" />
    </svg>
  );
}

export function GemIcon({ size = 18, className = '' }: IconProps) {
  const uid = useId().replace(/:/g, '');
  const topGrad = `gem-top-${uid}`;
  const bodyGrad = `gem-body-${uid}`;
  const facetGrad = `gem-facet-${uid}`;

  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 24 24"
      className={`shrink-0 drop-shadow-[0_1px_2px_rgba(2,132,199,0.35)] ${className}`}
      aria-hidden="true"
    >
      <defs>
        <linearGradient id={topGrad} x1="0%" y1="0%" x2="100%" y2="100%">
          <stop offset="0%" stopColor="#E0F2FE" />
          <stop offset="55%" stopColor="#7DD3FC" />
          <stop offset="100%" stopColor="#0EA5E9" />
        </linearGradient>
        <linearGradient id={bodyGrad} x1="20%" y1="0%" x2="80%" y2="100%">
          <stop offset="0%" stopColor="#38BDF8" />
          <stop offset="55%" stopColor="#0284C7" />
          <stop offset="100%" stopColor="#0369A1" />
        </linearGradient>
        <linearGradient id={facetGrad} x1="0%" y1="0%" x2="100%" y2="100%">
          <stop offset="0%" stopColor="#BAE6FD" stopOpacity="0.85" />
          <stop offset="100%" stopColor="#0EA5E9" stopOpacity="0.25" />
        </linearGradient>
      </defs>
      {/* Outer diamond silhouette */}
      <polygon
        points="6.2,3.2 17.8,3.2 22.2,9.2 12,21.4 1.8,9.2"
        fill={`url(#${bodyGrad})`}
        stroke="#0369A1"
        strokeWidth="1.05"
        strokeLinejoin="round"
      />
      {/* Crown table & side bevels */}
      <polygon points="6.2,3.2 17.8,3.2 15.2,9.2 8.8,9.2" fill={`url(#${topGrad})`} />
      <polygon points="6.2,3.2 8.8,9.2 1.8,9.2" fill="#BAE6FD" fillOpacity="0.72" />
      <polygon points="17.8,3.2 22.2,9.2 15.2,9.2" fill="#38BDF8" fillOpacity="0.82" />
      {/* Pavilion facets */}
      <polygon points="8.8,9.2 15.2,9.2 12,21.4" fill={`url(#${facetGrad})`} />
      <polygon points="1.8,9.2 8.8,9.2 12,21.4" fill="#0284C7" fillOpacity="0.55" />
      <polygon points="15.2,9.2 22.2,9.2 12,21.4" fill="#075985" fillOpacity="0.45" />
      {/* Crisp facet lines & sparkle */}
      <polyline
        points="1.8,9.2 22.2,9.2"
        fill="none"
        stroke="#E0F2FE"
        strokeOpacity="0.65"
        strokeWidth="0.75"
      />
      <circle cx="8.2" cy="5.8" r="1.05" fill="#FFFFFF" fillOpacity="0.88" />
    </svg>
  );
}

export function ExpIcon({ size = 16, className = '' }: IconProps) {
  const uid = useId().replace(/:/g, '');
  const starGrad = `exp-star-${uid}`;

  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 24 24"
      className={`shrink-0 drop-shadow-[0_1px_1px_rgba(16,185,129,0.28)] ${className}`}
      aria-hidden="true"
    >
      <defs>
        <linearGradient id={starGrad} x1="0%" y1="0%" x2="100%" y2="100%">
          <stop offset="0%" stopColor="#6EE7B7" />
          <stop offset="50%" stopColor="#10B981" />
          <stop offset="100%" stopColor="#047857" />
        </linearGradient>
      </defs>
      <polygon
        points="12,2.2 14.9,8.3 21.6,9.2 16.7,13.9 17.9,20.6 12,17.4 6.1,20.6 7.3,13.9 2.4,9.2 9.1,8.3"
        fill={`url(#${starGrad})`}
        stroke="#065F46"
        strokeWidth="1.05"
        strokeLinejoin="round"
      />
      <polygon
        points="12,4.4 13.7,8.8 18.2,9.5 15,12.6 15.8,17.1 12,14.9"
        fill="#A7F3D0"
        fillOpacity="0.35"
      />
    </svg>
  );
}
