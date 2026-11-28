import { describe, expect, it } from 'vitest';
import { buildShoppingListWhatsAppText, buildWhatsAppShareUrl } from './whatsappShare';

describe('whatsappShare', () => {
  it('formats missing, low stock and manual items into a WhatsApp message', () => {
    const text = buildShoppingListWhatsAppText({
      unitName: 'Casa Tijucas-SC',
      missingItems: [
        { id: '1', nome: 'Leite', categoria: 'Alimentos', comodos: ['Cozinha'], quantidade: 0, prioridade: 'faltando', totalRegistros: 1 },
      ],
      lowItems: [
        { id: '2', nome: 'Café', categoria: 'Alimentos', comodos: ['Despensa'], quantidade: 1, prioridade: 'baixo', totalRegistros: 1 },
      ],
      manualItems: [
        {
          id: 'm1',
          unidade_id: 'u1',
          nome: 'Pão',
          quantidade: 2,
          observacao: 'Integral',
          status: 'pendente',
          criado_em: '2026-11-27T10:00:00Z',
          origem: 'manual',
        },
      ],
    });

    expect(text).toContain('🛒 *Lista de Compras — Casa Tijucas-SC*');
    expect(text).toContain('*Faltando:*\n• Leite (estoque: 0)');
    expect(text).toContain('*Estoque baixo:*\n• Café (estoque: 1)');
    expect(text).toContain('*Itens manuais:*\n• Pão (2x) — Integral');
  });

  it('builds a valid wa.me share URL', () => {
    const url = buildWhatsAppShareUrl('Olá mundo');
    expect(url).toBe('https://wa.me/?text=Ol%C3%A1%20mundo');
  });
});
