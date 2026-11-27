import { supabase } from '../lib/supabaseClient';
import { logger } from '../lib/logger';
import { measureAsync } from '../lib/observability';
import { selectBestInventoryPurchaseMatch } from '../lib/shoppingDefaults';
import { formatarData, isReponivelParaCompras, normalizarBusca } from '../lib/utils';
import type { FinalizeReceiptImportParams, InventoryItem, InventoryPageResult, InventoryQueryParams, ShoppingListItem, ShoppingListResult, UpsertInventoryParams, UpsertInventoryResult } from '../types/domain';

const INVENTORY_MUTATION_TIMEOUT_MS = 20000;
const INVENTORY_QUERY_TIMEOUT_MS = 8000;
const escapeIlike = (value: string) => value.replace(/[%_]/g, char => `\\${char}`);

async function withInventoryOperationTimeout<T>(
  operationName: string,
  timeoutMs: number,
  operation: (signal: AbortSignal) => PromiseLike<T>,
): Promise<T> {
  const controller = new AbortController();
  let timeoutId: ReturnType<typeof setTimeout> | undefined;

  const timeoutPromise = new Promise<T>((_, reject) => {
    timeoutId = setTimeout(() => {
      controller.abort();
      reject(new Error(`Tempo limite ao executar ${operationName}.`));
    }, timeoutMs);
  });

  try {
    return await Promise.race([
      operation(controller.signal),
      timeoutPromise,
    ]);
  } finally {
    if (timeoutId) clearTimeout(timeoutId);
  }
}

async function withInventoryMutationTimeout<T>(
  operationName: string,
  operation: (signal: AbortSignal) => PromiseLike<T>,
): Promise<T> {
  return withInventoryOperationTimeout(operationName, INVENTORY_MUTATION_TIMEOUT_MS, operation);
}

interface InventoryPageRpcRow {
  id: string;
  unidade_id: string;
  nome: string;
  categoria: string | null;
  comodo: string;
  armario: string | null;
  caixa: string | null;
  validade: string | null;
  validade_date?: string | null;
  quantidade: number;
  criado_em?: string;
  deletado_em?: string | null;
  deletado_por?: string | null;
  total_count: number;
}

async function fetchInventoryPageFallback({
  unidadeId,
  searchTerm = '',
  categoryFilter = '',
  roomFilter = '',
  expiryFilter = 'todos',
  page,
  pageSize,
}: InventoryQueryParams): Promise<InventoryPageResult> {
  const from = Math.max(0, page - 1) * pageSize;
  const to = from + pageSize - 1;
  const today = new Date().toISOString().slice(0, 10);
  const in7Days = new Date(Date.now() + 7 * 24 * 60 * 60 * 1000).toISOString().slice(0, 10);
  const in30Days = new Date(Date.now() + 30 * 24 * 60 * 60 * 1000).toISOString().slice(0, 10);

  let query = supabase
    .from('itens_inventario')
    .select('*', { count: 'exact' })
    .eq('unidade_id', unidadeId)
    .is('deletado_em', null);

  const normalizedSearch = searchTerm.trim();
  if (normalizedSearch) {
    const term = `%${escapeIlike(normalizedSearch)}%`;
    query = query.or(`nome.ilike.${term},categoria.ilike.${term},comodo.ilike.${term},armario.ilike.${term},caixa.ilike.${term}`);
  }

  if (categoryFilter.trim()) {
    query = query.ilike('categoria', `%${escapeIlike(categoryFilter.trim())}%`);
  }

  if (roomFilter.trim()) {
    query = query.ilike('comodo', `%${escapeIlike(roomFilter.trim())}%`);
  }

  if (expiryFilter === 'vencidos') {
    query = query.not('validade_date', 'is', null).lt('validade_date', today);
  } else if (expiryFilter === 'vence_7') {
    query = query.not('validade_date', 'is', null).gte('validade_date', today).lte('validade_date', in7Days);
  } else if (expiryFilter === 'vence_30') {
    query = query.not('validade_date', 'is', null).gte('validade_date', today).lte('validade_date', in30Days);
  } else if (expiryFilter === 'sem_validade') {
    query = query.is('validade_date', null);
  } else if (expiryFilter === 'estoque_critico') {
    query = query.lte('quantidade', 1);
  }

  const { data, error, count } = await withInventoryOperationTimeout(
    'fetchInventoryPageFallback',
    INVENTORY_QUERY_TIMEOUT_MS,
    (signal) => query
      .order('comodo', { ascending: true, nullsFirst: false })
      .order('nome', { ascending: true })
      .range(from, to)
      .abortSignal(signal),
  );

  if (error) throw error;

  return {
    items: data || [],
    total: count || 0,
  };
}

