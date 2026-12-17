import { describe, expect, it, vi } from 'vitest';

vi.mock('./supabaseClient', () => ({
  supabase: {},
}));

import { formatOpenFoodFactsProductName, parseScannedCode } from './barcodeLookup';

describe('barcodeLookup', () => {
  it('identifica codigos EAN-13 e EAN-8 validos', () => {
    expect(parseScannedCode('7891000100103')).toEqual({ kind: 'ean', code: '7891000100103' });
    expect(parseScannedCode(' 7894-9000 ')).toEqual({ kind: 'ean', code: '78949000' });
  });

  it('identifica QR Code de NFC-e brasileira com chave de 44 digitos', () => {
    const key = '42261212345678000199650010000012341000012345';
    const url = `https://sat.sef.sc.gov.br/nfce/consulta?p=${key}|2|1|1|ABC123`;
    expect(parseScannedCode(url)).toEqual({ kind: 'nfce', accessKey: key, rawUrl: url });
  });

  it('formata nome do produto com gramatura e marca sem duplicacao', () => {
    expect(formatOpenFoodFactsProductName('Leite condensado', '395g', 'Tirol, Laticinios')).toBe(
      'Leite condensado 395g - Tirol',
    );
    expect(formatOpenFoodFactsProductName('Cafe Melitta 500g', '500g', 'Melitta')).toBe(
      'Cafe melitta 500g',
    );
  });
});
