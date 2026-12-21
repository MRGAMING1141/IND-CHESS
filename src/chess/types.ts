export type PageId =
  | 'Home'
  | 'Play'
  | 'Missions'
  | 'Learn'
  | 'Puzzles'
  | 'Shop'
  | 'Analysis'
  | 'Leaderboard'
  | 'Friends'
  | 'History'
  | 'Profile'
  | 'Settings'
  | 'Tickets'
  | 'Admin';

export type GameMode = 'online' | 'friend' | 'custom' | 'ai' | 'local' | 'ai_vs_ai';

export type AiDifficulty = 'Beginner' | 'Easy' | 'Medium' | 'Hard' | 'Expert' | 'Max';

export type ThemeMode = 'dark' | 'light';

export type BoardThemeId =
  | 'forest'
  | 'walnut'
  | 'slate'
  | 'marble'
  | 'obsidian_gold'
  | 'sandstone'
  | 'royal_crimson'
  | 'midnight_indigo'
  | 'cherry_blossom'
  | 'cyber_carbon'
  | 'oceanic_teal'
  | 'sunset_terracotta'
  | 'arctic_frost'
  | 'imperial_amethyst'
  | 'lotus_jade'
  | 'champagne_bronze'
  | 'vintage_mahogany'
  | 'emerald_obsidian'
  | 'gilded_marble'
  | 'grandmaster_noir'
  | 'reel_pink';

export type PieceStyleId =
  | 'classic'
  | 'royal_gold'
  | 'neo_minimal'
  | 'jade_emperor'
  | 'ivory_walnut'
  | 'obsidian_ruby'
  | 'sapphire_silver'
  | 'rose_copper'
  | 'frost_crystal'
  | 'imperial_bronze'
  | 'onyx_ivory'
  | 'amethyst_crown'
  | 'gilded_platinum';

export type SoundPackId =
  | 'classic_wood'
  | 'marble_click'
  | 'studio_bass'
  | 'crystal_chime'
  | 'blitz_percussion'
  | 'grandmaster_felt'
  | 'bamboo_tap'
  | 'vinyl_snap'
  | 'brass_bell'
  | 'thunder_board'
  | 'oak_tournament'
  | 'porcelain_click'
  | 'imperial_gong';

export type AnimationPackId =
  | 'standard'
  | 'cinema_reel'
  | 'emerald_surge'
  | 'royal_lightning'
  | 'sapphire_nova'
  | 'amber_comet'
  | 'aurora_pulse'
  | 'solar_crown'
  | 'crimson_eclipse'
  | 'obsidian_legend';

export type PieceAnimationStyle = 'slide' | 'jump' | 'off';

export type ReelModePreference = 'auto' | 'on' | 'off';

export type ReelSpeedMode = 'fast' | 'cinematic';

export type PieceColor = 'w' | 'b';

export interface ActiveEventsConfig {
  doubleCoins: boolean;
  doubleExp: boolean;
  doubleGems: boolean;
  eventTitle: string;
  updatedBy?: string;
  updatedAt?: unknown;
}

export type AvatarModerationStatus = 'approved' | 'pending' | 'rejected';

export interface TimeControlPreset {
  id: string;
  label: string;
  category: 'Bullet' | 'Blitz' | 'Rapid' | 'Classical' | 'Unlimited';
  initialSeconds: number;
  incrementSeconds: number;
}

export const TIME_CONTROLS: TimeControlPreset[] = [
  { id: '1+0', label: '1 + 0', category: 'Bullet', initialSeconds: 60, incrementSeconds: 0 },
  { id: '2+1', label: '2 + 1', category: 'Bullet', initialSeconds: 120, incrementSeconds: 1 },
  { id: '3+0', label: '3 + 0', category: 'Blitz', initialSeconds: 180, incrementSeconds: 0 },
  { id: '3+2', label: '3 + 2', category: 'Blitz', initialSeconds: 180, incrementSeconds: 2 },
  { id: '5+0', label: '5 + 0', category: 'Blitz', initialSeconds: 300, incrementSeconds: 0 },
  { id: '5+3', label: '5 + 3', category: 'Blitz', initialSeconds: 300, incrementSeconds: 3 },
  { id: '10+0', label: '10 + 0', category: 'Rapid', initialSeconds: 600, incrementSeconds: 0 },
  { id: '15+10', label: '15 + 10', category: 'Rapid', initialSeconds: 900, incrementSeconds: 10 },
  { id: '30+0', label: '30 + 0', category: 'Classical', initialSeconds: 1800, incrementSeconds: 0 },
  { id: '∞', label: '∞', category: 'Unlimited', initialSeconds: 0, incrementSeconds: 0 },
];

