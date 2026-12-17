import { useEffect, useState } from 'react';
import { toast } from 'sonner';
import { logger } from '../lib/logger';
import { buildPurchaseFormFromInventoryMatch, emptyPurchaseForm } from '../lib/shoppingDefaults';
import { fetchInventoryPurchaseMatch, fetchShoppingSuggestions } from '../repositories/inventoryRepository';
import { cancelManualShoppingItem, createManualShoppingItem, fetchManualShoppingItems } from '../repositories/shoppingRepository';
import { completeManualShoppingItemWithInventory } from '../services/shoppingService';
import type { CompleteManualShoppingItemForm, HistoryItem, ManualShoppingItem, ShoppingListItem, ZeroStockLocation } from '../types/domain';

const getOfflineShoppingCacheKey = (unidadeId: string) => `ordo_domus_shopping_cache_${unidadeId}`;

interface OfflineShoppingSnapshot {
  shoppingItems: ShoppingListItem[];
  manualShoppingItems: ManualShoppingItem[];
  zeroStockLocations: ZeroStockLocation[];
}

function readOfflineShoppingSnapshot(unidadeId?: string): OfflineShoppingSnapshot | null {
  if (!unidadeId || typeof window === 'undefined') return null;
  try {
    const raw = window.localStorage.getItem(getOfflineShoppingCacheKey(unidadeId));
    if (!raw) return null;
    const parsed = JSON.parse(raw) as Partial<OfflineShoppingSnapshot>;
    return {
      shoppingItems: Array.isArray(parsed.shoppingItems) ? parsed.shoppingItems : [],
      manualShoppingItems: Array.isArray(parsed.manualShoppingItems) ? parsed.manualShoppingItems : [],
      zeroStockLocations: Array.isArray(parsed.zeroStockLocations) ? parsed.zeroStockLocations : [],
    };
  } catch {
    return null;
  }
}

function writeOfflineShoppingSnapshot(unidadeId: string, snapshot: OfflineShoppingSnapshot) {
  if (typeof window === 'undefined') return;
  try {
    window.localStorage.setItem(getOfflineShoppingCacheKey(unidadeId), JSON.stringify(snapshot));
  } catch {
    // Ignore storage quota errors
  }
}

export function useShoppingList(unidadeId: string | undefined, enabled: boolean, onActionRecorded?: (item: HistoryItem) => void) {
  const cached = readOfflineShoppingSnapshot(unidadeId);
  const [shoppingItems, setShoppingItems] = useState<ShoppingListItem[]>(() => cached?.shoppingItems ?? []);
  const [manualShoppingItems, setManualShoppingItems] = useState<ManualShoppingItem[]>(() => cached?.manualShoppingItems ?? []);
  const [zeroStockLocations, setZeroStockLocations] = useState<ZeroStockLocation[]>(() => cached?.zeroStockLocations ?? []);
  const [isShoppingListLoading, setIsShoppingListLoading] = useState(false);
  const [isSavingManualItem, setIsSavingManualItem] = useState(false);
  const [isCompletingManualItemId, setIsCompletingManualItemId] = useState<string | null>(null);

  const carregarListaDeCompras = async () => {
    if (!unidadeId) return;

    setIsShoppingListLoading(true);
    let nextShoppingItems = shoppingItems;
    let nextZeroStock = zeroStockLocations;
    let nextManualItems = manualShoppingItems;
    let anyLoaded = false;

    try {
      const result = await fetchShoppingSuggestions(unidadeId);
      nextShoppingItems = result.items;
      nextZeroStock = result.zeroStockLocations;
      setShoppingItems(result.items);
      setZeroStockLocations(result.zeroStockLocations);
      anyLoaded = true;
    } catch {
      logger.warn('Falha ao carregar lista de compras; mantendo cache offline local.');
    }

    try {
      const manualItems = await fetchManualShoppingItems(unidadeId);
      nextManualItems = manualItems;
      setManualShoppingItems(manualItems);
      anyLoaded = true;
    } catch {
      logger.warn('Itens manuais da lista de compras indisponiveis; mantendo cache offline local.');
    } finally {
      if (anyLoaded) {
        writeOfflineShoppingSnapshot(unidadeId, {
          shoppingItems: nextShoppingItems,
          manualShoppingItems: nextManualItems,
          zeroStockLocations: nextZeroStock,
        });
      }
      setIsShoppingListLoading(false);
    }
  };

  const adicionarItemManual = async (nome: string, quantidade: number, observacao = '') => {
    if (!unidadeId) return;
    const cleanName = nome.trim();
    if (!cleanName) {
      toast.error('Informe o item para adicionar.');
      return;
    }

    setIsSavingManualItem(true);
    try {
      const item = await createManualShoppingItem({
        unidadeId,
        nome: cleanName,
        quantidade: Math.max(1, quantidade),
        observacao,
      });
      setManualShoppingItems((current) => [item, ...current]);
      toast.success('Item adicionado à lista.');
    } catch {
      logger.warn('Falha ao adicionar item manual na lista de compras.');
      toast.error('Não foi possível adicionar o item.');
    } finally {
      setIsSavingManualItem(false);
    }
  };

  const cancelarItemManual = async (id: string) => {
    try {
      await cancelManualShoppingItem(id);
      setManualShoppingItems((current) => current.filter((item) => item.id !== id));
      toast.success('Item removido da lista.');
    } catch {
      logger.warn('Falha ao remover item manual da lista de compras.');
      toast.error('Não foi possível remover o item.');
    }
  };

  const concluirCompraManual = async (item: ManualShoppingItem, form: CompleteManualShoppingItemForm) => {
    if (!unidadeId) return;

    setIsCompletingManualItemId(item.id);
    try {
      const historyItem = await completeManualShoppingItemWithInventory({
        unidadeId,
        item,
        ...form,
      });
      setManualShoppingItems((current) => current.filter((manualItem) => manualItem.id !== item.id));
      if (onActionRecorded) {
        onActionRecorded(historyItem);
      }
      toast.success('Compra adicionada ao inventário.');
    } catch {
      logger.warn('Falha ao concluir compra manual.');
      toast.error('Não foi possível concluir a compra.');
    } finally {
      setIsCompletingManualItemId(null);
    }
  };

  const prepararCompraManual = async (item: ManualShoppingItem): Promise<CompleteManualShoppingItemForm> => {
    if (!unidadeId) return emptyPurchaseForm(item.quantidade);

    try {
      const match = await fetchInventoryPurchaseMatch(unidadeId, item.nome);
      return buildPurchaseFormFromInventoryMatch(match, item.quantidade);
    } catch {
      logger.warn('Falha ao buscar dados existentes para compra manual.');
      return emptyPurchaseForm(item.quantidade);
    }
  };

  useEffect(() => {
    if (enabled) {
      carregarListaDeCompras();
    }
  }, [enabled, unidadeId]);

  return {
    shoppingItems,
    manualShoppingItems,
    zeroStockLocations,
    isShoppingListLoading,
    isSavingManualItem,
    isCompletingManualItemId,
    carregarListaDeCompras,
    adicionarItemManual,
    cancelarItemManual,
    concluirCompraManual,
    prepararCompraManual,
  };
}