export async function fetchInventoryPage(params: InventoryQueryParams): Promise<InventoryPageResult> {
  const {
  unidadeId,
  searchTerm = '',
  categoryFilter = '',
  roomFilter = '',
  expiryFilter = 'todos',
  page,
  pageSize,
  } = params;

  try {
    const { data, error } = await measureAsync(
      'get_inventory_page',
      'supabase.rpc',
      async () => await withInventoryOperationTimeout('get_inventory_page', INVENTORY_QUERY_TIMEOUT_MS, (signal) =>
        supabase.rpc('get_inventory_page', {
          p_unidade_id: unidadeId,
          p_search_term: searchTerm.trim(),
          p_category_filter: categoryFilter.trim(),
          p_room_filter: roomFilter.trim(),
          p_expiry_filter: expiryFilter,
          p_page: page,
          p_page_size: pageSize,
        }).abortSignal(signal),
      ),
      {
        expiryFilter,
        hasCategoryFilter: Boolean(categoryFilter.trim()),
        hasRoomFilter: Boolean(roomFilter.trim()),
        hasSearchTerm: Boolean(searchTerm.trim()),
        page,
        pageSize,
      },
    );

    if (error) throw error;

    const rows = (data || []) as InventoryPageRpcRow[];

    return {
      items: rows.map(({ total_count: _totalCount, ...item }) => item),
      total: Number(rows[0]?.total_count ?? 0),
    };
  } catch {
    logger.warn('RPC de inventario indisponivel ou lenta; usando consulta direta como fallback.');
    return fetchInventoryPageFallback(params);
  }
}

export async function upsertInventoryItem({
  unidadeId,
  nome,
  categoria,
  comodo,
  armario,
  caixa,
  quantidade,
  validade,
}: UpsertInventoryParams): Promise<UpsertInventoryResult | null> {
  const normalizedValidade = formatarData(validade) || '';

  const { data, error } = await measureAsync(
    'upsert_inventario',
    'supabase.rpc',
    async () => await withInventoryMutationTimeout('upsert_inventario', (signal) =>
      supabase.rpc('upsert_inventario', {
        p_unidade_id: unidadeId,
        p_nome: nome,
        p_categoria: categoria,
        p_comodo: comodo,
        p_armario: armario,
        p_caixa: caixa,
        p_quantidade: quantidade,
        p_validade: normalizedValidade,
      }).abortSignal(signal),
    ),
    {
      hasExpiry: Boolean(normalizedValidade),
      quantity: quantidade,
    },
  );

  if (error) throw error;

  return data;
}

export async function finalizeReceiptImportItem({
  importacaoId,
  nome,
  categoria,
  comodo,
  armario,
  caixa,
  quantidade,
  validade,
}: FinalizeReceiptImportParams): Promise<UpsertInventoryResult | null> {
  const normalizedValidade = formatarData(validade) || '';

  const { data, error } = await measureAsync(
    'efetivar_importacao_cupom',
    'supabase.rpc',
    async () => await withInventoryMutationTimeout('efetivar_importacao_cupom', (signal) =>
      supabase.rpc('efetivar_importacao_cupom', {
        p_importacao_id: importacaoId,
        p_nome: nome,
        p_categoria: categoria,
        p_comodo: comodo,
        p_armario: armario,
        p_caixa: caixa,
        p_quantidade: quantidade,
        p_validade: normalizedValidade,
      }).abortSignal(signal),
    ),
    {
      hasExpiry: Boolean(normalizedValidade),
      quantity: quantidade,
    },
  );

  if (error) throw error;

  return data;
}

