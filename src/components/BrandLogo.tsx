import indChessLogo from '../assets/images/ind_chess_logo_1797250602378.jpg';

interface BrandLogoProps {
  size?: 'sm' | 'md' | 'lg' | 'xl';
  showWordmark?: boolean;
  subtitle?: string;
  className?: string;
}

const SIZE_MAP = {
  sm: 'w-8 h-8 rounded-lg',
  md: 'w-9 h-9 rounded-lg',
  lg: 'w-12 h-12 rounded-xl',
  xl: 'w-16 h-16 rounded-2xl',
};

export function BrandLogo({
  size = 'md',
  showWordmark = false,
  subtitle = '',
  className = '',
}: BrandLogoProps) {
  return (
    <div className={`inline-flex items-center gap-2.5 shrink-0 ${className}`}>
      <div
        className={`${SIZE_MAP[size]} overflow-hidden bg-[#050608] ring-1 ring-black/15 dark:ring-white/15 shrink-0`}
      >
        <img
          src={indChessLogo}
          alt="IND CHESS emblem"
          decoding="async"
          referrerPolicy="no-referrer"
          className="w-full h-full object-cover scale-[1.06]"
        />
      </div>
      {showWordmark && (
        <div className="min-w-0">
          <div className="font-display text-[17px] font-extrabold leading-none tracking-tight text-[#141518] dark:text-[#F4F5F7] whitespace-nowrap">
            IND <span className="text-[#D4A400] dark:text-[#E8B400]">CHESS</span>
          </div>
          {subtitle && (
            <div className="text-[11px] text-[#52555E] dark:text-[#8E93A0] mt-0.5 whitespace-nowrap">
              {subtitle}
            </div>
          )}
        </div>
      )}
    </div>
  );
}
