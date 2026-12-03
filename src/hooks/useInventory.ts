import { useCallback, useEffect, useRef, useState } from 'react';
import { toast } from 'sonner';
import { logger } from '../lib/logger';
import { formatarData, formatarTexto, getErrorMessage, normalizarCategoria } from '../lib/utils';
import { fetchInventoryPage } from '../repositories/inventoryRepository';
import {
  consumeInventoryItemWithAudit,
  deleteInventoryItemWithAudit,
  undoConsumeInventoryItemWithAudit,
  updateInventoryItemWithAudit,
} from '../services/inventoryService';
import type { EditableInventoryItem, HistoryItem, InventoryExpiryFilter, InventoryItem } from '../types/domain';

const INVENTORY_LOAD_TIMEOUT_MS = 12000;

async function withInventoryTimeout<T>(promise: Promise<T>): Promise<T> {
  return Promise.race([
    promise,
    new Promise<T>((_, reject) => {
      window.setTimeout(() => reject(new Error('Tempo limite ao carregar inventario.')), INVENTORY_LOAD_TIMEOUT_MS);
    }),
  ]);
}

export function useInventory(unidadeId: string | undefined, onActionRecorded?: (item: HistoryItem) => void) {
  const [fullInventory, setFullInventory] = useState<InventoryItem[]>([]);
  const [isInventoryLoading, setIsInventoryLoading] = useState(false);
  const [hasLoadedInventory, setHasLoadedInventory] = useState(false);
  const loadRequestId = useRef(0);
  const lastLoadedQueryKeyRef = useRef<string>('');
  const [searchTerm, setSearchTerm] = useState('');
  const [categoryFilter, setCategoryFilterState] = useState('');
  const [roomFilter, setRoomFilterState] = useState('');
  const [expiryFilter, setExpiryFilterState] = useState<InventoryExpiryFilter>('todos');
  const [inventoryPage, setInventoryPage] = useState(1);
  const [inventoryPageSize, setInventoryPageSize] = useState(24);
  const [inventoryTotal, setInventoryTotal] = useState(0);
  const [editingItemId, setEditingItemId] = useState<string | null>(null);
  const [editingItemData, setEditingItemData] = useState<EditableInventoryItem | null>(null);
  const [savingItemId, setSavingItemId] = useState<string | null>(null);

  useEffect(() => {
    loadRequestId.current += 1;
    lastLoadedQueryKeyRef.current = '';
    setFullInventory([]);
    setInventoryTotal(0);
    setHasLoadedInventory(false);
    setIsInventoryLoading(false);
  }, [unidadeId]);

  const invalidateInventoryCache = useCallback(() => {
    lastLoadedQueryKeyRef.current = '';
  }, []);

  const resetToFirstPage = () => setInventoryPage(1);

  const updateSearchTerm = (term: string) => {
    setSearchTerm(term);
    resetToFirstPage();
  };

  const setCategoryFilter = (value: string) => {
    setCategoryFilterState(value);
    resetToFirstPage();
  };

  const setRoomFilter = (value: string) => {
    setRoomFilterState(value);
    resetToFirstPage();
  };

  const setExpiryFilter = (value: InventoryExpiryFilter) => {
    setExpiryFilterState(value);
    resetToFirstPage();
  };

  const updateInventoryPageSize = (value: number) => {
    setInventoryPageSize(value);
    resetToFirstPage();
  };

  const clearInventoryFilters = () => {
    setSearchTerm('');
    setCategoryFilterState('');
    setRoomFilterState('');
    setExpiryFilterState('todos');
    resetToFirstPage();
  };

  const carregarInventarioCompleto = async (silent = false) => {
    if (!unidadeId) return;
    const queryKey = `${unidadeId}|${searchTerm.trim()}|${categoryFilter.trim()}|${roomFilter.trim()}|${expiryFilter}|${inventoryPage}|${inventoryPageSize}`;
    const alreadyLoadedSameQuery = hasLoadedInventory && lastLoadedQueryKeyRef.current === queryKey;
    const shouldRunSilently = silent || alreadyLoadedSameQuery;

    const requestId = loadRequestId.current + 1;
    loadRequestId.current = requestId;

    if (!shouldRunSilently) {
      setIsInventoryLoading(true);
    }

    try {
      const { items, total } = await withInventoryTimeout(fetchInventoryPage({
        unidadeId,
        searchTerm,
        categoryFilter,
        roomFilter,
        expiryFilter,
        page: inventoryPage,
        pageSize: inventoryPageSize,
      }));

      if (requestId !== loadRequestId.current) return;

      setFullInventory(items);
      setInventoryTotal(total);
      setHasLoadedInventory(true);
      lastLoadedQueryKeyRef.current = queryKey;
    } catch {
      if (requestId !== loadRequestId.current) return;
      logger.warn('Falha ao carregar inventario.');
      setHasLoadedInventory(true);
      if (!shouldRunSilently) {
        toast.error('Não foi possível carregar o inventário. Tente novamente.');
      }
    } finally {
      if (requestId === loadRequestId.current) {
        setIsInventoryLoading(false);
      }
    }
  };

  const handleStartEdit = (item: InventoryItem) => {
    if (savingItemId) return;
    setEditingItemId(item.id);
    setEditingItemData({ ...item });
  };

  const handleCancelEdit = () => {
    if (savingItemId) return;
    setEditingItemId(null);
    setEditingItemData(null);
  };

  const handleUpdateItem = async () => {
    if (!editingItemId || !editingItemData || !unidadeId) return;
    if (savingItemId) return;
    
    // Buscar dados atuais para comparar se houve mudança de quantidade
    const originalItem = fullInventory.find(i => i.id === editingItemId);

    setSavingItemId(editingItemId);
    try {
      const historyItem = await updateInventoryItemWithAudit({
        unidadeId,
        itemId: editingItemId,
        editingItemData,
        originalItem,
      });

      if (onActionRecorded) {
        onActionRecorded(historyItem);
      }

      setFullInventory((current) => current.map((item) => {
        if (item.id !== editingItemId) return item;
        return {
          ...item,
          nome: formatarTexto(editingItemData.nome),
          categoria: normalizarCategoria(editingItemData.categoria),
          comodo: formatarTexto(editingItemData.comodo),
          armario: formatarTexto(editingItemData.armario),
          caixa: formatarTexto(editingItemData.caixa),
          quantidade: editingItemData.quantidade ?? 0,
          validade: formatarData(editingItemData.validade),
          validade_date: null,
        };
      }));
      setEditingItemId(null);
      setEditingItemData(null);
      toast.success("Item atualizado e registrado.");
      void carregarInventarioCompleto(true);
    } catch (error) {
      const msg = getErrorMessage(error, 'Erro ao salvar alterações.');
      logger.warn(`Falha ao atualizar item de inventario: ${msg}`);
      toast.error(msg);
    } finally {
      setSavingItemId(null);
    }
  };

  const handleDeleteItem = async (id: string) => {
    const item = fullInventory.find(i => i.id === id);
    if (!item || !unidadeId) return;
    
    try {
      const historyItem = await deleteInventoryItemWithAudit({
        unidadeId,
        item,
      });

      if (onActionRecorded) {
        onActionRecorded(historyItem);
      }

      await carregarInventarioCompleto(true);
      toast.success("Item removido e exclusão registrada.");
    } catch (error) {
      const msg = getErrorMessage(error, 'Erro ao excluir item.');
      logger.warn(`Falha ao excluir item de inventario: ${msg}`);
      toast.error(msg);
    }
  };

  const handleConsumeItem = async (item: InventoryItem) => {
    if (item.quantidade <= 0) {
      toast.error("Quantidade já está em zero.");
      return;
    }
    try {
      if (!unidadeId) return;
      const historyItem = await consumeInventoryItemWithAudit({
        unidadeId,
        item,
      });

      if (onActionRecorded) {
        onActionRecorded(historyItem);
      }

      toast.success(`Consumido 1 unid. de ${item.nome}`, {
        action: {
          label: "Desfazer",
          onClick: () => handleUndoConsume(item)
        }
      });
      await carregarInventarioCompleto(true);
    } catch (error) {
      const msg = getErrorMessage(error, 'Erro ao registrar consumo.');
      logger.warn(`Falha ao registrar consumo de item: ${msg}`);
      toast.error(msg);
    }
  };

  const handleUndoConsume = async (item: InventoryItem) => {
    try {
      if (!unidadeId) return;
      const historyItem = await undoConsumeInventoryItemWithAudit({
        unidadeId,
        item,
      });

      if (onActionRecorded) {
        onActionRecorded(historyItem);
      }

      toast.success("Consumo desfeito e registrado.");
      await carregarInventarioCompleto(true);
    } catch (error) {
      const msg = getErrorMessage(error, 'Não foi possível desfazer.');
      logger.warn(`Falha ao desfazer consumo de item: ${msg}`);
      toast.error(msg);
    }
  };

  return {
    fullInventory,
    isInventoryLoading,
    hasLoadedInventory,
    invalidateInventoryCache,
    searchTerm,
    setSearchTerm: updateSearchTerm,
    categoryFilter,
    setCategoryFilter,
    roomFilter,
    setRoomFilter,
    expiryFilter,
    setExpiryFilter,
    inventoryPage,
    setInventoryPage,
    inventoryPageSize,
    setInventoryPageSize: updateInventoryPageSize,
    inventoryTotal,
    clearInventoryFilters,
    editingItemId,
    editingItemData,
    savingItemId,
    setEditingItemData,
    carregarInventarioCompleto,
    handleStartEdit,
    handleCancelEdit,
    handleUpdateItem,
    handleDeleteItem,
    handleConsumeItem
  };
}
