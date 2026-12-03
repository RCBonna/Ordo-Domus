import { clsx, type ClassValue } from "clsx"
import { twMerge } from "tailwind-merge"

// shadcn helper
export function cn(...inputs: ClassValue[]) {
  return twMerge(clsx(inputs))
}

// Categorias que NÃO devem ser validadas para reposição (itens duráveis)
export const CATEGORIAS_DURAVEIS = [
  'ferramentas',
  'ferramenta',
  'utensílios',
  'eletrodomésticos',
  'móveis',
  'eletrônicos',
  'construção'];
export const CATEGORIAS_REPONIVEIS = [
  'alimentos',
  'alimento',
  'bebidas',
  'bebida',
  'limpeza',
  'higiene',
  'descartáveis',
  'descartaveis',
  'medicamentos',
  'remédios',
  'remedios',
  'pet',
  'consumíveis',
  'consumiveis',
];

export const isConsumivel = (categoria?: string) => {
  if (!categoria) return true;
  return !CATEGORIAS_DURAVEIS.includes(categoria.toLowerCase().trim());
};

export const normalizarBusca = (texto?: string | null) => {
  return (texto || '')
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .trim()
    .replace(/\s+/g, ' ');
};

export const isReponivelParaCompras = (categoria?: string | null) => {
  const categoriaNormalizada = normalizarBusca(categoria);
  if (!categoriaNormalizada) return false;
  return CATEGORIAS_REPONIVEIS.includes(categoriaNormalizada);
};

const CATEGORIAS_CANONICAS: Record<string, string> = {
  alimento: 'Alimentos',
  alimentos: 'Alimentos',
  bebida: 'Bebidas',
  bebidas: 'Bebidas',
  limpeza: 'Limpeza',
  higiene: 'Higiene',
  descartavel: 'Descartáveis',
  descartaveis: 'Descartáveis',
  medicamento: 'Medicamentos',
  medicamentos: 'Medicamentos',
  remedio: 'Medicamentos',
  remedios: 'Medicamentos',
  pet: 'Pet',
  consumivel: 'Consumíveis',
  consumiveis: 'Consumíveis',
  ferramenta: 'Ferramentas',
  ferramentas: 'Ferramentas',
  planta: 'Plantas',
  plantas: 'Plantas',
};

export const normalizarCategoria = (categoria?: string | null) => {
  const key = normalizarBusca(categoria);
  if (!key) return '';
  return CATEGORIAS_CANONICAS[key] || formatarTexto(categoria);
};

// Blindagem 1: Garante que o formatarTexto não quebre se receber números ou dados nulos
export const formatarTexto = (texto?: unknown) => {
  if (!texto || typeof texto !== 'string') return '';
  const limpo = texto.trim();
  if (limpo.length === 0) return '';
  return limpo.charAt(0).toUpperCase() + limpo.slice(1).toLowerCase();
};

export const getErrorMessage = (error: unknown, fallback = 'Erro desconhecido') => {
  return error instanceof Error ? error.message : fallback;
};

export type ValidityStatusKind = 'expired' | 'next_7' | 'next_30' | 'valid';

export interface ValidityStatus {
  kind: ValidityStatusKind;
  daysUntil: number;
}

const toDateOnly = (date: Date) => new Date(date.getFullYear(), date.getMonth(), date.getDate());

const parseValidityDate = (value?: string | null) => {
  const raw = value?.trim();
  if (!raw) return null;

  const isoMatch = raw.match(/^(\d{4})-(\d{2})-(\d{2})$/);
  if (isoMatch) {
    const year = Number(isoMatch[1]);
    const month = Number(isoMatch[2]);
    const day = Number(isoMatch[3]);
    const date = new Date(year, month - 1, day);
    return date.getFullYear() === year && date.getMonth() === month - 1 && date.getDate() === day ? date : null;
  }

  const fullBrMatch = raw.match(/^(\d{1,2})\/(\d{1,2})\/(\d{4})$/);
  if (fullBrMatch) {
    const day = Number(fullBrMatch[1]);
    const month = Number(fullBrMatch[2]);
    const year = Number(fullBrMatch[3]);
    const date = new Date(year, month - 1, day);
    return date.getFullYear() === year && date.getMonth() === month - 1 && date.getDate() === day ? date : null;
  }

  const monthYearMatch = raw.match(/^(\d{1,2})\/(\d{4})$/);
  if (monthYearMatch) {
    const month = Number(monthYearMatch[1]);
    const year = Number(monthYearMatch[2]);
    if (month < 1 || month > 12) return null;
    return new Date(year, month, 0);
  }

  return null;
};

export const getValidityStatus = (value?: string | null, today = new Date()): ValidityStatus | null => {
  const expiryDate = parseValidityDate(value);
  if (!expiryDate) return null;

  const msPerDay = 1000 * 60 * 60 * 24;
  const daysUntil = Math.round((toDateOnly(expiryDate).getTime() - toDateOnly(today).getTime()) / msPerDay);

  if (daysUntil < 0) {
    return { kind: 'expired', daysUntil };
  }

  if (daysUntil <= 7) {
    return { kind: 'next_7', daysUntil };
  }

  if (daysUntil <= 30) {
    return { kind: 'next_30', daysUntil };
  }

  return { kind: 'valid', daysUntil };
};

