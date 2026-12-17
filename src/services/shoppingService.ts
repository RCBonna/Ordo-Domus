import { supabase } from '../lib/supabaseClient';
import { logger } from '../lib/logger';
import { formatarData, formatarTexto, normalizarCategoria } from '../lib/utils';
import { getCurrentUserId } from '../repositories/authRepository';
import { upsertInventoryItem } from '../repositories/inventoryRepository';
import { insertInventoryMovement } from '../repositories/movementRepository';
import { markManualShoppingItemAsBought } from '../repositories/shoppingRepository';
import type { CompleteManualShoppingItemParams, HistoryItem, UpsertInventoryResult } from '../types/domain';

export interface MarketCartCheckoutItem {
  kind: 'auto' | 'manual';
  manual_id?: string;
  nome: string;
  categoria: string;
  comodo: string;
  armario?: string;
  caixa?: string;
  quantidade: number;
  validade?: string;
}

export async function checkoutMarketCartAtomic(
  unidadeId: string,
  itens: MarketCartCheckoutItem[],
): Promise<{ processedCount: number }> {
  if (!unidadeId || itens.length === 0) {
    return { processedCount: 0 };
  }

  const normalized = itens.map((item) => ({
    kind: item.kind,
    ...(item.manual_id ? { manual_id: item.manual_id } : {}),
    nome: formatarTexto(item.nome),
    categoria: normalizarCategoria(item.categoria) || 'Geral',
    comodo: formatarTexto(item.comodo) || 'Despensa',
    armario: formatarTexto(item.armario || ''),
    caixa: formatarTexto(item.caixa || ''),
    quantidade: Math.max(1, Number(item.quantidade) || 1),
    validade: formatarData(item.validade || '') || '',
  }));

  const { data: rpcData, error: rpcError } = await supabase.rpc('concluir_carrinho_mercado', {
    p_unidade_id: unidadeId,
    p_itens: normalized,
  });

  if (!rpcError && rpcData) {
    const processedCount = Number((rpcData as { processed_count?: number }).processed_count ?? normalized.length);
    return { processedCount };
  }

  const isMissingRpc =
    rpcError?.code === 'PGRST202' ||
    rpcError?.message?.toLowerCase().includes('concluir_carrinho_mercado');

  if (rpcError && !isMissingRpc) {
    throw rpcError;
  }

  logger.warn('RPC concluir_carrinho_mercado indisponivel; usando fluxo legado.');
  const userId = await getCurrentUserId();
  let processedCount = 0;

  for (const item of normalized) {
    await upsertInventoryItem({
      unidadeId,
      nome: item.nome,
      categoria: item.categoria,
      comodo: item.comodo,
      armario: item.armario,
      caixa: item.caixa,
      quantidade: item.quantidade,
      validade: item.validade,
    });
    await insertInventoryMovement({
      unidade_id: unidadeId,
      item_nome: item.nome,
      categoria: item.categoria,
      comodo: item.comodo,
      quantidade: item.quantidade,
      tipo: 'entrada',
      user_id: userId ?? undefined,
    });
    if (item.kind === 'manual' && item.manual_id) {
      await markManualShoppingItemAsBought(item.manual_id);
    }
    processedCount += 1;
  }

  return { processedCount };
}

export async function completeManualShoppingItemWithInventory({
  unidadeId,
  item,
  categoria,
  comodo,
  armario,
  caixa,
  validade,
  quantidade,
}: CompleteManualShoppingItemParams): Promise<HistoryItem> {
  const cleanName = formatarTexto(item.nome);
  const cleanCategoria = normalizarCategoria(categoria) || 'Geral';
  const cleanComodo = formatarTexto(comodo) || 'Não informado';
  const cleanArmario = formatarTexto(armario);
  const cleanCaixa = formatarTexto(caixa);
  const cleanValidade = formatarData(validade) || '';
  const cleanQuantidade = Math.max(1, Number(quantidade) || Number(item.quantidade) || 1);

  const { data: rpcData, error: rpcError } = await supabase.rpc('concluir_item_compra_manual', {
    p_unidade_id: unidadeId,
    p_compra_id: item.id,
    p_nome: cleanName,
    p_categoria: cleanCategoria,
    p_comodo: cleanComodo,
    p_armario: cleanArmario,
    p_caixa: cleanCaixa,
    p_quantidade: cleanQuantidade,
    p_validade: cleanValidade,
  });

  if (!rpcError && rpcData) {
    const result = rpcData as UpsertInventoryResult;
    return {
      item: result?.nome || cleanName,
      categoria: result?.categoria || cleanCategoria,
      comodo: result?.comodo || cleanComodo,
      armario: result?.armario || cleanArmario,
      caixa: result?.caixa || cleanCaixa,
      validade: result?.validade || cleanValidade,
      quantidade: cleanQuantidade,
      tipo: 'entrada',
      data: new Date().toISOString(),
      transcricao: `Compra realizada: ${item.nome}`,
    };
  }

  const isMissingRpc =
    rpcError?.code === 'PGRST202' ||
    rpcError?.message?.toLowerCase().includes('concluir_item_compra_manual');

  if (rpcError && !isMissingRpc) {
    throw rpcError;
  }

  logger.warn('RPC concluir_item_compra_manual indisponivel; usando fluxo legado.');

  const userId = await getCurrentUserId();

  const result = await upsertInventoryItem({
    unidadeId,
    nome: cleanName,
    categoria: cleanCategoria,
    comodo: cleanComodo,
    armario: cleanArmario,
    caixa: cleanCaixa,
    quantidade: cleanQuantidade,
    validade: cleanValidade,
  });

  const historyItem: HistoryItem = {
    item: result?.nome || cleanName,
    categoria: result?.categoria || cleanCategoria,
    comodo: result?.comodo || cleanComodo,
    armario: result?.armario || cleanArmario,
    caixa: result?.caixa || cleanCaixa,
    validade: result?.validade || cleanValidade,
    quantidade: cleanQuantidade,
    tipo: 'entrada',
    data: new Date().toISOString(),
    transcricao: `Compra realizada: ${item.nome}`,
  };

  await insertInventoryMovement({
    unidade_id: unidadeId,
    item_nome: historyItem.item,
    categoria: historyItem.categoria,
    comodo: historyItem.comodo,
    quantidade: cleanQuantidade,
    tipo: 'entrada',
    user_id: userId,
  });

  await markManualShoppingItemAsBought(item.id);

  return historyItem;
}
