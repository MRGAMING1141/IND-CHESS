import React, { useId } from 'react';
import type { PieceSymbol } from 'chess.js';
import type { PieceColor, PieceStyleId } from '../chess/types';

interface Props {
  type: PieceSymbol;
  color: PieceColor;
  pieceStyle?: PieceStyleId;
  cartoonOutline?: boolean;
  className?: string;
}

/**
 * Sculpted tournament SVG chess pieces supporting Classic Staunton,
 * Imperial Gold-Trim (`royal_gold`), Jade Emperor (`jade_emperor`), and `neo_minimal`.
 * Memoized and filter-free for smooth 60fps compositor transforms on mobile.
 */
export const ChessPieceSvg = React.memo(function ChessPieceSvg({
  type,
  color,
  pieceStyle = 'classic',
  cartoonOutline = false,
  className = 'w-[84%] h-[84%]',
}: Props) {
  const uid = useId().replace(/:/g, '');
  const isWhite = color === 'w';
  const gradId = `cp-${uid}-${color}-${pieceStyle}`;
  const fill = `url(#${gradId})`;

  const isRoyal = pieceStyle === 'royal_gold';
  const isNeo = pieceStyle === 'neo_minimal';
  const isJade = pieceStyle === 'jade_emperor';
  const isIvoryWalnut = pieceStyle === 'ivory_walnut';
  const isObsidianRuby = pieceStyle === 'obsidian_ruby';
  const isSapphireSilver = pieceStyle === 'sapphire_silver';
  const isRoseCopper = pieceStyle === 'rose_copper';
  const isFrostCrystal = pieceStyle === 'frost_crystal';
  const isImperialBronze = pieceStyle === 'imperial_bronze';
  const isOnyxIvory = pieceStyle === 'onyx_ivory';
  const isAmethystCrown = pieceStyle === 'amethyst_crown';
  const isGildedPlatinum = pieceStyle === 'gilded_platinum';

  const stroke = isRoyal
    ? isWhite
      ? '#6E5306'
      : '#E8B400'
    : isJade
      ? isWhite
        ? '#0F5E48'
        : '#34D399'
      : isIvoryWalnut
        ? isWhite
          ? '#6B4E2B'
          : '#2C1810'
        : isObsidianRuby
          ? isWhite
            ? '#334155'
            : '#FB7185'
          : isSapphireSilver
            ? isWhite
              ? '#1E3A8A'
              : '#93C5FD'
            : isRoseCopper
              ? isWhite
                ? '#7C2D12'
                : '#FDBA74'
              : isFrostCrystal
                ? isWhite
                  ? '#0369A1'
                  : '#7DD3FC'
                : isImperialBronze
                  ? isWhite
                    ? '#78350F'
                    : '#FCD34D'
                  : isOnyxIvory
                    ? isWhite
                      ? '#44403C'
                      : '#D4AF37'
                    : isAmethystCrown
                      ? isWhite
                        ? '#581C87'
                        : '#D8B4FE'
                      : isGildedPlatinum
                        ? isWhite
                          ? '#374151'
                          : '#F5D061'
                        : isNeo
                          ? isWhite
                            ? '#141518'
                            : '#090A0D'
                          : isWhite
                            ? '#181A20'
                            : '#0A0B0E';

  const accent = isRoyal
    ? isWhite
      ? '#B58900'
      : '#FFD54F'
    : isJade
      ? isWhite
        ? '#059669'
        : '#6EE7B7'
      : isIvoryWalnut
        ? isWhite
          ? '#9C6B32'
          : '#D9A962'
        : isObsidianRuby
          ? isWhite
            ? '#E11D48'
            : '#FB7185'
          : isSapphireSilver
            ? isWhite
              ? '#2563EB'
              : '#60A5FA'
            : isRoseCopper
              ? isWhite
                ? '#C2410C'
                : '#FB923C'
              : isFrostCrystal
                ? isWhite
                  ? '#0284C7'
                  : '#38BDF8'
                : isImperialBronze
                  ? isWhite
                    ? '#B45309'
                    : '#FBBF24'
                  : isOnyxIvory
                    ? isWhite
                      ? '#9E7800'
                      : '#F2C94C'
                    : isAmethystCrown
                      ? isWhite
                        ? '#7E22CE'
                        : '#C084FC'
                      : isGildedPlatinum
                        ? isWhite
                          ? '#B58900'
                          : '#FCD34D'
                        : isNeo
                          ? isWhite
                            ? '#2B303A'
                            : '#F4F5F7'
                          : isWhite
                            ? '#374151'
                            : '#D4D8E0';

  const gemFill = isRoyal
    ? '#E8B400'
    : isJade
      ? '#10B981'
      : isIvoryWalnut
        ? '#C28B42'
        : isObsidianRuby
          ? '#F43F5E'
          : isSapphireSilver
            ? '#3B82F6'
            : isRoseCopper
              ? '#EA580C'
              : isFrostCrystal
                ? '#38BDF8'
                : isImperialBronze
                  ? '#D97706'
                  : isOnyxIvory
                    ? '#D4AF37'
                    : isAmethystCrown
                      ? '#9333EA'
                      : isGildedPlatinum
                        ? '#EAB308'
                        : fill;
  const hasPremiumTrim =
    isRoyal ||
    isJade ||
    isIvoryWalnut ||
    isObsidianRuby ||
    isSapphireSilver ||
    isRoseCopper ||
    isFrostCrystal ||
    isImperialBronze ||
    isOnyxIvory ||
    isAmethystCrown ||
    isGildedPlatinum;
  const strokeWidth = cartoonOutline
    ? 2.15
    : isNeo
      ? 1.75
      : hasPremiumTrim
        ? 1.55
        : 1.45;
  const effectiveStroke = cartoonOutline ? '#0A0B0E' : stroke;

  return (
    <svg
      viewBox="0 0 45 45"
      width="45"
      height="45"
      data-piece-style={pieceStyle}
      className={`${className} select-none pointer-events-none`}
      aria-hidden="true"
    >
      <defs>
        {isRoyal ? (
          isWhite ? (
            <linearGradient id={gradId} x1="0%" y1="0%" x2="100%" y2="100%">
              <stop offset="0%" stopColor="#FFFDF7" />
              <stop offset="50%" stopColor="#F7EBC4" />
              <stop offset="100%" stopColor="#D6B970" />
            </linearGradient>
          ) : (
            <linearGradient id={gradId} x1="0%" y1="0%" x2="100%" y2="100%">
              <stop offset="0%" stopColor="#3E404B" />
              <stop offset="50%" stopColor="#1E2027" />
              <stop offset="100%" stopColor="#0C0D10" />
            </linearGradient>
          )
        ) : isJade ? (
          isWhite ? (
            <linearGradient id={gradId} x1="0%" y1="0%" x2="100%" y2="100%">
              <stop offset="0%" stopColor="#F4FFF9" />
              <stop offset="55%" stopColor="#D1FAE5" />
              <stop offset="100%" stopColor="#6EE7B7" />
            </linearGradient>
          ) : (
            <linearGradient id={gradId} x1="0%" y1="0%" x2="100%" y2="100%">
              <stop offset="0%" stopColor="#157A6E" />
              <stop offset="52%" stopColor="#064E3B" />
              <stop offset="100%" stopColor="#022C22" />
            </linearGradient>
          )
        ) : isIvoryWalnut ? (
          isWhite ? (
            <linearGradient id={gradId} x1="0%" y1="0%" x2="100%" y2="100%">
              <stop offset="0%" stopColor="#FFFDF5" />
              <stop offset="55%" stopColor="#F5E7CE" />
              <stop offset="100%" stopColor="#DEC095" />
            </linearGradient>
          ) : (
            <linearGradient id={gradId} x1="0%" y1="0%" x2="100%" y2="100%">
              <stop offset="0%" stopColor="#7C4D30" />
              <stop offset="52%" stopColor="#53301B" />
              <stop offset="100%" stopColor="#311A0E" />
            </linearGradient>
          )
        ) : isObsidianRuby ? (
          isWhite ? (
            <linearGradient id={gradId} x1="0%" y1="0%" x2="100%" y2="100%">
              <stop offset="0%" stopColor="#FFFFFF" />
              <stop offset="52%" stopColor="#E2E8F0" />
              <stop offset="100%" stopColor="#CBD5E1" />
            </linearGradient>
          ) : (
            <linearGradient id={gradId} x1="0%" y1="0%" x2="100%" y2="100%">
              <stop offset="0%" stopColor="#312E3B" />
              <stop offset="52%" stopColor="#17151E" />
              <stop offset="100%" stopColor="#09080C" />
            </linearGradient>
          )
        ) : isSapphireSilver ? (
          isWhite ? (
            <linearGradient id={gradId} x1="0%" y1="0%" x2="100%" y2="100%">
              <stop offset="0%" stopColor="#F8FAFC" />
              <stop offset="55%" stopColor="#DBEAFE" />
              <stop offset="100%" stopColor="#93C5FD" />
            </linearGradient>
          ) : (
            <linearGradient id={gradId} x1="0%" y1="0%" x2="100%" y2="100%">
              <stop offset="0%" stopColor="#2563EB" />
              <stop offset="52%" stopColor="#1E3A8A" />
              <stop offset="100%" stopColor="#0F172A" />
            </linearGradient>
          )
        ) : isRoseCopper ? (
          isWhite ? (
            <linearGradient id={gradId} x1="0%" y1="0%" x2="100%" y2="100%">
              <stop offset="0%" stopColor="#FFF7ED" />
              <stop offset="55%" stopColor="#FFEDD5" />
              <stop offset="100%" stopColor="#FDBA74" />
            </linearGradient>
          ) : (
            <linearGradient id={gradId} x1="0%" y1="0%" x2="100%" y2="100%">
              <stop offset="0%" stopColor="#9A3412" />
              <stop offset="52%" stopColor="#5C2010" />
              <stop offset="100%" stopColor="#2A0F07" />
            </linearGradient>
          )
        ) : isFrostCrystal ? (
          isWhite ? (
            <linearGradient id={gradId} x1="0%" y1="0%" x2="100%" y2="100%">
              <stop offset="0%" stopColor="#FFFFFF" />
              <stop offset="52%" stopColor="#E0F2FE" />
              <stop offset="100%" stopColor="#7DD3FC" />
            </linearGradient>
          ) : (
            <linearGradient id={gradId} x1="0%" y1="0%" x2="100%" y2="100%">
              <stop offset="0%" stopColor="#0C4A6E" />
              <stop offset="52%" stopColor="#082F49" />
              <stop offset="100%" stopColor="#041524" />
            </linearGradient>
          )
        ) : isImperialBronze ? (
          isWhite ? (
            <linearGradient id={gradId} x1="0%" y1="0%" x2="100%" y2="100%">
              <stop offset="0%" stopColor="#FFFBEB" />
              <stop offset="55%" stopColor="#FDE68A" />
              <stop offset="100%" stopColor="#D97706" />
            </linearGradient>
          ) : (
            <linearGradient id={gradId} x1="0%" y1="0%" x2="100%" y2="100%">
              <stop offset="0%" stopColor="#78350F" />
              <stop offset="52%" stopColor="#451A03" />
              <stop offset="100%" stopColor="#1C0B02" />
            </linearGradient>
          )
        ) : isOnyxIvory ? (
          isWhite ? (
            <linearGradient id={gradId} x1="0%" y1="0%" x2="100%" y2="100%">
              <stop offset="0%" stopColor="#FFFFFC" />
              <stop offset="58%" stopColor="#F4EFE2" />
              <stop offset="100%" stopColor="#DDD3B9" />
            </linearGradient>
          ) : (
            <linearGradient id={gradId} x1="0%" y1="0%" x2="100%" y2="100%">
              <stop offset="0%" stopColor="#2B2A29" />
              <stop offset="55%" stopColor="#141312" />
              <stop offset="100%" stopColor="#070706" />
            </linearGradient>
          )
        ) : isAmethystCrown ? (
          isWhite ? (
            <linearGradient id={gradId} x1="0%" y1="0%" x2="100%" y2="100%">
              <stop offset="0%" stopColor="#FAF5FF" />
              <stop offset="55%" stopColor="#E9D5FF" />
              <stop offset="100%" stopColor="#C084FC" />
            </linearGradient>
          ) : (
            <linearGradient id={gradId} x1="0%" y1="0%" x2="100%" y2="100%">
              <stop offset="0%" stopColor="#581C87" />
              <stop offset="52%" stopColor="#3B0764" />
              <stop offset="100%" stopColor="#1E0535" />
            </linearGradient>
          )
        ) : isGildedPlatinum ? (
          isWhite ? (
            <linearGradient id={gradId} x1="0%" y1="0%" x2="100%" y2="100%">
              <stop offset="0%" stopColor="#FFFFFF" />
              <stop offset="55%" stopColor="#E5E7EB" />
              <stop offset="100%" stopColor="#9CA3AF" />
            </linearGradient>
          ) : (
            <linearGradient id={gradId} x1="0%" y1="0%" x2="100%" y2="100%">
              <stop offset="0%" stopColor="#374151" />
              <stop offset="52%" stopColor="#181C22" />
              <stop offset="100%" stopColor="#0A0C0F" />
            </linearGradient>
          )
        ) : isNeo ? (
          isWhite ? (
            <linearGradient id={gradId} x1="0%" y1="0%" x2="0%" y2="100%">
              <stop offset="0%" stopColor="#FFFFFF" />
              <stop offset="100%" stopColor="#DCE1EA" />
            </linearGradient>
          ) : (
            <linearGradient id={gradId} x1="0%" y1="0%" x2="0%" y2="100%">
              <stop offset="0%" stopColor="#2F3542" />
              <stop offset="100%" stopColor="#11141B" />
            </linearGradient>
          )
        ) : isWhite ? (
          <linearGradient id={gradId} x1="0%" y1="0%" x2="100%" y2="100%">
            <stop offset="0%" stopColor="#FFFFFF" />
            <stop offset="56%" stopColor="#F5F5F0" />
            <stop offset="100%" stopColor="#D6D9D1" />
          </linearGradient>
        ) : (
          <linearGradient id={gradId} x1="0%" y1="0%" x2="100%" y2="100%">
            <stop offset="0%" stopColor="#3F4552" />
            <stop offset="45%" stopColor="#1E222B" />
            <stop offset="100%" stopColor="#0D0F14" />
          </linearGradient>
        )}
      </defs>

      {type === 'p' && (
        <g>
          <path
            d="M22.5 9c-2.21 0-4 1.79-4 4 0 .89.29 1.71.78 2.38C17.33 16.5 16 18.59 16 21c0 2.03.94 3.84 2.41 5.03-3 1.06-7.41 5.55-7.41 13.47h23c0-7.92-4.41-12.41-7.41-13.47 1.47-1.19 2.41-3 2.41-5.03 0-2.41-1.33-4.5-3.28-5.62.49-.67.78-1.49.78-2.38 0-2.21-1.79-4-4-4z"
            fill={fill}
            stroke={effectiveStroke}
            strokeWidth={strokeWidth}
            strokeLinecap="round"
          />
          {hasPremiumTrim && (
            <path
              d="M13 36.5h19"
              stroke={accent}
              strokeWidth="1.4"
              strokeLinecap="round"
            />
          )}
        </g>
      )}

      {type === 'r' && (
        <g fill={fill} stroke={effectiveStroke} strokeWidth={strokeWidth} strokeLinecap="round" strokeLinejoin="round">
          <path d="M9 39h27v-3H9v3zM12 36v-4h21v4H12zM11 14V9h4v2h5V9h5v2h5V9h4v5" />
          <path d="M34 14l-3 3H14l-3-3" />
          <path d="M31 17v12.5H14V17" />
          <path d="M31 29.5l1.5 2.5h-20l1.5-2.5" />
          {(!isWhite || hasPremiumTrim) && (
            <>
              <path d="M12 35.5h21" stroke={accent} strokeWidth="1.15" fill="none" />
              <path d="M14 29.5h17" stroke={accent} strokeWidth="1.1" fill="none" />
              <path d="M14 16.5h17" stroke={accent} strokeWidth="1.1" fill="none" />
            </>
          )}
        </g>
      )}

      {type === 'n' && (
        <g fill={fill} stroke={effectiveStroke} strokeWidth={strokeWidth} strokeLinecap="round" strokeLinejoin="round">
          <path d="M22 10c10.5 1 16.5 8 16 29H15c0-9 10-6.5 8-21" />
          <path d="M24 18c.38 2.91-5.55 7.37-8 9-3 2-2.82 4.34-5 4-1.042-.94 1.41-3.04 0-3-1 0 .19 1.23-1 2-1 0-4.003 1-4-4 0-2 6-12 6-12s1.89-1.9 2-3.5c-.73-.994-.5-2-.5-3 1-1 3 2.5 3 2.5h2s.78-1.992 2.5-3c1 0 1 3 1 3" />
          <circle cx="9.5" cy="25.5" r="0.6" fill={accent} stroke={accent} />
          <ellipse cx="15" cy="15.5" rx="0.6" ry="1.5" transform="rotate(30 15 15.5)" fill={accent} stroke={accent} />
          {(!isWhite || hasPremiumTrim) && (
            <path
              d="M24.55 10.4l-.45 1.45.5.15c3.15 1 5.65 2.49 7.9 6.75S35.75 29.06 35.25 39"
              fill="none"
              stroke={accent}
              strokeWidth="1.1"
            />
          )}
        </g>
      )}

      {type === 'b' && (
        <g fill={fill} stroke={effectiveStroke} strokeWidth={strokeWidth} strokeLinecap="round" strokeLinejoin="round">
          <path d="M9 36c3.39-.97 10.11.43 13.5-2 3.39 2.43 10.11 1.03 13.5 2 0 0 1.65.54 3 2-.68.97-1.65.99-3 .5-3.39-.97-10.11.46-13.5-1-3.39 1.46-10.11.03-13.5 1-1.35.49-2.32.47-3-.5 1.35-1.46 3-2 3-2z" />
          <path d="M15 32c2.5 2.5 12.5 2.5 15 0 .5-1.5 0-2 0-2 0-2.5-2.5-4-2.5-4 5.5-1.5 6-11.5-5-15.5-11 4-10.5 14-5 15.5 0 0-2.5 1.5-2.5 4 0 0-.5.5 0 2z" />
          <circle cx="22.5" cy="8" r="2.5" fill={gemFill} />
          <path d="M17.5 26h10M15 30h15M22.5 15.5v5M20 18h5" fill="none" stroke={accent} strokeWidth="1.25" />
        </g>
      )}

      {type === 'q' && (
        <g fill={fill} stroke={effectiveStroke} strokeWidth={strokeWidth} strokeLinecap="round" strokeLinejoin="round">
          <circle cx="6" cy="12" r="2.5" fill={gemFill} />
          <circle cx="14" cy="9" r="2.5" fill={gemFill} />
          <circle cx="22.5" cy="8" r="2.5" fill={gemFill} />
          <circle cx="31" cy="9" r="2.5" fill={gemFill} />
          <circle cx="39" cy="12" r="2.5" fill={gemFill} />
          <path d="M9 26c8.5-1.5 21-1.5 27 0l2.5-12.5L31 25l-.3-14.1-5.2 13.6-3-14.5-3 14.5-5.2-13.6L14 25 6.5 13.5 9 26z" />
          <path d="M9 26c0 2 1.5 2 2.5 4 1 1.5 1 1 .5 3.5-1.5 1-1.5 2.5-1.5 2.5-1.5 1.5.5 2.5.5 2.5 6.5 1 16.5 1 23 0 0 0 1.5-1 0-2.5 0 0 .5-1.5-1-2.5-.5-2.5-.5-2 .5-3.5 1-2 2.5-2 2.5-4-8.5-1.5-18.5-1.5-27 0z" />
          <path d="M11.5 30c3.5-1 18.5-1 22 0M12 33.5c6-1 15-1 21 0" fill="none" stroke={accent} strokeWidth="1.25" />
        </g>
      )}

      {type === 'k' && (
        <g fill={fill} stroke={effectiveStroke} strokeWidth={strokeWidth} strokeLinecap="round" strokeLinejoin="round">
          <path
            d="M22.5 11.63V6M20 8h5"
            fill="none"
            stroke={hasPremiumTrim ? accent : effectiveStroke}
            strokeWidth="1.8"
          />
          <path d="M22.5 25s4.5-7.5 3-10.5c0 0-1-2.5-3-2.5s-3 2.5-3 2.5c-1.5 3 3 10.5 3 10.5" />
          <path d="M11.5 37c5.5 3.5 15.5 3.5 21 0v-7s9-4.5 6-10.5c-4-6.5-13.5-3.5-16 4V27v-3.5c-3.5-7.5-13-10.5-16-4-3 6 5 10 5 10V37z" />
          <path d="M11.5 30c5.5-3 15.5-3 21 0M11.5 33.5c5.5-3 15.5-3 21 0M11.5 37c5.5-3 15.5-3 21 0" fill="none" stroke={accent} strokeWidth="1.25" />
        </g>
      )}
    </svg>
  );
});
