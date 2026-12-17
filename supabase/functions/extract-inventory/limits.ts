export type ExtractionMode = 'text' | 'audio' | 'receipt' | 'snapshot';

export interface AiExtractionLimitPolicy {
  maxRequests: number;
  windowSeconds: number;
  maxPayloadBytes: number;
  maxChars?: number;
  allowedMimeTypes: string[];
}

export const RATE_LIMIT_DEFAULTS: Record<ExtractionMode, AiExtractionLimitPolicy> = {
  text: {
    maxRequests: 20,
    windowSeconds: 600,
    maxChars: 4000,
    maxPayloadBytes: 16_000,
    allowedMimeTypes: [],
  },
  audio: {
    maxRequests: 8,
    windowSeconds: 3600,
    maxPayloadBytes: 7_500_000,
    allowedMimeTypes: ['audio/webm', 'audio/ogg', 'audio/wav', 'audio/mpeg', 'audio/mp4', 'audio/x-m4a'],
  },
  receipt: {
    maxRequests: 12,
    windowSeconds: 3600,
    maxPayloadBytes: 6_000_000,
    allowedMimeTypes: ['image/webp', 'image/jpeg', 'image/png', 'image/heic', 'image/heif'],
  },
  snapshot: {
    maxRequests: 8,
    windowSeconds: 3600,
    maxPayloadBytes: 8_000_000,
    allowedMimeTypes: ['image/webp', 'image/jpeg', 'image/png', 'image/heic', 'image/heif'],
  },
};

export type PayloadEvaluation =
  | { allowed: true; payloadBytes: number }
  | { allowed: false; payloadBytes: number; reason: string; message: string; status: number };

const MAX_LIST_ITEMS = 200;
const MAX_QUANTITY = 10_000;
const MAX_PRICE = 1_000_000;

export function normalizeMimeType(value: unknown) {
  return typeof value === 'string' ? value.split(';')[0].trim().toLowerCase() : '';
}

export function getBase64ByteLength(value: string) {
  const normalized = value.replace(/\s/g, '');
  const padding = normalized.endsWith('==') ? 2 : normalized.endsWith('=') ? 1 : 0;
  return Math.max(0, Math.floor((normalized.length * 3) / 4) - padding);
}

export function getPayloadBytes(mode: ExtractionMode, payload: Record<string, unknown>) {
  if (mode === 'text') {
    return new TextEncoder().encode(String(payload.text || '')).length;
  }

  if (mode === 'audio') {
    return getBase64ByteLength(String(payload.audioBase64 || ''));
  }

  return getBase64ByteLength(String(payload.imageBase64 || ''));
}

export function evaluateAiExtractionPayload(
  mode: ExtractionMode,
  payload: Record<string, unknown>,
  policy: AiExtractionLimitPolicy,
): PayloadEvaluation {
  const payloadBytes = getPayloadBytes(mode, payload);

  if (mode === 'text') {
    const text = typeof payload.text === 'string' ? payload.text.trim() : '';
    if (!text) {
      return { allowed: false, payloadBytes, reason: 'missing_text', message: 'Texto obrigatório.', status: 400 };
    }

    const maxChars = policy.maxChars || RATE_LIMIT_DEFAULTS.text.maxChars || 4000;
    if (text.length > maxChars) {
      return {
        allowed: false,
        payloadBytes,
        reason: 'text_too_long',
        message: `Texto excede o limite de ${maxChars} caracteres.`,
        status: 413,
      };
    }
  }

  if (mode === 'audio') {
    const mimeType = normalizeMimeType(payload.mimeType);
    if (typeof payload.audioBase64 !== 'string' || payload.audioBase64.length === 0) {
      return { allowed: false, payloadBytes, reason: 'missing_audio', message: 'Áudio obrigatório.', status: 400 };
    }
    if (!policy.allowedMimeTypes.includes(mimeType)) {
      return {
        allowed: false,
        payloadBytes,
        reason: 'invalid_audio_mime',
        message: 'Formato de áudio não suportado para extração por IA.',
        status: 415,
      };
    }
  }

  if (mode === 'receipt' || mode === 'snapshot') {
    const mimeType = normalizeMimeType(payload.mimeType);
    if (typeof payload.imageBase64 !== 'string' || payload.imageBase64.length === 0) {
      return { allowed: false, payloadBytes, reason: 'missing_image', message: 'Imagem obrigatória.', status: 400 };
    }
    if (!policy.allowedMimeTypes.includes(mimeType)) {
      const label = mode === 'snapshot' ? 'Inventário por Foto' : 'extração de cupom';
      return {
        allowed: false,
        payloadBytes,
        reason: mode === 'snapshot' ? 'invalid_snapshot_mime' : 'invalid_image_mime',
        message: `Formato de imagem não suportado para ${label}.`,
        status: 415,
      };
    }
  }

  if (payloadBytes > policy.maxPayloadBytes) {
    return {
      allowed: false,
      payloadBytes,
      reason: 'payload_too_large',
      message: `Payload excede o limite de ${(policy.maxPayloadBytes / 1_000_000).toFixed(1)} MB para este modo.`,
      status: 413,
    };
  }

  return { allowed: true, payloadBytes };
}

