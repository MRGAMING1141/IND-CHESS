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
});

test('purchaseShopItem deducts coins or gems once and blocks insufficient balance', () => {
  const wallet = { ...INITIAL_PLAYER_WALLET, coins: 200, gems: 35 };

  // Buy Slate board (120 coins)
  const boardBuy = purchaseShopItem(wallet, DEFAULT_OWNED_SHOP_ITEMS, 'board:slate');
  assert.equal(boardBuy.purchased, true);
  assert.equal(boardBuy.nextWallet.coins, 80);
  assert.equal(boardBuy.nextWallet.gems, 35);
  assert.equal(boardBuy.nextOwnedIds.includes('board:slate'), true);

  // Insufficient coins for Obsidian Gold (260 coins)
  const tooExpensive = purchaseShopItem(
    boardBuy.nextWallet,
    boardBuy.nextOwnedIds,
    'board:obsidian_gold',
  );
  assert.equal(tooExpensive.purchased, false);
  assert.equal(tooExpensive.nextWallet.coins, 80);

  // Buy Cinema Reel Impact Pack (30 gems)
  const animBuy = purchaseShopItem(
    boardBuy.nextWallet,
    boardBuy.nextOwnedIds,
    'animation:cinema_reel',
  );
  assert.equal(animBuy.purchased, true);
  assert.equal(animBuy.nextWallet.gems, 5);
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