export interface UserPublicProfile {
  uid: string;
  username: string;
  usernameLower: string;
  displayName: string;
  avatar: string;
  avatarModerationStatus?: AvatarModerationStatus;
  country: string;
  bio: string;
  rating: number;
  highestRating: number;
  gamesPlayed: number;
  wins: number;
  losses: number;
  draws: number;
  puzzleRating: number;
  puzzleStreak: number;
  puzzlesSolved: number;
  dailyPuzzleStreak?: number;
  bestDailyPuzzleStreak?: number;
  lastDailyPuzzleDate?: string;
  showFriendsPublicly: boolean;
  allowChallenges: boolean;
  status: 'active' | 'suspended' | 'banned';
  statusReason?: string | null;
  statusUntil?: unknown;
  bannedAt?: unknown;
  bannedBy?: string | null;
  role?: 'user' | 'admin';
  coins?: number;
  gems?: number;
  lastEconomyUpdate?: unknown;
  ticketBanUntil?: unknown;
  isOnline: boolean;
  verified?: boolean;
  creatorTick?: boolean;
  creatorTickGrantedAt?: unknown;
  lastCreatorClaimMonth?: string;
  lastCreatorClaimAt?: unknown;
  lastRatedGameId?: string;
  lastRatedAt?: unknown;
  lastSeenAt: unknown;
  usernameChangedAt: unknown;
  createdAt: unknown;
  updatedAt: unknown;
}

export interface UserPrivateSettings {
  uid: string;
  email: string;
  termsAccepted: boolean;
  theme: ThemeMode;
  boardTheme: BoardThemeId;
  pieceStyle?: PieceStyleId;
  soundPack?: SoundPackId;
  animationPack?: AnimationPackId;
  reelMode?: ReelModePreference;
  reelSpeed?: ReelSpeedMode;
  soundEnabled: boolean;
  soundVolume?: number;
  pieceAnimation?: PieceAnimationStyle;
  showCoordinates: boolean;
  showHintArrows?: boolean;
  shortcutsEnabled?: boolean;
  shortcuts?: Record<string, string>;
  blockedUids: string[];
  lastDailyClaimDate?: string;
  walletCoins?: number;
  walletGems?: number;
  walletExp?: number;
  ownedShopItems?: string[];
  createdAt: unknown;
  updatedAt: unknown;
}

export interface ChessGameDoc {
  id: string;
  roomCode: string;
  roomCodeLower?: string;
  mode: GameMode;
  visibility: 'public' | 'private';
  rated: boolean;
  timeControl: string;
  initialSeconds: number;
  incrementSeconds: number;
  whiteUid: string;
  whiteName: string;
  whiteRating: number;
  blackUid: string;
  blackName: string;
  blackRating: number;
  fen: string;
  pgn: string;
  moveCount: number;
  lastMoveUci: string;
  turn: PieceColor;
  whiteTimeMs: number;
  blackTimeMs: number;
  startedAt?: unknown;
  turnStartedAt?: unknown;
  whiteLastSeenAt?: unknown;
  blackLastSeenAt?: unknown;
  drawOfferAt?: unknown;
  whiteDeviceId?: string;
  blackDeviceId?: string;
  whiteIpHash?: string;
  blackIpHash?: string;
  status: 'waiting' | 'active' | 'completed' | 'aborted';
  result: '*' | '1-0' | '0-1' | '1/2-1/2';
  resultReason: string;
  drawOfferBy: string;
  ratingDeltaWhite: number;
  ratingDeltaBlack: number;
  spectatorCount: number;
  creatorUid: string;
  participantUids: string[];
  createdAt: unknown;
  updatedAt: unknown;
}

export interface GameChatMessage {
  id: string;
  senderUid: string;
  senderName: string;
  text: string;
  createdAt: unknown;
}

export interface FriendRequestDoc {
  id: string;
  fromUid: string;
  fromUsername: string;
  toUid: string;
  toUsername: string;
  status: 'pending' | 'accepted' | 'rejected';
  createdAt: unknown;
  updatedAt: unknown;
}

export interface FriendshipDoc {
  id: string;
  uids: string[];
  uidA: string;
  uidB: string;
  usernameA: string;
  usernameB: string;
  createdAt: unknown;
}

export interface NotificationDoc {
  id: string;
  toUid: string;
  fromUid: string;
  type: 'friend_request' | 'match_invite' | 'game_result' | 'rematch' | 'announcement';
  title: string;
  body: string;
  linkGameId: string;
  read: boolean;
  createdAt: unknown;
}

export interface ReportDoc {
  id: string;
  reporterUid: string;
  reportedUid: string;
  gameId: string;
  category: 'cheating' | 'chat_abuse' | 'harassment' | 'username' | 'other';
  details: string;
  status: 'open' | 'reviewing' | 'resolved' | 'dismissed';
  resolutionNote: string;
  createdAt: unknown;
  updatedAt: unknown;
}

