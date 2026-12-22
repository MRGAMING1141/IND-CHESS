import indChessLogo from '../assets/images/ind_chess_logo_1797250602378.jpg';

interface BrandLogoProps {
  size?: 'sm' | 'md' | 'lg' | 'xl';
  showWordmark?: boolean;
  subtitle?: string;
  className?: string;
}

const SIZE_MAP = {
  sm: { box: 'w-8 h-8 rounded-lg', px: 32 },
  md: { box: 'w-9 h-9 rounded-lg', px: 36 },
  lg: { box: 'w-12 h-12 rounded-xl', px: 48 },
  xl: { box: 'w-16 h-16 rounded-2xl', px: 64 },
};

export function BrandLogo({
  size = 'md',
  showWordmark = false,
  subtitle = '',
  className = '',
}: BrandLogoProps) {
  const dim = SIZE_MAP[size];
  return (
    <div className={`inline-flex items-center gap-2.5 shrink-0 ${className}`}>
      <div
        className={`${dim.box} overflow-hidden bg-[#0E1F18] ring-1 ring-[#B3861B]/30 dark:ring-[#D8B24C]/28 shrink-0`}
      >
        <img
          src={indChessLogo}
          alt="IND CHESS emblem"
          width={dim.px}
          height={dim.px}
          loading="eager"
          decoding="sync"
          referrerPolicy="no-referrer"
          className="w-full h-full object-cover scale-[1.06] block"
        />
      </div>
      {showWordmark && (
        <div className="min-w-0">
          <div className="font-display text-[17px] font-bold leading-none tracking-tight text-[#16201B] dark:text-[#F4EFE2] whitespace-nowrap">
            IND <span className="text-[#9E7412] dark:text-[#DFB247]">CHESS</span>
          </div>
          {subtitle && (
            <div className="text-[11px] text-[#5B655F] dark:text-[#8EA298] mt-0.5 whitespace-nowrap">
              {subtitle}
            </div>
          )}
        </div>
      )}
    </div>
  );
}
