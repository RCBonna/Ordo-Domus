import { supabase } from './supabaseClient';
import { formatarTexto, normalizarCategoria } from './utils';

export type ParsedScanResult =
  | { kind: 'ean'; code: string }
  | { kind: 'nfce'; accessKey: string; rawUrl: string }
  | { kind: 'unknown'; raw: string };

export interface BarcodeProductLookupResult {
  source: 'dicionario' | 'openfoodfacts';
  code: string;
  item: string;
  categoria: string;
  comodo: string;
  armario: string;
  caixa: string;
}

export function parseScannedCode(rawValue: string): ParsedScanResult {
  const clean = rawValue.trim();
  if (!clean) return { kind: 'unknown', raw: '' };

  // QR Code de NFC-e brasileira (URL contendo chave de 44 dígitos em ?p= ou chNFe=)
  if (/^https?:\/\//i.test(clean)) {
    const keyMatch = clean.match(/(?:[?&](?:p|chNFe)=)(\d{44})/i) || clean.match(/\b(\d{44})\b/);
    if (keyMatch?.[1]) {
      return { kind: 'nfce', accessKey: keyMatch[1], rawUrl: clean };
    }
  }

  const digitsOnly = clean.replace(/\D/g, '');
  if (/^\d{8}$|^\d{12,14}$/.test(digitsOnly)) {
    return { kind: 'ean', code: digitsOnly };
  }

  return { kind: 'unknown', raw: clean };
}

function inferCategoryFromOpenFoodFacts(categoriesTags: string[] | undefined): string {
  const joined = (categoriesTags || []).join(' ').toLowerCase();
  if (/(beverage|drink|water|juice|soda|coffee|tea|milk|leite|bebida|cafe|suco|refrigerante)/.test(joined)) {
    return 'Bebidas';
  }
  if (/(clean|detergent|soap|limpeza|sabao)/.test(joined)) return 'Limpeza';
  if (/(hygiene|shampoo|toothpaste|higiene)/.test(joined)) return 'Higiene';
  if (/(pet|dog|cat|racao)/.test(joined)) return 'Pet';
  return 'Alimentos';
}

export function formatOpenFoodFactsProductName(
  productName: string,
  quantity?: string,
  brands?: string,
): string {
  const baseName = formatarTexto(productName);
  if (!baseName) return '';
  const cleanQty = (quantity || '').trim();
  const primaryBrand = formatarTexto((brands || '').split(',')[0] || '');

  let result = baseName;
  if (cleanQty && !result.toLowerCase().includes(cleanQty.toLowerCase())) {
    result = `${result} ${cleanQty}`;
  }
  if (primaryBrand && !result.toLowerCase().includes(primaryBrand.toLowerCase())) {
    result = `${result} - ${primaryBrand}`;
  }
  return result;
}

export async function lookupProductByBarcode(
  eanCode: string,
  unidadeId?: string,
): Promise<BarcodeProductLookupResult | null> {
  const cleanCode = eanCode.replace(/\D/g, '');
  if (!cleanCode) return null;

  // 1. Consulta local instantânea no dicionario_produtos da unidade (custo zero de IA/rede externa)
  if (unidadeId) {
    try {
      const { data } = await supabase
        .from('dicionario_produtos')
        .select('nome_padrao, categoria_padrao, comodo_padrao, armario_padrao, caixa_padrao')
        .eq('unidade_id', unidadeId)
        .eq('termo_cupom', cleanCode)
        .limit(1)
        .maybeSingle();

      if (data?.nome_padrao) {
        return {
          source: 'dicionario',
          code: cleanCode,
          item: formatarTexto(data.nome_padrao),
          categoria: normalizarCategoria(data.categoria_padrao) || 'Geral',
          comodo: formatarTexto(data.comodo_padrao) || '',
          armario: formatarTexto(data.armario_padrao) || '',
          caixa: formatarTexto(data.caixa_padrao) || '',
        };
      }
    } catch {
      // Continua para Open Food Facts se a consulta local falhar
    }
  }

  // 2. Consulta gratuita no Open Food Facts (sem consumir Gemini)
  const controller = new AbortController();
  const timeoutId = window.setTimeout(() => controller.abort(), 5_000);
  try {
    const response = await fetch(
      `https://world.openfoodfacts.org/api/v2/product/${encodeURIComponent(cleanCode)}.json?fields=product_name,product_name_pt,brands,quantity,categories_tags`,
      { signal: controller.signal },
    );
    if (!response.ok) return null;

    const payload = (await response.json()) as {
      status?: number;
      product?: {
        product_name?: string;
        product_name_pt?: string;
        brands?: string;
        quantity?: string;
        categories_tags?: string[];
      };
    };

    if (payload.status !== 1 || !payload.product) return null;
    const rawName = payload.product.product_name_pt || payload.product.product_name || '';
    const formattedName = formatOpenFoodFactsProductName(
      rawName,
      payload.product.quantity,
      payload.product.brands,
    );
    if (!formattedName) return null;

    return {
      source: 'openfoodfacts',
      code: cleanCode,
      item: formattedName,
      categoria: inferCategoryFromOpenFoodFacts(payload.product.categories_tags),
      comodo: '',
      armario: '',
      caixa: '',
    };
  } catch {
    return null;
  } finally {
    window.clearTimeout(timeoutId);
  }
}

export async function rememberBarcodeInDictionary(
  unidadeId: string,
  eanCode: string,
  item: { nome: string; categoria: string; comodo: string; armario?: string; caixa?: string },
): Promise<void> {
  const cleanCode = eanCode.replace(/\D/g, '');
  if (!cleanCode || !unidadeId || !item.nome.trim()) return;
  try {
    await supabase.from('dicionario_produtos').upsert(
      {
        unidade_id: unidadeId,
        termo_cupom: cleanCode,
        nome_padrao: item.nome.trim(),
        categoria_padrao: item.categoria || 'Geral',
        comodo_padrao: item.comodo || null,
        armario_padrao: item.armario || null,
        caixa_padrao: item.caixa || null,
      },
      { onConflict: 'unidade_id,termo_cupom' },
    );
  } catch {
    // Registro auxiliar no dicionario nao deve falhar o salvamento principal
  }
}