// Blindagem de Datas: Valida rigorosamente no formato DD/MM/AAAA brasileiro,
// preservando anos passados explícitos (itens já vencidos) e suportando ISO / MM/AAAA.
export const formatarData = (dataRaw?: string | null) => {
  if (!dataRaw || typeof dataRaw !== 'string') return '';
  const limpo = dataRaw.trim();
  if (limpo === '-' || limpo === '') return '';

  const isValidCalendarDate = (dia: number, mes: number, ano: number) => {
    if (ano < 2000 || ano > 2099) return false;
    if (mes < 1 || mes > 12) return false;
    const bissexto = (ano % 4 === 0 && ano % 100 !== 0) || ano % 400 === 0;
    const diasPorMes = [0, 31, bissexto ? 29 : 28, 31, 30, 31, 30, 31, 31, 30, 31, 30, 31];
    return dia >= 1 && dia <= diasPorMes[mes];
  };

  const formatBr = (dia: number, mes: number, ano: number) =>
    `${dia.toString().padStart(2, '0')}/${mes.toString().padStart(2, '0')}/${ano}`;

  // 1. Formato ISO: YYYY-MM-DD
  const isoMatch = limpo.match(/^(\d{4})-(\d{1,2})-(\d{1,2})$/);
  if (isoMatch) {
    const ano = parseInt(isoMatch[1], 10);
    const mes = parseInt(isoMatch[2], 10);
    const dia = parseInt(isoMatch[3], 10);
    return isValidCalendarDate(dia, mes, ano) ? formatBr(dia, mes, ano) : '';
  }

  // 2. Formato Mês/Ano: MM/YYYY ou MM-YYYY (assume último dia do mês, alinhado a getValidityStatus)
  const monthYearMatch = limpo.match(/^(\d{1,2})[\/\-](\d{4})$/);
  if (monthYearMatch) {
    const mes = parseInt(monthYearMatch[1], 10);
    const ano = parseInt(monthYearMatch[2], 10);
    if (mes < 1 || mes > 12 || ano < 2000 || ano > 2099) return '';
    const ultimoDia = new Date(ano, mes, 0).getDate();
    return formatBr(ultimoDia, mes, ano);
  }

  // 3. Formato Brasileiro: DD/MM/YYYY, DD/MM/YY ou DD/MM (ano omitido assume ano atual)
  const brMatch = limpo.match(/^(\d{1,2})[\/\-](\d{1,2})(?:[\/\-](\d{2}|\d{4}))?$/);
  if (!brMatch) return '';

  let dia = parseInt(brMatch[1], 10);
  let mes = parseInt(brMatch[2], 10);
  const hasExplicitYear = Boolean(brMatch[3]);
  let ano = hasExplicitYear ? parseInt(brMatch[3], 10) : new Date().getFullYear();

  if (hasExplicitYear && ano < 100) {
    ano += 2000;
  }

  if (mes > 12 && dia <= 12) {
    [dia, mes] = [mes, dia];
  }

  if (!isValidCalendarDate(dia, mes, ano)) return '';

  return formatBr(dia, mes, ano);
};

export function detectHeicMimeType(file: Pick<File, 'name' | 'type'>): 'image/heic' | 'image/heif' | null {
  const mime = (file.type || '').toLowerCase();
  const name = (file.name || '').toLowerCase();
  if (mime === 'image/heif' || name.endsWith('.heif')) return 'image/heif';
  if (mime === 'image/heic' || name.endsWith('.heic')) return 'image/heic';
  return null;
}

const MAX_RAW_HEIC_BYTES = 5_500_000;

export const prepareImageForExtraction = (
  file: File,
  maxWidth = 800,
  maxHeight = Number.POSITIVE_INFINITY,
): Promise<{ base64Data: string; mimeType: string }> => {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.readAsDataURL(file);
    reader.onload = (event) => {
      const rawDataUrl = event.target?.result as string;
      const img = new Image();
      img.src = rawDataUrl;
      img.onload = () => {
        const canvas = document.createElement('canvas');
        let width = img.width;
        let height = img.height;

        const scale = Math.min(maxWidth / width, maxHeight / height, 1);

        if (scale < 1) {
          width = Math.round(width * scale);
          height = Math.round(height * scale);
        }

        canvas.width = width;
        canvas.height = height;

        const ctx = canvas.getContext('2d');
        if (!ctx) {
          reject(new Error('Failed to get canvas context'));
          return;
        }

        ctx.drawImage(img, 0, 0, width, height);

        const dataUrl = canvas.toDataURL('image/webp', 0.8);
        resolve({ base64Data: dataUrl.split(',')[1] || '', mimeType: 'image/webp' });
      };
      img.onerror = (error) => {
        const heicMime = detectHeicMimeType(file);
        if (heicMime) {
          if (file.size > MAX_RAW_HEIC_BYTES) {
            reject(new Error('Foto HEIC muito grande (máximo 5,5 MB neste navegador).'));
            return;
          }
          const rawBase64 = rawDataUrl.split(',')[1] || '';
          if (rawBase64) {
            resolve({ base64Data: rawBase64, mimeType: heicMime });
            return;
          }
        }
        reject(error);
      };
    };
    reader.onerror = (error) => reject(error);
  });
};

export const compressImage = async (
  file: File,
  maxWidth = 800,
  maxHeight = Number.POSITIVE_INFINITY,
): Promise<string> => {
  const { base64Data, mimeType } = await prepareImageForExtraction(file, maxWidth, maxHeight);
  return `data:${mimeType};base64,${base64Data}`;
};