export interface AnnouncementDoc {
  id: string;
  title: string;
  body: string;
  category: 'Release' | 'Tournament' | 'Maintenance' | 'Community';
  published: boolean;
  authorUid: string;
  createdAt: unknown;
  updatedAt: unknown;
}

export interface AdminLogDoc {
  id: string;
  adminUid: string;
  action: string;
  targetId: string;
  summary: string;
  createdAt: unknown;
}

export interface LocalGameRecord {
  id: string;
  mode: GameMode;
  whiteName: string;
  blackName: string;
  timeControl: string;
  result: '*' | '1-0' | '0-1' | '1/2-1/2';
  resultReason: string;
  pgn: string;
  fen: string;
  moveCount: number;
  ratingDelta: number;
  dateIso: string;
}

export interface ChessPuzzle {
  id: string;
  title: string;
  category:
    | 'Mate in 1'
    | 'Mate in 2'
    | 'Fork'
    | 'Pin'
    | 'Skewer'
    | 'Back Rank'
    | 'Discovered Attack'
    | 'Endgame';
  difficulty: 'Beginner' | 'Intermediate' | 'Advanced' | 'Master';
  rating: number;
  fen: string;
  /** UCI move sequence: index 0 is player's 1st move, index 1 is opponent auto-reply (if any), index 2 is player's 2nd move, etc. */
  solution: string[];
  hint: string;
  explanation: string;
}

export interface ChessLesson {
  id: string;
  number: string;
  title: string;
  category: 'Basics' | 'Openings' | 'Tactics' | 'Checkmate' | 'Endgames';
  summary: string;
  keyPoints: string[];
  fen: string;
  orientation: 'white' | 'black';
  prompt: string;
  acceptedMoves: string[];
  successMessage: string;
}

export type MoveClassification =
  | 'brilliant'
  | 'best'
  | 'excellent'
  | 'tricky'
  | 'good'
  | 'inaccuracy'
  | 'mistake'
  | 'blunder';

export interface MoveQualityCounts {
  brilliant: number;
  best: number;
  excellent: number;
  tricky: number;
  good: number;
  inaccuracy: number;
  mistake: number;
  blunder: number;
}

export interface AnalyzedMove {
  ply: number;
  moveNumber: number;
  color: PieceColor;
  san: string;
  uci: string;
  fenBefore: string;
  fenAfter: string;
  evalBeforeCp: number;
  evalAfterCp: number;
  bestMoveUci: string;
  bestMoveSan: string;
  cpLoss: number;
  classification: MoveClassification;
}

export interface AnalysisReportSummary {
  moves: AnalyzedMove[];
  whiteAccuracy: number;
  blackAccuracy: number;
  countsWhite: MoveQualityCounts;
  countsBlack: MoveQualityCounts;
  countsTotal: MoveQualityCounts;
  bestMoment?: AnalyzedMove | null;
  biggestBlunder?: AnalyzedMove | null;
  analysisMs?: number;
}

export const BOARD_THEMES: Record<
  BoardThemeId,
  { name: string; light: string; dark: string; lastLight: string; lastDark: string; selected: string }
