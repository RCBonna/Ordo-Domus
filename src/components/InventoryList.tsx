import { motion, AnimatePresence } from 'motion/react';
import { Search, ChevronLeft, ChevronRight, Filter, Table as TableIcon, X, PackagePlus, ShoppingCart } from 'lucide-react';
import { Input } from '@/components/ui/input';
import { Button } from '@/components/ui/button';
import { Skeleton } from '@/components/ui/skeleton';
import { InventoryCard } from './InventoryCard';
import { formatarTexto } from '@/src/lib/utils';
import type { EditableInventoryItem, InventoryExpiryFilter, InventoryItem } from '../types/domain';

interface InventoryListProps {
  inventory: InventoryItem[];
  searchTerm: string;
  setSearchTerm: (term: string) => void;
  categoryFilter: string;
  setCategoryFilter: (term: string) => void;
  roomFilter: string;
  setRoomFilter: (term: string) => void;
  expiryFilter: InventoryExpiryFilter;
  setExpiryFilter: (filter: InventoryExpiryFilter) => void;
  inventoryPage: number;
  setInventoryPage: (page: number) => void;
  inventoryPageSize: number;
  setInventoryPageSize: (pageSize: number) => void;
  inventoryTotal: number;
  clearInventoryFilters: () => void;
  isInventoryLoading: boolean;
  hasLoadedInventory?: boolean;
  isConsumoMode: boolean;
  canModify?: boolean;
  editingItemId: string | null;
  editingItemData: EditableInventoryItem | null;
  savingItemId: string | null;
  onNavigateToEntry?: () => void;
  onEdit: (item: InventoryItem) => void;
  onCancelEdit: () => void;
  onUpdate: () => void;
  onDelete: (id: string) => void;
  onConsume: (item: InventoryItem) => void;
  setEditingItemData: (data: EditableInventoryItem) => void;
}

