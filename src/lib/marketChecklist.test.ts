import { describe, expect, it } from 'vitest';
import {
  removeMarketKeys,
  setMarketItemQuantity,
  toggleMarketItem,
  type MarketChecklistState,
} from './marketChecklist';

describe('marketChecklist', () => {
  const base: MarketChecklistState = {
    isMarketMode: true,
    checkedKeys: [],
    quantities: {},
  };

  it('toggles checked keys cleanly', () => {
    const added = toggleMarketItem(base, 'auto:leite');
    expect(added.checkedKeys).toEqual(['auto:leite']);
    const removed = toggleMarketItem(added, 'auto:leite');
    expect(removed.checkedKeys).toEqual([]);
  });

  it('clamps quantity to at least 1 and removes completed keys', () => {
    const withQty = setMarketItemQuantity(toggleMarketItem(base, 'manual:1'), 'manual:1', 0);
    expect(withQty.quantities['manual:1']).toBe(1);
    const cleaned = removeMarketKeys(withQty, ['manual:1']);
    expect(cleaned.checkedKeys).toEqual([]);
    expect(cleaned.quantities['manual:1']).toBeUndefined();
  });
});
