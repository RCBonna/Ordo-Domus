import { supabase } from '../lib/supabaseClient';
import { logger } from '../lib/logger';
import type { HistoryItem, InventoryMovement, MovementType } from '../types/domain';

export async function insertInventoryMovement(movement: InventoryMovement) {
  const { error } = await supabase
    .from('movimentacoes_inventario')
    .insert(movement);

  if (!error) return;

  const isMissingUserIdColumn =
    error.code === 'PGRST204' ||
    error.message?.toLowerCase().includes('user_id');

  if (isMissingUserIdColumn && 'user_id' in movement) {
    const { user_id: _userId, ...movementWithoutUserId } = movement;
    const { error: retryError } = await supabase
      .from('movimentacoes_inventario')
      .insert(movementWithoutUserId);

    if (!retryError) return;
    throw retryError;
  }

  throw error;
}

export async function fetchRecentInventoryMovements(unidadeId: string, limit = 100): Promise<HistoryItem[]> {
  const { data: rpcData, error: rpcError } = await supabase.rpc('listar_movimentacoes_unidade', {
    p_unidade_id: unidadeId,
    p_tipo: null,
    p_limite: limit,
  });

  if (rpcError) {
    logger.warn(
      `RPC listar_movimentacoes_unidade indisponivel (${rpcError.code ?? 'sem codigo'}: ${rpcError.message}); usando consulta direta como fallback.`,
    );
  }

  if (!rpcError && Array.isArray(rpcData)) {
    return rpcData.map((movement: {
      item_nome: string;
      categoria: string;
      comodo: string;
      quantidade: number;
      tipo: string;
      criado_em: string;
      user_id?: string | null;
      usuario_nome?: string | null;
    }) => ({
      item: movement.item_nome,
      categoria: movement.categoria,
      comodo: movement.comodo,
      quantidade: movement.quantidade,
      tipo: movement.tipo as MovementType,
      data: movement.criado_em,
      armario: '',
      caixa: '',
      validade: '',
      userId: movement.user_id ?? undefined,
      usuarioNome: movement.usuario_nome ?? undefined,
    }));
  }

  const { data, error } = await supabase
    .from('movimentacoes_inventario')
    .select('*')
    .eq('unidade_id', unidadeId)
    .order('criado_em', { ascending: false })
    .limit(limit);

  if (error) throw error;

  return (data || []).map(movement => ({
    item: movement.item_nome,
    categoria: movement.categoria,
    comodo: movement.comodo,
    quantidade: movement.quantidade,
    tipo: movement.tipo as MovementType,
    data: movement.criado_em,
    armario: '',
    caixa: '',
    validade: '',
    userId: movement.user_id ?? undefined,
  }));
}
