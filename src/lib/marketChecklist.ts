export interface MarketChecklistState {
  isMarketMode: boolean;
  checkedKeys: string[];
  quantities: Record<string, number>;
}

const DEFAULT_STATE: MarketChecklistState = {
  isMarketMode: false,
  checkedKeys: [],
  quantities: {},
};

function getStorageKey(unidadeId: string): string {
  return `ordo-domus:market-cart:${unidadeId}`;
}

export function loadMarketChecklist(unidadeId: string | undefined): MarketChecklistState {
  if (!unidadeId || typeof window === 'undefined') return { ...DEFAULT_STATE };
  try {
    const raw = window.localStorage.getItem(getStorageKey(unidadeId));
    if (!raw) return { ...DEFAULT_STATE };
    const parsed = JSON.parse(raw) as Partial<MarketChecklistState>;
    return {
      isMarketMode: Boolean(parsed.isMarketMode),
      checkedKeys: Array.isArray(parsed.checkedKeys) ? parsed.checkedKeys.filter((k) => typeof k === 'string') : [],
      quantities: parsed.quantities && typeof parsed.quantities === 'object' ? parsed.quantities : {},
    };
  } catch {
    return { ...DEFAULT_STATE };
  }
}

export function saveMarketChecklist(unidadeId: string | undefined, state: MarketChecklistState): void {
  if (!unidadeId || typeof window === 'undefined') return;
  try {
    window.localStorage.setItem(getStorageKey(unidadeId), JSON.stringify(state));
  } catch {
    // Ignora falha de quota em modo privado
  }
}

export function toggleMarketItem(state: MarketChecklistState, key: string): MarketChecklistState {
  const exists = state.checkedKeys.includes(key);
  return {
    ...state,
    checkedKeys: exists
      ? state.checkedKeys.filter((item) => item !== key)
      : [...state.checkedKeys, key],
  };
}

export function setMarketItemQuantity(
  state: MarketChecklistState,
  key: string,
  quantity: number,
): MarketChecklistState {
  const safeQty = Math.max(1, Math.round(quantity || 1));
  return {
    ...state,
    quantities: {
      ...state.quantities,
      [key]: safeQty,
    },
  };
}

export function removeMarketKeys(state: MarketChecklistState, keysToRemove: string[]): MarketChecklistState {
  const removeSet = new Set(keysToRemove);
  const nextQuantities = { ...state.quantities };
  for (const k of keysToRemove) {
    delete nextQuantities[k];
  }
  return {
    ...state,
    checkedKeys: state.checkedKeys.filter((k) => !removeSet.has(k)),
    quantities: nextQuantities,
  };
}
