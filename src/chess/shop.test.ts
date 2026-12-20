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

test('purchaseShopItem deducts rebalanced coins or gems once and blocks insufficient balance', () => {
  const wallet = { ...INITIAL_PLAYER_WALLET, coins: 700, gems: 150 };

  // Buy Slate board (450 coins)
  const boardBuy = purchaseShopItem(wallet, DEFAULT_OWNED_SHOP_ITEMS, 'board:slate');
  assert.equal(boardBuy.purchased, true);
  assert.equal(boardBuy.nextWallet.coins, 250);
  assert.equal(boardBuy.nextWallet.gems, 150);
  assert.equal(boardBuy.nextOwnedIds.includes('board:slate'), true);

  // Insufficient coins for Obsidian Gold (1200 coins)
  const tooExpensive = purchaseShopItem(
    boardBuy.nextWallet,
    boardBuy.nextOwnedIds,
    'board:obsidian_gold',
  );
  assert.equal(tooExpensive.purchased, false);
  assert.equal(tooExpensive.nextWallet.coins, 250);

  // Buy Cinema Reel Impact Pack (120 gems)
  const animBuy = purchaseShopItem(
    boardBuy.nextWallet,
    boardBuy.nextOwnedIds,
    'animation:cinema_reel',
  );
  assert.equal(animBuy.purchased, true);
  assert.equal(animBuy.nextWallet.gems, 30);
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

test('all 57 shop items across all 4 categories including 12 new prestige cosmetics can be unlocked', () => {
  assert.equal(SHOP_ITEMS.length, 57);
  const richWallet = { ...INITIAL_PLAYER_WALLET, coins: 60000, gems: 6000 };
  const addedIds = [
    'board:vintage_mahogany',
    'board:emerald_obsidian',
    'board:gilded_marble',
    'board:grandmaster_noir',
    'pieces:onyx_ivory',
    'pieces:amethyst_crown',
    'pieces:gilded_platinum',
    'sound:oak_tournament',
    'sound:porcelain_click',
    'sound:imperial_gong',
    'animation:crimson_eclipse',
    'animation:obsidian_legend',
  ];
  let wallet = richWallet;
  let owned = [...DEFAULT_OWNED_SHOP_ITEMS];
  for (const id of addedIds) {
    const res = purchaseShopItem(wallet, owned, id);
    assert.equal(res.purchased, true, `Expected ${id} to be purchasable`);
    wallet = res.nextWallet;
    owned = res.nextOwnedIds;
  }

  // Ensure every non-starter item is priced above 0 and unique
  const seen = new Set<string>();
  for (const item of SHOP_ITEMS) {
    assert.equal(seen.has(item.id), false, `Duplicate shop item id ${item.id}`);
    seen.add(item.id);
    if (!DEFAULT_OWNED_SHOP_ITEMS.includes(item.id)) {
      assert.ok(item.price > 0, `Expected paid item ${item.id} to have positive price`);
    }
  }
});
