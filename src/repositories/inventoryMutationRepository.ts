import { supabase } from '../lib/supabaseClient';
import { logger } from '../lib/logger';

interface InventoryUpdatePayload {
  nome: string;
  categoria: string;
  comodo: string;
  armario: string;
  caixa: string;
  quantidade: number | string;
  validade: string;
}

export interface AdjustInventoryQuantityParams {
  unidadeId: string;
  itemId: string;
  delta: number;
  tipo: 'entrada' | 'consumo';
}

export interface AdjustInventoryQuantityResult {
  quantidade: number;
  movementRecorded: boolean;
}

export interface AtomicUpdateInventoryItemParams {
  unidadeId: string;
  itemId: string;
  payload: InventoryUpdatePayload;
}

export interface AtomicUpdateInventoryItemResult {
  movementRecorded: boolean;
  tipo?: 'entrada' | 'consumo' | 'ajuste';
  movimentoQuantidade?: number;
}

function isMissingRpc(error: { code?: string; message?: string } | null, rpcName: string) {
  const message = error?.message?.toLowerCase() || '';
  return error?.code === 'PGRST202' || message.includes(rpcName.toLowerCase());
}

export async function updateInventoryItem(itemId: string, payload: InventoryUpdatePayload) {
  const { error } = await supabase
    .from('itens_inventario')
    .update(payload)
    .eq('id', itemId);

  if (error) throw error;
}

export async function updateInventoryItemAtomically({
  unidadeId,
  itemId,
  payload,
}: AtomicUpdateInventoryItemParams): Promise<AtomicUpdateInventoryItemResult> {
  const { data, error } = await supabase.rpc('editar_item_inventario', {
    p_unidade_id: unidadeId,
    p_item_id: itemId,
    p_nome: payload.nome,
    p_categoria: payload.categoria,
    p_comodo: payload.comodo,
    p_armario: payload.armario,
    p_caixa: payload.caixa,
    p_quantidade: Number(payload.quantidade ?? 0),
    p_validade: payload.validade,
  });

  if (!error && data) {
    const row = data as { tipo?: 'entrada' | 'consumo' | 'ajuste'; movimento_quantidade?: number };
    return {
      movementRecorded: true,
      tipo: row.tipo,
      movimentoQuantidade: Number(row.movimento_quantidade ?? 0),
    };
  }

  if (error && !isMissingRpc(error, 'editar_item_inventario')) {
    throw error;
  }

  logger.warn('RPC editar_item_inventario indisponivel; usando atualizacao legada.');
  await updateInventoryItem(itemId, payload);
  return { movementRecorded: false };
}

export async function softDeleteInventoryItem(itemId: string, userId: string | null) {
  const { error } = await supabase
    .from('itens_inventario')
    .update({
      deletado_em: new Date().toISOString(),
      deletado_por: userId,
    })
    .eq('id', itemId);

  if (error) throw error;
}

export async function softDeleteInventoryItemAtomically(
  unidadeId: string,
  itemId: string,
  userId: string | null,
): Promise<{ movementRecorded: boolean }> {
  const { data, error } = await supabase.rpc('excluir_item_inventario', {
    p_unidade_id: unidadeId,
    p_item_id: itemId,
  });

  if (!error && data) {
    return { movementRecorded: true };
  }

  if (error && !isMissingRpc(error, 'excluir_item_inventario')) {
    throw error;
  }

  logger.warn('RPC excluir_item_inventario indisponivel; usando exclusao legada.');
  await softDeleteInventoryItem(itemId, userId);
  return { movementRecorded: false };
}

export async function updateInventoryQuantity(itemId: string, quantidade: number) {
  const { error } = await supabase
    .from('itens_inventario')
    .update({ quantidade })
    .eq('id', itemId);

  if (error) throw error;
}

export async function adjustInventoryQuantity({
  unidadeId,
  itemId,
  delta,
  tipo,
}: AdjustInventoryQuantityParams): Promise<AdjustInventoryQuantityResult> {
  const { data, error } = await supabase.rpc('ajustar_quantidade_inventario', {
    p_unidade_id: unidadeId,
    p_item_id: itemId,
    p_delta: delta,
    p_tipo: tipo,
  });

  if (!error && data !== null) {
    const row = data as { quantidade?: number };
    return {
      quantidade: Number(row?.quantidade ?? 0),
      movementRecorded: true,
    };
  }

  if (error && !isMissingRpc(error, 'ajustar_quantidade_inventario')) {
    throw error;
  }

  logger.warn('RPC ajustar_quantidade_inventario indisponivel; aplicando delta com leitura atual do item.');

  const { data: currentItem, error: selectError } = await supabase
    .from('itens_inventario')
    .select('quantidade')
    .eq('id', itemId)
    .eq('unidade_id', unidadeId)
    .is('deletado_em', null)
    .single();

  if (selectError || !currentItem) {
    throw selectError || new Error('Item de inventário não encontrado.');
  }

  const currentQuantity = Number(currentItem.quantidade ?? 0);
  if (delta < 0 && currentQuantity <= 0) {
    throw new Error('Quantidade já está em zero.');
  }

  const nextQuantity = Math.max(0, currentQuantity + delta);
  await updateInventoryQuantity(itemId, nextQuantity);

  return {
    quantidade: nextQuantity,
    movementRecorded: false,
  };
}