export async function fetchShoppingSuggestions(unidadeId: string): Promise<ShoppingListResult> {
  type SuggestionRow = Pick<InventoryItem, 'id' | 'nome' | 'categoria' | 'comodo' | 'armario' | 'caixa' | 'quantidade'>;
  const PAGE_SIZE = 1000; // limite padrão do PostgREST; pagina para não truncar silenciosamente
  const MAX_PAGES = 50;
  const inventoryItems: SuggestionRow[] = [];

  for (let page = 0; page < MAX_PAGES; page += 1) {
    const from = page * PAGE_SIZE;
    const { data, error } = await supabase
      .from('itens_inventario')
      .select('id,nome,categoria,comodo,armario,caixa,quantidade')
      .eq('unidade_id', unidadeId)
      .is('deletado_em', null)
      .order('nome', { ascending: true })
      .order('id', { ascending: true })
      .range(from, from + PAGE_SIZE - 1);

    if (error) throw error;

    const rows = (data || []) as SuggestionRow[];
    inventoryItems.push(...rows);
    if (rows.length < PAGE_SIZE) break;
  }

  const zeroStockLocations = inventoryItems
    .filter((item) => Number(item.quantidade) <= 0)
    .map((item) => ({
      id: item.id,
      nome: item.nome,
      categoria: item.categoria,
      comodo: item.comodo,
      armario: item.armario,
      caixa: item.caixa,
    }));

  const groupedItems = inventoryItems
    .filter((item) => isReponivelParaCompras(item.categoria))
    .reduce<Map<string, ShoppingListItem>>((acc, item) => {
      const key = normalizarBusca(item.nome);
      if (!key) return acc;

      const quantidade = Number(item.quantidade);
      const current = acc.get(key);
      if (!current) {
        acc.set(key, {
          id: key,
          nome: item.nome,
          categoria: item.categoria,
          comodos: item.comodo ? [item.comodo] : [],
          quantidade,
          prioridade: quantidade <= 0 ? 'faltando' : 'baixo',
          totalRegistros: 1,
        });
        return acc;
      }

      const comodos = item.comodo && !current.comodos.includes(item.comodo)
        ? [...current.comodos, item.comodo]
        : current.comodos;

      const total = current.quantidade + quantidade;
      acc.set(key, {
        ...current,
        comodos,
        quantidade: total,
        prioridade: total <= 0 ? 'faltando' : 'baixo',
        totalRegistros: current.totalRegistros + 1,
      });
      return acc;
    }, new Map<string, ShoppingListItem>());

  const items = Array.from(groupedItems.values()).filter((item) => item.quantidade <= 1).sort((a, b) => {
    if (a.quantidade !== b.quantidade) return a.quantidade - b.quantidade;
    return a.nome.localeCompare(b.nome, 'pt-BR');
  });

  return {
    items,
    zeroStockLocations,
  };
}

export async function fetchInventoryPurchaseMatch(unidadeId: string, itemName: string) {
  const normalizedName = normalizarBusca(itemName);
  if (!normalizedName) return null;

  const { data, error } = await supabase
    .from('itens_inventario')
    .select('nome,categoria,comodo,armario,caixa,validade,quantidade')
    .eq('unidade_id', unidadeId)
    .is('deletado_em', null)
    .order('nome', { ascending: true })
    .limit(500);

  if (error) throw error;

  return selectBestInventoryPurchaseMatch(itemName, data || []);
}
