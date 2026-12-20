import test from 'node:test';
import assert from 'node:assert/strict';
import { INITIAL_PLAYER_WALLET } from './progression';
import {
  applyEventMultipliers,
  DEFAULT_EVENTS_CONFIG,
  DEFAULT_OWNED_SHOP_ITEMS,
  purchaseShopItem,
  SHOP_ITEMS,
} from './shop';

test('SHOP_ITEMS provides boards, piece styles, sound packs, and animation packs with valid defaults', () => {
  const categories = new Set(SHOP_ITEMS.map((i) => i.category));
  assert.equal(categories.has('board'), true);
  assert.equal(categories.has('pieces'), true);
  assert.equal(categories.has('sound'), true);
  assert.equal(categories.has('animation'), true);
  assert.equal(DEFAULT_OWNED_SHOP_ITEMS.includes('board:forest'), true);
  assert.equal(DEFAULT_OWNED_SHOP_ITEMS.includes('pieces:classic'), true);

  // Starter/default items remain free (0)
  for (const starterId of DEFAULT_OWNED_SHOP_ITEMS) {
    const item = SHOP_ITEMS.find((i) => i.id === starterId);
    assert.ok(item, `Missing starter item ${starterId}`);
    assert.equal(item.price, 0);
  }
});

test('purchaseShopItem deducts upgraded coins or gems once and blocks insufficient balance', () => {
  const wallet = { ...INITIAL_PLAYER_WALLET, coins: 350, gems: 60 };

  // Buy Slate board (200 coins)
  const boardBuy = purchaseShopItem(wallet, DEFAULT_OWNED_SHOP_ITEMS, 'board:slate');
  assert.equal(boardBuy.purchased, true);
  assert.equal(boardBuy.nextWallet.coins, 150);
  assert.equal(boardBuy.nextWallet.gems, 60);
  assert.equal(boardBuy.nextOwnedIds.includes('board:slate'), true);

  // Insufficient coins for Obsidian Gold (450 coins)
  const tooExpensive = purchaseShopItem(
    boardBuy.nextWallet,
    boardBuy.nextOwnedIds,
    'board:obsidian_gold',
  );
  assert.equal(tooExpensive.purchased, false);
  assert.equal(tooExpensive.nextWallet.coins, 150);

  // Buy Cinema Reel Impact Pack (50 gems)
  const animBuy = purchaseShopItem(
    boardBuy.nextWallet,
    boardBuy.nextOwnedIds,
    'animation:cinema_reel',
  );
  assert.equal(animBuy.purchased, true);
  assert.equal(animBuy.nextWallet.gems, 10);
  assert.equal(animBuy.nextOwnedIds.includes('animation:cinema_reel'), true);
});

test('applyEventMultipliers doubles coins, gems, and EXP independently when active', () => {
  const base = { coins: 30, gems: 5, exp: 40 };
  assert.deepEqual(applyEventMultipliers(base, DEFAULT_EVENTS_CONFIG), base);
  assert.deepEqual(
    applyEventMultipliers(base, {
      doubleCoins: true,
      doubleGems: false,
      doubleExp: true,
      eventTitle: 'Weekend 2x Boost',
    }),
    { coins: 60, gems: 5, exp: 80 },
  );
  assert.deepEqual(
    applyEventMultipliers(base, {
      doubleCoins: true,
      doubleGems: true,
      doubleExp: true,
      eventTitle: 'Triple 2x Festival',
    }),
    { coins: 60, gems: 10, exp: 80 },
  );
});

test('all new shop items across all 4 categories can be unlocked with Coins or Gems', () => {
  assert.equal(SHOP_ITEMS.length, 45);
  const richWallet = { ...INITIAL_PLAYER_WALLET, coins: 9000, gems: 1200 };
  const newIds = [
    'board:royal_crimson',
    'board:cherry_blossom',
    'board:midnight_indigo',
    'board:cyber_carbon',
    'board:oceanic_teal',
    'board:sunset_terracotta',
    'board:arctic_frost',
    'board:imperial_amethyst',
    'board:lotus_jade',
    'board:champagne_bronze',
    'pieces:ivory_walnut',
    'pieces:jade_emperor',
    'pieces:obsidian_ruby',
    'pieces:sapphire_silver',
    'pieces:rose_copper',
    'pieces:frost_crystal',
    'pieces:imperial_bronze',
    'sound:blitz_percussion',
    'sound:crystal_chime',
    'sound:grandmaster_felt',
    'sound:bamboo_tap',
    'sound:vinyl_snap',
    'sound:brass_bell',
    'sound:thunder_board',
    'animation:emerald_surge',
    'animation:royal_lightning',
    'animation:sapphire_nova',
    'animation:amber_comet',
    'animation:aurora_pulse',
    'animation:solar_crown',
  ];
  let wallet = richWallet;
  let owned = [...DEFAULT_OWNED_SHOP_ITEMS];
  for (const id of newIds) {
    const res = purchaseShopItem(wallet, owned, id);
    assert.equal(res.purchased, true, `Expected ${id} to be purchasable with Coins/Gems`);
    wallet = res.nextWallet;
    owned = res.nextOwnedIds;
  }
});
