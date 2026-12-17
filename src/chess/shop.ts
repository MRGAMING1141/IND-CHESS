import type {
  ActiveEventsConfig,
  AnimationPackId,
  BoardThemeId,
  PieceStyleId,
  SoundPackId,
} from './types';
import type { PlayerWallet } from './progression';

export type ShopCategory = 'board' | 'pieces' | 'sound' | 'animation';

export type ShopCurrency = 'coins' | 'gems';

export interface ShopItem {
  id: string;
  itemKey:
    | BoardThemeId
    | PieceStyleId
    | SoundPackId
    | AnimationPackId;
  category: ShopCategory;
  name: string;
  description: string;
  price: number;
  currency: ShopCurrency;
  badgeText?: string;
}

export const DEFAULT_EVENTS_CONFIG: ActiveEventsConfig = {
  doubleCoins: false,
  doubleExp: false,
  doubleGems: false,
  eventTitle: '',
};

export const DEFAULT_OWNED_SHOP_ITEMS: string[] = [
  'board:forest',
  'board:walnut',
  'board:reel_pink',
  'pieces:classic',
  'sound:classic_wood',
  'animation:standard',
];

export const SHOP_ITEMS: ShopItem[] = [
  // Board Themes (Coins)
  {
    id: 'board:forest',
    itemKey: 'forest',
    category: 'board',
    name: 'IND Green',
    description: 'Signature tournament green and cream matte squares.',
    price: 0,
    currency: 'coins',
    badgeText: 'Starter',
  },
  {
    id: 'board:walnut',
    itemKey: 'walnut',
    category: 'board',
    name: 'Classic Walnut',
    description: 'Warm timber brown squares inspired by club tables.',
    price: 0,
    currency: 'coins',
    badgeText: 'Starter',
  },
  {
    id: 'board:slate',
    itemKey: 'slate',
    category: 'board',
    name: 'Tournament Slate',
    description: 'Upgraded broadcast slate with crisp sky-blue last-move highlights.',
    price: 200,
    currency: 'coins',
  },
  {
    id: 'board:royal_crimson',
    itemKey: 'royal_crimson',
    category: 'board',
    name: 'Royal Crimson',
    description: 'Warm parchment light squares paired with rich velvet crimson.',
    price: 260,
    currency: 'coins',
  },
  {
    id: 'board:cherry_blossom',
    itemKey: 'cherry_blossom',
    category: 'board',
    name: 'Cherry Blossom',
    description: 'Petal blush cream squares contrasted with rosewood plum.',
    price: 280,
    currency: 'coins',
    badgeText: 'New',
  },
  {
    id: 'board:marble',
    itemKey: 'marble',
    category: 'board',
    name: 'Emerald Marble',
    description: 'Deep sculpted emerald stone with luminous lime sightlines.',
    price: 300,
    currency: 'coins',
  },
  {
    id: 'board:midnight_indigo',
    itemKey: 'midnight_indigo',
    category: 'board',
    name: 'Midnight Indigo',
    description: 'Cool starlight ivory squares with deep tournament indigo.',
    price: 340,
    currency: 'coins',
  },
  {
    id: 'board:sandstone',
    itemKey: 'sandstone',
    category: 'board',
    name: 'Warm Sandstone',
    description: 'Refined desert sandstone & golden amber contrast for long sessions.',
    price: 360,
    currency: 'coins',
  },
  {
    id: 'board:cyber_carbon',
    itemKey: 'cyber_carbon',
    category: 'board',
    name: 'Cyber Carbon',
    description: 'Cool titanium squares with slate-graphite dark tiles & ice highlights.',
    price: 420,
    currency: 'coins',
    badgeText: 'New',
  },
  {
    id: 'board:obsidian_gold',
    itemKey: 'obsidian_gold',
    category: 'board',
    name: 'Obsidian Gold',
    description: 'Polished obsidian dark squares with gilded last-move accents.',
    price: 450,
    currency: 'coins',
  },
  {
    id: 'board:reel_pink',
    itemKey: 'reel_pink',
    category: 'board',
    name: 'Reel Pink',
    description: 'Viral pink & cream reel palette (#FFE3EE / #FF9EBB) with cartoon outline pieces.',
    price: 0,
    currency: 'coins',
    badgeText: 'Reel Pack',
  },

  // Piece Styles (Coins)
  {
    id: 'pieces:classic',
    itemKey: 'classic',
    category: 'pieces',
    name: 'Tournament Staunton',
    description: 'Crisp traditional club silhouette with refined tournament shading.',
    price: 0,
    currency: 'coins',
    badgeText: 'Starter',
  },
  {
    id: 'pieces:royal_gold',
    itemKey: 'royal_gold',
    category: 'pieces',
    name: 'Imperial Gold-Trim',
    description: 'Chiseled championship pieces finished with bright 24K gold collars.',
    price: 320,
    currency: 'coins',
  },
  {
    id: 'pieces:ivory_walnut',
    itemKey: 'ivory_walnut',
    category: 'pieces',
    name: 'Ivory & Walnut Handcrafted',
    description: 'Warm sunlit ivory and rich oiled walnut timber figures with bronze trim.',
    price: 340,
    currency: 'coins',
    badgeText: 'New',
  },
  {
    id: 'pieces:jade_emperor',
    itemKey: 'jade_emperor',
    category: 'pieces',
    name: 'Jade Emperor Carved',
    description: 'Luminous jade-and-ivory tournament figures with polished stone highlights.',
    price: 360,
    currency: 'coins',
  },
  {
    id: 'pieces:neo_minimal',
    itemKey: 'neo_minimal',
    category: 'pieces',
    name: 'Neo Minimalist',
    description: 'Ultra-clean dual-tone contrast silhouettes built for rapid blitz vision.',
    price: 400,
    currency: 'coins',
  },
  {
    id: 'pieces:obsidian_ruby',
    itemKey: 'obsidian_ruby',
    category: 'pieces',
    name: 'Obsidian Ruby Sovereign',
    description: 'Silver-steel & volcanic obsidian pieces crowned with crimson ruby inlays.',
    price: 480,
    currency: 'coins',
    badgeText: 'New',
  },

  // Sound Packs (Gems)
  {
    id: 'sound:classic_wood',
    itemKey: 'classic_wood',
    category: 'sound',
    name: 'Soft Wooden Tok',
    description: 'Balanced tactile wooden board knock with crisp harmonic capture snap.',
    price: 0,
    currency: 'gems',
    badgeText: 'Default',
  },
  {
    id: 'sound:marble_click',
    itemKey: 'marble_click',
    category: 'sound',
    name: 'Crisp Marble Click',
    description: 'Tight stone-and-ivory percussive click with bright tournament clarity.',
    price: 35,
    currency: 'gems',
  },
  {
    id: 'sound:blitz_percussion',
    itemKey: 'blitz_percussion',
    category: 'sound',
    name: 'Blitz Percussion Rim',
    description: 'High-speed snappy wooden rim shot tuned for bullet and blitz clocks.',
    price: 40,
    currency: 'gems',
    badgeText: 'New',
  },
  {
    id: 'sound:crystal_chime',
    itemKey: 'crystal_chime',
    category: 'sound',
    name: 'Crystal Resonant Chime',
    description: 'Shimmering harmonic chime on slides and crisp crystalline capture strike.',
    price: 45,
    currency: 'gems',
  },
  {
    id: 'sound:grandmaster_felt',
    itemKey: 'grandmaster_felt',
    category: 'sound',
    name: 'Grandmaster Felt Mahogany',
    description: 'Velvety felt-damped mahogany thud inspired by classic wood championship sets.',
    price: 50,
    currency: 'gems',
    badgeText: 'New',
  },
  {
    id: 'sound:studio_bass',
    itemKey: 'studio_bass',
    category: 'sound',
    name: 'Tournament Studio Bass',
    description: 'Deep weighted low-end acoustic thump for heavy over-the-board presence.',
    price: 60,
    currency: 'gems',
  },

  // Animation & Checkmate Packs (Gems)
  {
    id: 'animation:standard',
    itemKey: 'standard',
    category: 'animation',
    name: 'Smooth Slide & Dust Burst',
    description: 'Clean piece glide, knight arc, and particle capture burst.',
    price: 0,
    currency: 'gems',
    badgeText: 'Default',
  },
  {
    id: 'animation:cinema_reel',
    itemKey: 'cinema_reel',
    category: 'animation',
    name: 'Checkmate Reel Impact Pack',
    description: 'Crisp gold shockwave ring on captures and dramatic checkmate impact flash.',
    price: 50,
    currency: 'gems',
  },
  {
    id: 'animation:emerald_surge',
    itemKey: 'emerald_surge',
    category: 'animation',
    name: 'Emerald Surge VFX Pack',
    description: 'Radiant emerald ripple ring on captures with luminous shard trails.',
    price: 65,
    currency: 'gems',
  },
  {
    id: 'animation:royal_lightning',
    itemKey: 'royal_lightning',
    category: 'animation',
    name: 'Royal Lightning VFX Pack',
    description: 'Crimson-gold double shockwave ring on captures and electrified checkmate stamp.',
    price: 80,
    currency: 'gems',
    badgeText: 'New',
  },
];