> = {
  forest: {
    name: 'IND Green',
    light: '#E9EDD0',
    dark: '#779952',
    lastLight: '#F4F484',
    lastDark: '#BACB42',
    selected: '#E8B400',
  },
  walnut: {
    name: 'Classic Walnut',
    light: '#F0D9B5',
    dark: '#B58863',
    lastLight: '#F3E38B',
    lastDark: '#D2BA59',
    selected: '#E8B400',
  },
  slate: {
    name: 'Tournament Slate',
    light: '#E8EEF5',
    dark: '#5F748D',
    lastLight: '#C9E2FF',
    lastDark: '#4E7EBA',
    selected: '#E8B400',
  },
  marble: {
    name: 'Emerald Marble',
    light: '#F1F2DE',
    dark: '#4E7F55',
    lastLight: '#E1EC90',
    lastDark: '#87AE5A',
    selected: '#E8B400',
  },
  obsidian_gold: {
    name: 'Obsidian Gold',
    light: '#DDD6C4',
    dark: '#282A31',
    lastLight: '#F5DA7A',
    lastDark: '#A38328',
    selected: '#E8B400',
  },
  sandstone: {
    name: 'Warm Sandstone',
    light: '#F5ECE0',
    dark: '#9E6B43',
    lastLight: '#F6E188',
    lastDark: '#C99B3B',
    selected: '#E8B400',
  },
  royal_crimson: {
    name: 'Royal Crimson',
    light: '#F6ECE8',
    dark: '#8C2D38',
    lastLight: '#FCE59E',
    lastDark: '#C86D4B',
    selected: '#E8B400',
  },
  midnight_indigo: {
    name: 'Midnight Indigo',
    light: '#E8ECF5',
    dark: '#313F6B',
    lastLight: '#CDE0FF',
    lastDark: '#5573B8',
    selected: '#E8B400',
  },
  cherry_blossom: {
    name: 'Cherry Blossom',
    light: '#FDF2F6',
    dark: '#C86D88',
    lastLight: '#FCE1B6',
    lastDark: '#DF9B6D',
    selected: '#E8B400',
  },
  cyber_carbon: {
    name: 'Cyber Carbon',
    light: '#DCE3EE',
    dark: '#273043',
    lastLight: '#BAE6FD',
    lastDark: '#0284C7',
    selected: '#E8B400',
  },
  oceanic_teal: {
    name: 'Oceanic Teal',
    light: '#E3F2F1',
    dark: '#2D6A73',
    lastLight: '#A5F3FC',
    lastDark: '#0E7490',
    selected: '#E8B400',
  },
  sunset_terracotta: {
    name: 'Sunset Terracotta',
    light: '#F8EAE0',
    dark: '#B55D3D',
    lastLight: '#FDE68A',
    lastDark: '#D97706',
    selected: '#E8B400',
  },
  arctic_frost: {
    name: 'Arctic Frost',
    light: '#F1F5F9',
    dark: '#647D99',
    lastLight: '#BFDBFE',
    lastDark: '#3B82F6',
    selected: '#E8B400',
  },
  imperial_amethyst: {
    name: 'Imperial Amethyst',
    light: '#F0EBF8',
    dark: '#5C3D7A',
    lastLight: '#DDD6FE',
    lastDark: '#7C3AED',
    selected: '#E8B400',
  },
  lotus_jade: {
    name: 'Lotus Jade',
    light: '#E8F3EC',
    dark: '#2F6E57',
    lastLight: '#BBF7D0',
    lastDark: '#16A34A',
    selected: '#E8B400',
  },
  champagne_bronze: {
    name: 'Champagne Bronze',
    light: '#F5EDE1',
    dark: '#6E5538',
    lastLight: '#FDE68A',
    lastDark: '#B45309',
    selected: '#E8B400',
  },
  vintage_mahogany: {
    name: 'Vintage Mahogany',
    light: '#F4E8D6',
    dark: '#6E3226',
    lastLight: '#F5D68E',
    lastDark: '#A85B32',
    selected: '#E8B400',
  },
  emerald_obsidian: {
    name: 'Emerald Obsidian',
    light: '#DFE6E3',
    dark: '#1F3A34',
    lastLight: '#B6E6CA',
    lastDark: '#2E7D5E',
    selected: '#E8B400',
  },
  gilded_marble: {
    name: 'Gilded Marble',
    light: '#F2EFE9',
    dark: '#4A4E57',
    lastLight: '#F3DF91',
    lastDark: '#A48224',
    selected: '#E8B400',
  },
  grandmaster_noir: {
    name: 'Grandmaster Noir',
    light: '#E3E2DD',
    dark: '#22252A',
    lastLight: '#E8D083',
    lastDark: '#8F6F16',
    selected: '#E8B400',
  },
  reel_pink: {
    name: 'Reel Pink',
    light: '#FFE3EE',
    dark: '#FF9EBB',
    lastLight: '#FFC2D9',
    lastDark: '#FF75A0',
    selected: '#E8B400',
  },
};

export const AVATAR_PRESETS = [
  { id: 'preset:knight', label: 'Knight', symbol: '♞' },
  { id: 'preset:king', label: 'King', symbol: '♚' },
  { id: 'preset:queen', label: 'Queen', symbol: '♛' },
  { id: 'preset:rook', label: 'Rook', symbol: '♜' },
  { id: 'preset:bishop', label: 'Bishop', symbol: '♝' },
  { id: 'preset:pawn', label: 'Pawn', symbol: '♟' },
] as const;

export const COUNTRIES = [
  { code: 'IN', name: 'India' },
  { code: 'US', name: 'United States' },
  { code: 'GB', name: 'United Kingdom' },
  { code: 'DE', name: 'Germany' },
  { code: 'FR', name: 'France' },
  { code: 'CA', name: 'Canada' },
  { code: 'AU', name: 'Australia' },
  { code: 'NO', name: 'Norway' },
  { code: 'NL', name: 'Netherlands' },
  { code: 'ES', name: 'Spain' },
  { code: 'JP', name: 'Japan' },
  { code: 'SG', name: 'Singapore' },
  { code: 'BR', name: 'Brazil' },
  { code: 'PL', name: 'Poland' },
  { code: 'UA', name: 'Ukraine' },
  { code: 'INT', name: 'International' },
] as const;
