import { beforeEach, describe, expect, it, vi } from 'vitest';

const { mockAdjustInventoryQuantity, mockInsertInventoryMovement, mockGetCurrentUserId } = vi.hoisted(() => ({
  mockAdjustInventoryQuantity: vi.fn(),
  mockInsertInventoryMovement: vi.fn(),
  mockGetCurrentUserId: vi.fn(),
}));

vi.mock('../repositories/inventoryMutationRepository', () => ({
  adjustInventoryQuantity: mockAdjustInventoryQuantity,
  updateInventoryItemAtomically: vi.fn().mockResolvedValue({ movementRecorded: true }),
  softDeleteInventoryItemAtomically: vi.fn().mockResolvedValue({ movementRecorded: true }),
}));

vi.mock('../repositories/movementRepository', () => ({
  insertInventoryMovement: mockInsertInventoryMovement,
}));

vi.mock('../repositories/authRepository', () => ({
  getCurrentUserId: mockGetCurrentUserId,
}));

import { consumeInventoryItemWithAudit, undoConsumeInventoryItemWithAudit } from './inventoryService';

describe('consume and undo consume delta adjustments', () => {
  const staleItemSnapshot = {
    id: 'item-123',
    unidade_id: 'unit-1',
    nome: 'Leite Integral',
    categoria: 'Bebidas',
    comodo: 'Cozinha',
    armario: 'Armário',
    caixa: 'Prateleira 1',
    validade: '15/12/2026',
    quantidade: 5,
  };

  beforeEach(() => {
    vi.clearAllMocks();
    mockGetCurrentUserId.mockResolvedValue('user-1');
  });

  it('aplica delta -1 via RPC atômica no consumo sem duplicar movimento quando já gravado pela RPC', async () => {
    mockAdjustInventoryQuantity.mockResolvedValue({
      quantidade: 4,
      movementRecorded: true,
    });

    const history = await consumeInventoryItemWithAudit({
      unidadeId: 'unit-1',
      item: staleItemSnapshot,
    });

    expect(mockAdjustInventoryQuantity).toHaveBeenCalledWith({
      unidadeId: 'unit-1',
      itemId: 'item-123',
      delta: -1,
      tipo: 'consumo',
    });
    expect(mockInsertInventoryMovement).not.toHaveBeenCalled();
    expect(history).toMatchObject({
      item: 'Leite integral',
      quantidade: 1,
      tipo: 'consumo',
    });
  });

  it('aplica delta +1 no desfazer consumo sem usar o snapshot absoluto obsoleto de item.quantidade', async () => {
    mockAdjustInventoryQuantity.mockResolvedValue({
      quantidade: 4,
      movementRecorded: false,
    });

    const history = await undoConsumeInventoryItemWithAudit({
      unidadeId: 'unit-1',
      item: staleItemSnapshot,
    });

    expect(mockAdjustInventoryQuantity).toHaveBeenCalledWith({
      unidadeId: 'unit-1',
      itemId: 'item-123',
      delta: 1,
      tipo: 'entrada',
    });
    expect(mockInsertInventoryMovement).toHaveBeenCalledWith({
      unidade_id: 'unit-1',
      item_id: 'item-123',
      item_nome: 'Leite Integral',
      categoria: 'Bebidas',
      comodo: 'Cozinha',
      quantidade: 1,
      tipo: 'entrada',
      user_id: 'user-1',
    });
    expect(history).toMatchObject({
      item: 'Leite integral',
      quantidade: 1,
      tipo: 'entrada',
    });
  });
});