export function canAffordShopItem(wallet: PlayerWallet, item: ShopItem): boolean {
  if (item.price <= 0) return true;
  return item.currency === 'coins' ? wallet.coins >= item.price : wallet.gems >= item.price;
}

export function purchaseShopItem(
  wallet: PlayerWallet,
  ownedIds: string[],
  itemId: string,
): {
  purchased: boolean;
  alreadyOwned: boolean;
  error?: string;
  nextWallet: PlayerWallet;
  nextOwnedIds: string[];
} {
  const item = SHOP_ITEMS.find((i) => i.id === itemId);
  if (!item) {
    return {
      purchased: false,
      alreadyOwned: false,
      error: 'Item not found in catalog.',
      nextWallet: wallet,
      nextOwnedIds: ownedIds,
    };
  }

  const ownedSet = new Set([...DEFAULT_OWNED_SHOP_ITEMS, ...ownedIds]);
  if (ownedSet.has(item.id)) {
    return {
      purchased: false,
      alreadyOwned: true,
      nextWallet: wallet,
      nextOwnedIds: Array.from(ownedSet),
    };
  }

  if (!canAffordShopItem(wallet, item)) {
    return {
      purchased: false,
      alreadyOwned: false,
      error: `Need ${item.price} ${item.currency} to unlock ${item.name}.`,
      nextWallet: wallet,
      nextOwnedIds: Array.from(ownedSet),
    };
  }

  const nextWallet: PlayerWallet = {
    ...wallet,
    coins: item.currency === 'coins' ? wallet.coins - item.price : wallet.coins,
    gems: item.currency === 'gems' ? wallet.gems - item.price : wallet.gems,
  };
  ownedSet.add(item.id);
  return {
    purchased: true,
    alreadyOwned: false,
    nextWallet,
    nextOwnedIds: Array.from(ownedSet),
  };
}

export function applyEventMultipliers(
  reward: { coins?: number; gems?: number; exp?: number },
  events: ActiveEventsConfig,
): { coins: number; gems: number; exp: number } {
  const baseCoins = Math.max(0, Math.floor(reward.coins ?? 0));
  const baseGems = Math.max(0, Math.floor(reward.gems ?? 0));
  const baseExp = Math.max(0, Math.floor(reward.exp ?? 0));

  return {
    coins: events.doubleCoins ? baseCoins * 2 : baseCoins,
    gems: events.doubleGems ? baseGems * 2 : baseGems,
    exp: events.doubleExp ? baseExp * 2 : baseExp,
  };
}