export function isOriginAllowed(origin: string | null, allowedOriginsRaw?: string): boolean {
  if (!origin) return true;

  let parsed: URL;
  try {
    parsed = new URL(origin);
  } catch {
    return false;
  }

  const normalizedOrigin = parsed.origin.toLowerCase();
  const hostname = parsed.hostname.toLowerCase();

  if (
    (parsed.protocol === 'http:' || parsed.protocol === 'https:') &&
    (hostname === 'localhost' || hostname === '127.0.0.1')
  ) {
    return true;
  }

  const configuredPatterns = (allowedOriginsRaw || '')
    .split(',')
    .map((entry) => entry.trim().toLowerCase())
    .filter(Boolean);

  if (configuredPatterns.length > 0) {
    return configuredPatterns.some((pattern) => matchesOriginPattern(normalizedOrigin, hostname, pattern));
  }

  // Default safe allowlist when ALLOWED_ORIGINS is not explicitly set:
  // permits HTTPS Scientiam, Vercel, Cloud Run, and AI Studio deployments while blocking arbitrary origins.
  if (parsed.protocol !== 'https:') return false;
  return (
    hostname === 'scientiam.app.br' ||
    hostname === 'www.scientiam.app.br' ||
    hostname.endsWith('.vercel.app') ||
    hostname.endsWith('.run.app') ||
    hostname === 'ai.studio' ||
    hostname.endsWith('.ai.studio')
  );
}

function matchesOriginPattern(normalizedOrigin: string, hostname: string, pattern: string): boolean {
  if (pattern === normalizedOrigin) return true;
  if (pattern.startsWith('https://*.')) {
    const suffix = pattern.slice('https://*'.length); // e.g. ".vercel.app"
    return normalizedOrigin.startsWith('https://') && hostname.endsWith(suffix);
  }
  return false;
}

export function sanitizeUntrustedPromptText(value: unknown, maxLength = 4000): string {
  const raw = typeof value === 'string' ? value : '';
  return raw
    .replace(/[\x00-\x08\x0B\x0C\x0E-\x1F\x7F]/g, ' ')
    .replace(/<\/?(entrada_usuario|contexto_local)>/gi, '[delimitador]')
    .trim()
    .slice(0, maxLength);
}

function clampString(value: unknown, maxLength: number): string {
  if (typeof value !== 'string') return '';
  return value.replace(/[\x00-\x1F\x7F]/g, ' ').trim().slice(0, maxLength);
}

function clampQuantity(value: unknown, fallback = 1): number {
  const num = Number(value);
  if (!Number.isFinite(num) || num <= 0) return fallback;
  return Math.min(MAX_QUANTITY, Math.round(num * 1000) / 1000);
}

export function sanitizeSingleExtractedItem(raw: unknown) {
  const obj = raw && typeof raw === 'object' ? (raw as Record<string, unknown>) : {};
  return {
    item: clampString(obj.item, 160),
    categoria: clampString(obj.categoria, 80),
    comodo: clampString(obj.comodo, 80),
    armario: clampString(obj.armario, 80),
    caixa: clampString(obj.caixa, 80),
    validade: clampString(obj.validade, 24),
    quantidade: clampQuantity(obj.quantidade, 1),
    transcricao: clampString(obj.transcricao, 4000),
  };
}

export function sanitizeReceiptExtractedItems(raw: unknown) {
  if (!Array.isArray(raw)) return [];
  return raw.slice(0, MAX_LIST_ITEMS).map((entry) => {
    const obj = entry && typeof entry === 'object' ? (entry as Record<string, unknown>) : {};
    const rawPrice = Number(obj.valor);
    return {
      item: clampString(obj.item, 160),
      categoria: clampString(obj.categoria, 80),
      quantidade: clampQuantity(obj.quantidade, 1),
      ...(Number.isFinite(rawPrice) && rawPrice >= 0
        ? { valor: Math.min(MAX_PRICE, Math.round(rawPrice * 100) / 100) }
        : {}),
    };
  });
}

export function sanitizeSnapshotExtractedItems(raw: unknown) {
  if (!Array.isArray(raw)) return [];
  return raw.slice(0, MAX_LIST_ITEMS).map((entry) => {
    const obj = entry && typeof entry === 'object' ? (entry as Record<string, unknown>) : {};
    const rawConf = Number(obj.confianca);
    return {
      item: clampString(obj.item, 160),
      categoria: clampString(obj.categoria, 80),
      quantidade: clampQuantity(obj.quantidade, 1),
      comodo: clampString(obj.comodo, 80),
      armario: clampString(obj.armario, 80),
      caixa: clampString(obj.caixa, 80),
      validade: clampString(obj.validade, 24),
      marca: clampString(obj.marca, 80),
      codigo_barras: clampString(obj.codigo_barras, 48),
      confianca: Number.isFinite(rawConf) ? Math.max(0, Math.min(1, rawConf)) : 0,
      observacao: clampString(obj.observacao, 240),
    };
  });
}
