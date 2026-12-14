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
      className={`${sizeClass} ${roundedClass} bg-[#EFF4EE] dark:bg-[#202D24] border border-[#DCE3DA] dark:border-[#2E3E35] flex items-center justify-center ${textClass} text-[#1F5E3B] dark:text-[#B8E08A] shrink-0 overflow-hidden select-none`}
    >
      {isImg && avatar ? (
        <img src={avatar} alt={alt} className="w-full h-full object-cover" />
      ) : (
        <span aria-hidden="true">{getPresetSymbol(avatar)}</span>
      )}
    </div>
  );
}
