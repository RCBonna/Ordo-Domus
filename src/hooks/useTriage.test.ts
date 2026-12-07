import { describe, expect, it, vi } from 'vitest';

vi.mock('../lib/supabaseClient', () => ({
  supabase: {},
}));

import { formatTriageItemNameWithBrand, resolveTriageDraftWithHeader } from './useTriage';
import type { ReceiptTriageDraft } from '../types/domain';

describe('resolveTriageDraftWithHeader', () => {
  const emptyLocationDraft: ReceiptTriageDraft = {
    nome: 'Macarrão',
    categoria: 'Alimentos',
    comodo: '',
    armario: '',
    caixa: '',
    validade: '',
    quantidade: 2,
  };

  it('fills empty location fields from header', () => {
    const resolved = resolveTriageDraftWithHeader(emptyLocationDraft, {
      comodo: 'Despensa',
      armario: 'Prateleira 2',
      caixa: 'Caixa A',
    });

    expect(resolved.comodo).toBe('Despensa');
    expect(resolved.armario).toBe('Prateleira 2');
    expect(resolved.caixa).toBe('Caixa A');
  });

  it('keeps product-specific values when already filled', () => {
    const resolved = resolveTriageDraftWithHeader(
      { ...emptyLocationDraft, comodo: 'Cozinha', caixa: 'Gaveta 1' },
      { comodo: 'Despensa', armario: 'Prateleira 2', caixa: 'Caixa A' },
    );

    expect(resolved.comodo).toBe('Cozinha');
    expect(resolved.armario).toBe('Prateleira 2');
    expect(resolved.caixa).toBe('Gaveta 1');
  });
});

describe('formatTriageItemNameWithBrand', () => {
  it('appends brand with hyphen when present and not duplicated', () => {
    expect(formatTriageItemNameWithBrand('Macarrão Espaguete 500g', 'Diana')).toBe(
      'Macarrão Espaguete 500g - Diana',
    );
    expect(formatTriageItemNameWithBrand('Leite Parmalat 1L', 'Parmalat')).toBe('Leite Parmalat 1L');
    expect(formatTriageItemNameWithBrand('Arroz 1kg', '')).toBe('Arroz 1kg');
  });
});