export function InventoryList({
  inventory,
  searchTerm,
  setSearchTerm,
  categoryFilter,
  setCategoryFilter,
  roomFilter,
  setRoomFilter,
  expiryFilter,
  setExpiryFilter,
  inventoryPage,
  setInventoryPage,
  inventoryPageSize,
  setInventoryPageSize,
  inventoryTotal,
  clearInventoryFilters,
  isInventoryLoading,
  hasLoadedInventory = true,
  isConsumoMode,
  canModify = true,
  editingItemId,
  editingItemData,
  savingItemId,
  onNavigateToEntry,
  onEdit,
  onCancelEdit,
  onUpdate,
  onDelete,
  onConsume,
  setEditingItemData
}: InventoryListProps) {
  const totalPages = Math.max(1, Math.ceil(inventoryTotal / inventoryPageSize));
  const hasActiveFilters = Boolean(searchTerm.trim() || categoryFilter.trim() || roomFilter.trim() || expiryFilter !== 'todos');
  const firstItem = inventoryTotal === 0 ? 0 : (inventoryPage - 1) * inventoryPageSize + 1;
  const lastItem = Math.min(inventoryPage * inventoryPageSize, inventoryTotal);
  const isInitialLoading = isInventoryLoading && !hasLoadedInventory && inventory.length === 0;
  const isUnitCompletelyEmpty = hasLoadedInventory && !isInventoryLoading && inventoryTotal === 0 && !hasActiveFilters;

  const counterLabel = isInitialLoading
    ? 'Sincronizando estoque...'
    : isUnitCompletelyEmpty
      ? 'Estoque vazio'
      : inventoryTotal === 1
        ? '1 item encontrado'
        : `${inventoryTotal} itens encontrados`;

  // Agrupar por cômodo
  const groupedInventory = inventory.reduce<Record<string, InventoryItem[]>>((acc, item) => {
    const comodo = formatarTexto(item.comodo) || 'Outros';
    if (!acc[comodo]) acc[comodo] = [];
    acc[comodo].push(item);
    return acc;
  }, {});

  return (
    <motion.div 
      initial={{ opacity: 0 }}
      animate={{ opacity: 1 }}
      transition={{ duration: 0.18 }}
      className="space-y-6"
    >
      <div className="flex flex-col md:flex-row gap-4 items-center justify-between">
        <div className="relative w-full md:max-w-md group">
          <Search className="absolute left-4 top-1/2 -translate-y-1/2 w-5 h-5 text-slate-400 group-focus-within:text-primary transition-colors dark:text-muted-foreground" />
          <Input 
            placeholder="Buscar por nome, categoria ou cômodo..."
            className="pl-12 h-12 rounded-2xl bg-white border-slate-200 focus-visible:ring-primary/20 text-base dark:border-border dark:bg-card"
            value={searchTerm}
            onChange={(e) => setSearchTerm(e.target.value)}
          />
        </div>
        <div className="flex items-center gap-2.5 text-slate-500 text-xs font-bold uppercase tracking-wider dark:text-muted-foreground">
          <TableIcon className="w-4 h-4 shrink-0" />
          <span>{counterLabel}</span>
        </div>
      </div>

      {!isUnitCompletelyEmpty && (
        <div className="grid grid-cols-1 md:grid-cols-[1fr_1fr_220px_auto] gap-3 items-center bg-white rounded-2xl border border-slate-200/80 p-4 dark:border-border dark:bg-card">
          <div className="relative group">
            <Filter className="absolute left-4 top-1/2 -translate-y-1/2 w-4 h-4 text-slate-400 group-focus-within:text-primary transition-colors dark:text-muted-foreground" />
            <Input
              placeholder="Filtrar categoria exata..."
              className="pl-11 h-11 rounded-xl bg-slate-50 border-slate-200/70 text-sm font-semibold dark:border-border dark:bg-muted"
              value={categoryFilter}
              onChange={(e) => setCategoryFilter(e.target.value)}
            />
          </div>
          <div className="relative group">
            <Filter className="absolute left-4 top-1/2 -translate-y-1/2 w-4 h-4 text-slate-400 group-focus-within:text-primary transition-colors dark:text-muted-foreground" />
            <Input
              placeholder="Filtrar cômodo exato..."
              className="pl-11 h-11 rounded-xl bg-slate-50 border-slate-200/70 text-sm font-semibold dark:border-border dark:bg-muted"
              value={roomFilter}
              onChange={(e) => setRoomFilter(e.target.value)}
            />
          </div>
          <select
            value={expiryFilter}
            onChange={(e) => setExpiryFilter(e.target.value as InventoryExpiryFilter)}
            className="h-11 rounded-xl bg-slate-50 border border-slate-200/70 px-4 text-sm font-bold text-slate-700 outline-none focus:ring-2 focus:ring-primary/20 dark:border-border dark:bg-muted dark:text-foreground"
          >
            <option value="todos">Todas validades</option>
            <option value="vencidos">Vencidos</option>
            <option value="vence_7">Vence em 7 dias</option>
            <option value="vence_30">Vence em 30 dias</option>
            <option value="sem_validade">Sem validade</option>
            <option value="estoque_critico">Estoque crítico</option>
          </select>
          <Button
            type="button"
            variant="outline"
            onClick={clearInventoryFilters}
            disabled={!hasActiveFilters}
            className="h-11 rounded-xl font-bold"
          >
            <X className="w-4 h-4 mr-2" />
            Limpar
          </Button>
        </div>
      )}

      {isInitialLoading || (isInventoryLoading && inventory.length === 0) ? (
        <div
          className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-6"
          aria-busy="true"
          aria-label="Carregando itens do inventário"
        >
          {[0, 1, 2].map((index) => (
            <div
              key={index}
              className="rounded-2xl border border-slate-200/80 bg-white p-6 space-y-4 dark:border-border dark:bg-card"
            >
              <div className="flex items-start justify-between gap-4">
                <div className="space-y-2 flex-1">
                  <Skeleton className="h-5 w-3/5 rounded-lg motion-reduce:animate-none" />
                  <Skeleton className="h-4 w-2/5 rounded-lg motion-reduce:animate-none" />
                </div>
                <Skeleton className="h-10 w-12 rounded-xl motion-reduce:animate-none" />
              </div>
              <div className="pt-2 space-y-2">
                <Skeleton className="h-4 w-4/5 rounded-lg motion-reduce:animate-none" />
                <Skeleton className="h-4 w-1/2 rounded-lg motion-reduce:animate-none" />
              </div>
            </div>
          ))}
        </div>
      ) : inventory.length === 0 ? (
        <div className="rounded-2xl border border-dashed border-slate-200 bg-white px-6 py-16 text-center dark:border-border dark:bg-card">
          <div className="mx-auto mb-5 flex h-14 w-14 items-center justify-center rounded-2xl bg-primary/10 text-primary">
            {hasActiveFilters ? (
              <Search className="h-6 w-6" />
            ) : isConsumoMode ? (
              <ShoppingCart className="h-6 w-6" />
            ) : (
              <PackagePlus className="h-6 w-6" />
            )}
          </div>

          <h3 className="text-xl font-black tracking-tight text-slate-900 mb-2 dark:text-foreground [text-wrap:balance]">
            {hasActiveFilters
              ? 'Nenhum item corresponde aos filtros'
              : isConsumoMode
                ? 'Sem itens disponíveis para consumo'
                : 'Seu inventário ainda está vazio'}
          </h3>

          <p className="mx-auto max-w-[56ch] text-sm leading-relaxed text-slate-600 dark:text-muted-foreground [text-wrap:pretty]">
            {hasActiveFilters
              ? 'Não encontramos produtos com os critérios informados. Ajuste o termo buscado ou limpe os filtros ativos para listar todos os itens da unidade.'
              : isConsumoMode
                ? 'Esta unidade ainda não possui itens cadastrados no estoque. Registre os primeiros produtos na aba Entrada para habilitar a baixa rápida por aqui.'
                : 'Cadastre os primeiros itens desta unidade por texto, áudio, cupom fiscal ou foto para organizá-los por cômodo e acompanhar validades.'}
          </p>

          <div className="mt-6 flex items-center justify-center gap-3">
            {hasActiveFilters ? (
              <Button
                type="button"
                variant="outline"
                onClick={clearInventoryFilters}
                className="h-11 rounded-xl px-5 font-bold"
              >
                <X className="w-4 h-4 mr-2" />
                Limpar filtros
              </Button>
            ) : onNavigateToEntry ? (
              <Button
                type="button"
                onClick={onNavigateToEntry}
                className="h-11 rounded-xl px-6 font-bold"
              >
                <PackagePlus className="w-4 h-4 mr-2" />
                {isConsumoMode ? 'Ir para Entrada' : 'Adicionar primeiros itens'}
              </Button>
            ) : null}
          </div>
        </div>
      ) : (
        <div className="space-y-12">
          {Object.entries(groupedInventory).map(([comodo, itens]) => (
            <div key={comodo} className="space-y-6">
              <div className="flex items-center gap-3 ml-2">
                <div className="w-8 h-8 rounded-xl bg-primary/10 flex items-center justify-center text-primary">
                  <ChevronRight className="w-5 h-5" />
                </div>
                <h2 className="text-xl font-black text-slate-800 tracking-tight flex items-center gap-2 dark:text-foreground">
                  {comodo}
                  <span className="text-xs font-bold text-slate-500 bg-slate-100 px-2 py-0.5 rounded-full border border-slate-200/80 dark:border-border dark:bg-muted dark:text-muted-foreground">
                    {itens.length}
                  </span>
                </h2>
                <div className="h-px flex-1 bg-slate-200/70 dark:bg-border" />
              </div>

              <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-6">
                <AnimatePresence mode="popLayout">
                  {itens.map((item) => (
                    <InventoryCard 
                      key={item.id}
                      item={item}
                      isEditing={editingItemId === item.id}
                      isConsumoMode={isConsumoMode}
                      canModify={canModify}
                      editingItemData={editingItemData}
                      isSaving={savingItemId === item.id}
                      isAnyItemSaving={Boolean(savingItemId)}
                      onEdit={onEdit}
                      onCancelEdit={onCancelEdit}
                      onUpdate={onUpdate}
                      onDelete={onDelete}
                      onConsume={onConsume}
                      setEditingItemData={setEditingItemData}
                    />
                  ))}
                </AnimatePresence>
              </div>
            </div>
          ))}
        </div>
      )}

      {inventoryTotal > 0 && (
        <div className="flex flex-col md:flex-row gap-4 items-center justify-between bg-white rounded-2xl border border-slate-200/80 p-4 dark:border-border dark:bg-card">
          <div className="text-xs font-bold text-slate-500 uppercase tracking-wider dark:text-muted-foreground">
            {isInventoryLoading ? 'Atualizando...' : `Mostrando ${firstItem}–${lastItem} de ${inventoryTotal}`}
          </div>
          <div className="flex items-center gap-3">
            <select
              value={inventoryPageSize}
              onChange={(e) => setInventoryPageSize(Number(e.target.value))}
              className="h-10 rounded-xl bg-slate-50 border border-slate-200/70 px-3 text-xs font-bold text-slate-700 outline-none focus:ring-2 focus:ring-primary/20 dark:border-border dark:bg-muted dark:text-foreground"
            >
              <option value={12}>12 por página</option>
              <option value={24}>24 por página</option>
              <option value={48}>48 por página</option>
            </select>
            <Button
              type="button"
              variant="outline"
              size="icon"
              className="rounded-xl"
              disabled={inventoryPage <= 1 || isInventoryLoading}
              onClick={() => setInventoryPage(Math.max(1, inventoryPage - 1))}
            >
              <ChevronLeft className="w-4 h-4" />
            </Button>
            <span className="text-xs font-bold text-slate-600 min-w-20 text-center tabular-nums dark:text-muted-foreground">
              {inventoryPage} / {totalPages}
            </span>
            <Button
              type="button"
              variant="outline"
              size="icon"
              className="rounded-xl"
              disabled={inventoryPage >= totalPages || isInventoryLoading}
              onClick={() => setInventoryPage(Math.min(totalPages, inventoryPage + 1))}
            >
              <ChevronRight className="w-4 h-4" />
            </Button>
          </div>
        </div>
      )}
    </motion.div>
  );
}
