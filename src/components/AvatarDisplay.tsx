import { AVATAR_PRESETS } from '../chess/types';

interface AvatarDisplayProps {
  avatar?: string;
  alt: string;
  sizeClass?: string;
  textClass?: string;
  roundedClass?: string;
}

export function isImageAvatar(avatar?: string): boolean {
  if (!avatar) return false;
  return avatar.startsWith('https://') || avatar.startsWith('data:image/');
}

export function getPresetSymbol(avatar?: string): string {
  const found = AVATAR_PRESETS.find((p) => p.id === avatar);
  return found ? found.symbol : '♞';
}

export function AvatarDisplay({
  avatar,
  alt,
  sizeClass = 'w-12 h-12',
  textClass = 'text-2xl',
  roundedClass = 'rounded-2xl',
}: AvatarDisplayProps) {
  const isImg = isImageAvatar(avatar);
  return (
    <div
      className={`${sizeClass} ${roundedClass} bg-[#EFF6FF] dark:bg-[#1E222D] border border-[#E5E5E2] dark:border-[#2E3E35] flex items-center justify-center ${textClass} text-[#1D4ED8] dark:text-[#38BDF8] shrink-0 overflow-hidden select-none`}
    >
      {isImg && avatar ? (
        <img src={avatar} alt={alt} className="w-full h-full object-cover" />
      ) : (
        <span aria-hidden="true">{getPresetSymbol(avatar)}</span>
      )}
    </div>
  );
}
