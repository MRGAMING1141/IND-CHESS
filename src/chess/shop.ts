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
    price: 450,
    currency: 'coins',
  },
  {
    id: 'board:royal_crimson',
    itemKey: 'royal_crimson',
    category: 'board',
    name: 'Royal Crimson',
    description: 'Warm parchment light squares paired with rich velvet crimson.',
    price: 550,
    currency: 'coins',
  },
  {
    id: 'board:cherry_blossom',
    itemKey: 'cherry_blossom',
    category: 'board',
    name: 'Cherry Blossom',
    description: 'Petal blush cream squares contrasted with rosewood plum.',
    price: 600,
    currency: 'coins',
  },
  {
    id: 'board:oceanic_teal',
    itemKey: 'oceanic_teal',
    category: 'board',
    name: 'Oceanic Teal',
    description: 'Crisp seafoam ivory squares paired with deep ocean teal.',
    price: 640,
    currency: 'coins',
  },
  {
    id: 'board:marble',
    itemKey: 'marble',
    category: 'board',
    name: 'Emerald Marble',
    description: 'Deep sculpted emerald stone with luminous lime sightlines.',
    price: 680,
    currency: 'coins',
  },
  {
    id: 'board:sunset_terracotta',
    itemKey: 'sunset_terracotta',
    category: 'board',
    name: 'Sunset Terracotta',
    description: 'Warm sandstone cream contrasted with kiln-fired terracotta clay.',
    price: 720,
    currency: 'coins',
  },
  {
    id: 'board:arctic_frost',
    itemKey: 'arctic_frost',
    category: 'board',
    name: 'Arctic Frost',
    description: 'Clean ice-slate tournament palette engineered for rapid sightlines.',
    price: 760,
    currency: 'coins',
  },
  {
    id: 'board:midnight_indigo',
    itemKey: 'midnight_indigo',
    category: 'board',
    name: 'Midnight Indigo',
    description: 'Cool starlight ivory squares with deep tournament indigo.',
    price: 800,
    currency: 'coins',
  },
  {
    id: 'board:sandstone',
    itemKey: 'sandstone',
    category: 'board',
    name: 'Warm Sandstone',
    description: 'Refined desert sandstone & golden amber contrast for long sessions.',
    price: 850,
    currency: 'coins',
  },
  {
    id: 'board:imperial_amethyst',
    itemKey: 'imperial_amethyst',
    category: 'board',
    name: 'Imperial Amethyst',
    description: 'Regal lavender alabaster squares with deep royal amethyst tiles.',
    price: 920,
    currency: 'coins',
  },
  {
    id: 'board:lotus_jade',
    itemKey: 'lotus_jade',
    category: 'board',
    name: 'Lotus Jade',
    description: 'Calm botanical jade stone squares with luminous mint highlights.',
    price: 980,
    currency: 'coins',
  },
  {
    id: 'board:cyber_carbon',
    itemKey: 'cyber_carbon',
    category: 'board',
    name: 'Cyber Carbon',
    description: 'Cool titanium squares with slate-graphite dark tiles & ice highlights.',
    price: 1050,
    currency: 'coins',
  },
  {
    id: 'board:vintage_mahogany',
    itemKey: 'vintage_mahogany',
    category: 'board',
    name: 'Vintage Mahogany',
    description: 'Aged cream ivory paired with rich oiled club mahogany squares.',
    price: 1100,
    currency: 'coins',
    badgeText: 'New',
  },
  {
    id: 'board:obsidian_gold',
    itemKey: 'obsidian_gold',
    category: 'board',
    name: 'Obsidian Gold',
    description: 'Polished obsidian dark squares with gilded last-move accents.',
    price: 1200,
    currency: 'coins',
    badgeText: 'Rare',
  },
  {
    id: 'board:champagne_bronze',
    itemKey: 'champagne_bronze',
    category: 'board',
    name: 'Champagne Bronze',
    description: 'Warm champagne ivory paired with brushed antique bronze.',
    price: 1350,
    currency: 'coins',
    badgeText: 'Rare',
  },
  {
    id: 'board:emerald_obsidian',
    itemKey: 'emerald_obsidian',
    category: 'board',
    name: 'Emerald Obsidian',
    description: 'Cool mist-grey stone paired with deep dark emerald-obsidian tiles.',
    price: 1450,
    currency: 'coins',
    badgeText: 'New',
  },
  {
    id: 'board:gilded_marble',
    itemKey: 'gilded_marble',
    category: 'board',
    name: 'Gilded Marble',
    description: 'Carrara alabaster stone paired with charcoal slate and antique gold.',
    price: 1850,
    currency: 'coins',
    badgeText: 'New',
  },
  {
    id: 'board:grandmaster_noir',
    itemKey: 'grandmaster_noir',
    category: 'board',
    name: 'Grandmaster Noir',
    description: 'Gallery stone squares with matte noir tiles and brushed brass highlights.',
    price: 2200,
    currency: 'coins',
    badgeText: 'New',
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
    price: 650,
    currency: 'coins',
  },
  {
    id: 'pieces:ivory_walnut',
    itemKey: 'ivory_walnut',
    category: 'pieces',
    name: 'Ivory & Walnut Handcrafted',
    description: 'Warm sunlit ivory and rich oiled walnut timber figures with bronze trim.',
    price: 750,
    currency: 'coins',
  },
  {
    id: 'pieces:jade_emperor',
    itemKey: 'jade_emperor',
    category: 'pieces',
    name: 'Jade Emperor Carved',
    description: 'Luminous jade-and-ivory tournament figures with polished stone highlights.',
    price: 850,
    currency: 'coins',
  },
  {
    id: 'pieces:sapphire_silver',
    itemKey: 'sapphire_silver',
    category: 'pieces',
    name: 'Sapphire & Silver',
    description: 'Frosted sterling silver paired with deep royal sapphire tournament carvings.',
    price: 920,
    currency: 'coins',
  },
  {
    id: 'pieces:neo_minimal',
    itemKey: 'neo_minimal',
    category: 'pieces',
    name: 'Neo Minimalist',
    description: 'Ultra-clean dual-tone contrast silhouettes built for rapid blitz vision.',
    price: 1000,
    currency: 'coins',
  },
  {
    id: 'pieces:rose_copper',
    itemKey: 'rose_copper',
    category: 'pieces',
    name: 'Rose Copper Atelier',
    description: 'Soft rose-ivory figures matched with hammered dark copper silhouettes.',
    price: 1120,
    currency: 'coins',
  },
  {
    id: 'pieces:frost_crystal',
    itemKey: 'frost_crystal',
    category: 'pieces',
    name: 'Arctic Glass',
    description: 'Translucent glacier-white and midnight-ice silhouettes with sharp trim.',
    price: 1250,
    currency: 'coins',
  },
  {
    id: 'pieces:obsidian_ruby',
    itemKey: 'obsidian_ruby',
    category: 'pieces',
    name: 'Obsidian Ruby Sovereign',
    description: 'Silver-steel & volcanic obsidian pieces crowned with crimson ruby inlays.',
    price: 1380,
    currency: 'coins',
    badgeText: 'Rare',
  },
  {
    id: 'pieces:imperial_bronze',
    itemKey: 'imperial_bronze',
    category: 'pieces',
    name: 'Imperial Bronze',
    description: 'Warm antiqued bronze and burnished parchment tournament heirlooms.',
    price: 1500,
    currency: 'coins',
    badgeText: 'Rare',
  },
  {
    id: 'pieces:onyx_ivory',
    itemKey: 'onyx_ivory',
    category: 'pieces',
    name: 'Onyx & Ivory Heirloom',
    description: 'Hand-polished stark ivory and jet onyx silhouettes with warm gold collars.',
    price: 1650,
    currency: 'coins',
    badgeText: 'New',
  },
  {
    id: 'pieces:amethyst_crown',
    itemKey: 'amethyst_crown',
    category: 'pieces',
    name: 'Amethyst Crown',
    description: 'Alabaster-lilac and deep royal plum carvings crowned with violet inlay.',
    price: 2050,
    currency: 'coins',
    badgeText: 'New',
  },
  {
    id: 'pieces:gilded_platinum',
    itemKey: 'gilded_platinum',
    category: 'pieces',
    name: 'Gilded Platinum',
    description: 'Brushed championship platinum paired with dark obsidian and 24K gold trim.',
    price: 2500,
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
    id: 'sound:bamboo_tap',
    itemKey: 'bamboo_tap',
    category: 'sound',
    name: 'Bamboo Zen Tap',
    description: 'Hollow organic bamboo click crafted for calm long-game focus.',
    price: 60,
    currency: 'gems',
  },
  {
    id: 'sound:marble_click',
    itemKey: 'marble_click',
    category: 'sound',
    name: 'Crisp Marble Click',
    description: 'Tight stone-and-ivory percussive click with bright tournament clarity.',
    price: 75,
    currency: 'gems',
  },
  {
    id: 'sound:vinyl_snap',
    itemKey: 'vinyl_snap',
    category: 'sound',
    name: 'Vintage Vinyl Snap',
    description: 'Warm analog pop and tight mid-range snap inspired by classic club nights.',
    price: 85,
    currency: 'gems',
  },
  {
    id: 'sound:blitz_percussion',
    itemKey: 'blitz_percussion',
    category: 'sound',
    name: 'Blitz Percussion Rim',
    description: 'High-speed snappy wooden rim shot tuned for bullet and blitz clocks.',
    price: 95,
    currency: 'gems',
  },
  {
    id: 'sound:crystal_chime',
    itemKey: 'crystal_chime',
    category: 'sound',
    name: 'Crystal Resonant Chime',
    description: 'Shimmering harmonic chime on slides and crisp crystalline capture strike.',
    price: 105,
    currency: 'gems',
  },
  {
    id: 'sound:brass_bell',
    itemKey: 'brass_bell',
    category: 'sound',
    name: 'Tournament Brass Tick',
    description: 'Crisp metallic harmonic attack with bright clock-like precision.',
    price: 115,
    currency: 'gems',
  },
  {
    id: 'sound:grandmaster_felt',
    itemKey: 'grandmaster_felt',
    category: 'sound',
    name: 'Grandmaster Felt Mahogany',
    description: 'Velvety felt-damped mahogany thud inspired by classic wood championship sets.',
    price: 125,
    currency: 'gems',
  },
  {
    id: 'sound:oak_tournament',
    itemKey: 'oak_tournament',
    category: 'sound',
    name: 'Oak Tournament Hall',
    description: 'Warm seasoned oak board resonance tuned for serious classical matches.',
    price: 140,
    currency: 'gems',
    badgeText: 'New',
  },
  {
    id: 'sound:studio_bass',
    itemKey: 'studio_bass',
    category: 'sound',
    name: 'Tournament Studio Bass',
    description: 'Deep weighted low-end acoustic thump for heavy over-the-board presence.',
    price: 150,
    currency: 'gems',
  },
  {
    id: 'sound:thunder_board',
    itemKey: 'thunder_board',
    category: 'sound',
    name: 'Grand Hall Thunder',
    description: 'Booming hall-reverberant strike built for dramatic captures and mates.',
    price: 165,
    currency: 'gems',
    badgeText: 'Rare',
  },
  {
    id: 'sound:porcelain_click',
    itemKey: 'porcelain_click',
    category: 'sound',
    name: 'Porcelain Precision',
    description: 'Tight glazed-porcelain strike with a clean resonant overtone.',
    price: 180,
    currency: 'gems',
    badgeText: 'New',
  },
  {
    id: 'sound:imperial_gong',
    itemKey: 'imperial_gong',
    category: 'sound',
    name: 'Imperial Hall Gong',
    description: 'Deep weighted thump crowned with a regal bronze harmonic shimmer.',
    price: 220,
    currency: 'gems',
    badgeText: 'New',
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
    price: 120,
    currency: 'gems',
  },
  {
    id: 'animation:sapphire_nova',
    itemKey: 'sapphire_nova',
    category: 'animation',
    name: 'Sapphire Nova VFX Pack',
    description: 'Electric sapphire ring burst with icy starlight dust on captures.',
    price: 140,
    currency: 'gems',
  },
  {
    id: 'animation:amber_comet',
    itemKey: 'amber_comet',
    category: 'animation',
    name: 'Amber Comet VFX Pack',
    description: 'Blazing amber-orange capture shockwave and heated checkmate stamp.',
    price: 160,
    currency: 'gems',
  },
  {
    id: 'animation:emerald_surge',
    itemKey: 'emerald_surge',
    category: 'animation',
    name: 'Emerald Surge VFX Pack',
    description: 'Radiant emerald ripple ring on captures with luminous shard trails.',
    price: 180,
    currency: 'gems',
  },
  {
    id: 'animation:aurora_pulse',
    itemKey: 'aurora_pulse',
    category: 'animation',
    name: 'Aurora Pulse VFX Pack',
    description: 'Teal-violet northern glow ring on captures and luminous finale banner.',
    price: 205,
    currency: 'gems',
  },
  {
    id: 'animation:royal_lightning',
    itemKey: 'royal_lightning',
    category: 'animation',
    name: 'Royal Lightning VFX Pack',
    description: 'Crimson-gold double shockwave ring on captures and electrified checkmate stamp.',
    price: 230,
    currency: 'gems',
    badgeText: 'Rare',
  },
  {
    id: 'animation:solar_crown',
    itemKey: 'solar_crown',
    category: 'animation',
    name: 'Solar Crown Finale Pack',
    description: 'Premium gilded double-halo impact flash for championship checkmates.',
    price: 260,
    currency: 'gems',
    badgeText: 'Rare',
  },
  {
    id: 'animation:crimson_eclipse',
    itemKey: 'crimson_eclipse',
    category: 'animation',
    name: 'Crimson Eclipse VFX Pack',
    description: 'Dark crimson eclipse shockwave ring paired with ember-gold capture dust.',
    price: 290,
    currency: 'gems',
    badgeText: 'New',
  },
  {
    id: 'animation:obsidian_legend',
    itemKey: 'obsidian_legend',
    category: 'animation',
    name: 'Obsidian Legend Finale Pack',
    description: 'Championship matte-black and brass double shockwave for iconic mates.',
    price: 340,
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
