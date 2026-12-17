import { beforeEach, describe, expect, it, vi } from 'vitest';

const { mockRpc } = vi.hoisted(() => ({
  mockRpc: vi.fn(),
}));

vi.mock('../lib/supabaseClient', () => ({
  supabase: {
    rpc: mockRpc,
  },
}));

import { checkoutMarketCartAtomic } from './shoppingService';

describe('checkoutMarketCartAtomic', () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it('envia o lote de itens em uma unica chamada transacional concluir_carrinho_mercado', async () => {
    mockRpc.mockResolvedValue({
      data: { processed_count: 2 },
      error: null,
    });

    const result = await checkoutMarketCartAtomic('unidade-1', [
      {
        kind: 'auto',
        nome: 'leite integral',
        categoria: 'bebidas',
        comodo: 'cozinha',
        quantidade: 3,
      },
      {
        kind: 'manual',
        manual_id: 'manual-99',
        nome: 'detergente',
        categoria: 'limpeza',
        comodo: 'lavanderia',
        quantidade: 2,
      },
    ]);

    expect(mockRpc).toHaveBeenCalledWith('concluir_carrinho_mercado', {
      p_unidade_id: 'unidade-1',
      p_itens: expect.arrayContaining([
        expect.objectContaining({ kind: 'auto', quantidade: 3 }),
        expect.objectContaining({ kind: 'manual', manual_id: 'manual-99', quantidade: 2 }),
      ]),
    });
    expect(result.processedCount).toBe(2);
  });
});
