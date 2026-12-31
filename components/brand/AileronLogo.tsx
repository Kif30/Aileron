'use client';

import { useId } from 'react';

export function AileronMark({ size = 28, className = '' }: { size?: number; className?: string }) {
  const uid = useId().replace(/:/g, '');
  const wingId = `aileron-wing-${uid}`;
  const bodyId = `aileron-body-${uid}`;
  return (
    <svg width={size} height={size} viewBox="0 0 64 64" fill="none" className={className} aria-hidden="true">
      <defs>
        <linearGradient id={wingId} x1="16" y1="54" x2="58" y2="16" gradientUnits="userSpaceOnUse">
          <stop offset="0%" stopColor="#9E262D" />
          <stop offset="45%" stopColor="#E44747" />
          <stop offset="100%" stopColor="#F06B68" />
        </linearGradient>
        <linearGradient id={bodyId} x1="12" y1="8" x2="42" y2="56" gradientUnits="userSpaceOnUse">
          <stop offset="0%" stopColor="#F4F1ED" />
          <stop offset="100%" stopColor="#D7D0C8" />
        </linearGradient>
      </defs>

      {/* Main A apex + left leg + 4-point compass star cutout + upper inner diagonal */}
      <path
        fillRule="evenodd"
        clipRule="evenodd"
        fill={`url(#${bodyId})`}
        d="M29 6.5L5.5 55.5H14.8C18.2 55.5 21 54 24.4 51.4L44.2 35.8L41.8 31.2L30.8 40L21.5 47.4L28.6 31.6L36.2 36.8L42.8 30.8L30.6 6.5H29ZM29 15.8C29.4 19.6 30.6 20.8 34.4 21.2C30.6 21.6 29.4 22.8 29 26.6C28.6 22.8 27.4 21.6 23.6 21.2C27.4 20.8 28.6 19.6 29 15.8Z"
      />

      {/* Primary sweeping aerodynamic wing cutting past the right leg */}
      <path
        fill={`url(#${wingId})`}
        d="M17.8 52.8C27.4 45.2 38.8 34.6 58.6 16.5C57.6 21.6 54.4 26.4 48.2 31.6C40.8 37.8 30.6 45.4 20.2 52.8H17.8Z"
      />

      {/* Secondary lower wing feather */}
      <path
        fill="#F06B68"
        d="M34.6 46.8C40.8 42.4 46.2 37.4 52.4 30.8C53.2 34.2 50.8 38.6 46.2 42.6C43.2 45.2 40.6 47.2 38.6 49.4C37.2 48.4 35.8 47.6 34.6 46.8Z"
      />

      {/* Lower-right A leg with rounded inner feather contour */}
      <path
        fill={`url(#${bodyId})`}
        d="M47.6 44.2C44.4 46.8 42.4 49.2 42.4 52.2C42.4 54.4 44 55.5 46.4 55.5H54.2L47.6 44.2Z"
      />
    </svg>
  );
}

export function AileronLogo({
  variant = 'sidebar',
  className = '',
}: {
  variant?: 'icon' | 'sidebar' | 'topbar' | 'full' | 'stacked';
  className?: string;
}) {
  if (variant === 'icon') {
    return (
      <span
        className={`inline-grid place-items-center rounded-xl bg-[#252426] border border-[#E44747]/35 shadow-[0_6px_20px_-8px_rgba(228,71,71,0.45)] shrink-0 ${className}`}
        style={{ width: 34, height: 34 }}
      >
        <AileronMark size={24} />
      </span>
    );
  }
  if (variant === 'topbar') {
    return (
      <span className={`inline-flex items-center gap-2 shrink-0 ${className}`}>
        <span className="inline-grid place-items-center rounded-lg bg-[#252426] border border-[#E44747]/35 h-7 w-7">
          <AileronMark size={19} />
        </span>
        <span className="font-display text-[13.5px] font-bold tracking-[0.16em] text-[#F4F1ED]">
          AILERON
        </span>
      </span>
    );
  }
  if (variant === 'stacked') {
    return (
      <span className={`inline-flex flex-col items-center text-center shrink-0 ${className}`}>
        <AileronMark size={56} />
        <span className="font-display text-2xl font-bold tracking-[0.2em] text-[#F4F1ED] mt-2 leading-none">
          AILERON
        </span>
        <span className="font-display text-[11px] font-semibold tracking-[0.26em] text-[#E44747] mt-1">
          JOB PILOT
        </span>
        <span className="text-[9px] font-medium tracking-[0.28em] text-[#858083] mt-2">
          NAVIGATE YOUR CAREER
        </span>
      </span>
    );
  }
  if (variant === 'full') {
    return (
      <span className={`inline-flex items-center gap-3 shrink-0 ${className}`}>
        <span className="inline-grid place-items-center rounded-2xl bg-[#252426] border border-[#E44747]/35 h-12 w-12">
          <AileronMark size={34} />
        </span>
        <span className="flex flex-col leading-none text-left">
          <span className="font-display text-2xl font-bold tracking-[0.18em] text-[#F4F1ED]">
            AILERON
          </span>
          <span className="text-[9.5px] font-semibold tracking-[0.24em] text-[#E44747] mt-1">
            JOB PILOT · NAVIGATE YOUR CAREER
          </span>
        </span>
      </span>
    );
  }
  return (
    <span className={`inline-flex items-center gap-2.5 shrink-0 ${className}`}>
      <span className="inline-grid place-items-center rounded-xl bg-[#252426] border border-[#E44747]/35 h-9 w-9 shadow-[0_8px_22px_-10px_rgba(228,71,71,0.45)]">
        <AileronMark size={26} />
      </span>
      <span className="flex flex-col leading-none text-left">
        <span className="font-display text-[15px] font-bold tracking-[0.16em] text-[#F4F1ED]">
          AILERON
        </span>
        <span className="text-[8.5px] font-medium tracking-[0.2em] text-[#F06B68] mt-1">
          JOB PILOT
        </span>
      </span>
    </span>
  );
}
