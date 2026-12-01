import { normalizarBusca } from './utils';
import type { InventoryItem } from '../types/domain';
import type { AppTab } from '../components/MainHeader';

export type VoiceGender = 'female' | 'male';

export interface VoiceAssistantSettings {
  assistantName: string;
  speakResponses: boolean;
  voiceGender: VoiceGender;
}

const DEFAULT_VOICE_SETTINGS: VoiceAssistantSettings = {
  assistantName: 'OrdoDomus',
  speakResponses: true,
  voiceGender: 'female',
};

function getVoiceStorageKey(userKey?: string | null): string {
  const normalized = userKey?.trim().toLowerCase();
  return normalized ? `ordo-domus:voice:${normalized}` : 'ordo-domus:voice:default';
}

export function loadVoiceSettings(userKey?: string | null): VoiceAssistantSettings {
  if (typeof window === 'undefined') return { ...DEFAULT_VOICE_SETTINGS };
  try {
    const raw = window.localStorage.getItem(getVoiceStorageKey(userKey));
    if (!raw) return { ...DEFAULT_VOICE_SETTINGS };
    const parsed = JSON.parse(raw) as Partial<VoiceAssistantSettings>;
    const name = typeof parsed.assistantName === 'string' && parsed.assistantName.trim()
      ? parsed.assistantName.trim().slice(0, 32)
      : DEFAULT_VOICE_SETTINGS.assistantName;
    return {
      assistantName: name,
      speakResponses: parsed.speakResponses ?? true,
      voiceGender: parsed.voiceGender === 'male' ? 'male' : 'female',
    };
  } catch {
    return { ...DEFAULT_VOICE_SETTINGS };
  }
}

export function saveVoiceSettings(userKey: string | null | undefined, settings: VoiceAssistantSettings): void {
  if (typeof window === 'undefined') return;
  try {
    const clean: VoiceAssistantSettings = {
      assistantName: settings.assistantName.trim().slice(0, 32) || DEFAULT_VOICE_SETTINGS.assistantName,
      speakResponses: Boolean(settings.speakResponses),
      voiceGender: settings.voiceGender === 'male' ? 'male' : 'female',
    };
    window.localStorage.setItem(getVoiceStorageKey(userKey), JSON.stringify(clean));
  } catch {
    // Ignora falha de armazenamento em modo privado
  }
}

function normalizeWakeToken(text: string): string {
  return normalizarBusca(text)
    .replace(/[^a-z0-9]/g, '')
    .replace(/th/g, 't')
    .replace(/ph/g, 'f')
    .replace(/y/g, 'i')
    .replace(/(.)\1+/g, '$1');
}

function editDistance(a: string, b: string): number {
  const m = a.length;
  const n = b.length;
  const dp: number[] = Array.from({ length: n + 1 }, (_, j) => j);
  for (let i = 1; i <= m; i += 1) {
    let prev = dp[0];
    dp[0] = i;
    for (let j = 1; j <= n; j += 1) {
      const temp = dp[j];
      dp[j] = a[i - 1] === b[j - 1] ? prev : 1 + Math.min(prev, dp[j], dp[j - 1]);
      prev = temp;
    }
  }
  return dp[n];
}

function isWakeTokenMatch(candidate: string, target: string): boolean {
  if (!candidate || !target) return false;
  if (candidate === target) return true;
  if (target.length >= 5 && Math.abs(candidate.length - target.length) <= 1) {
    return editDistance(candidate, target) <= 1;
  }
  return false;
}

const QUERY_STOPWORDS = new Set([
  'o', 'a', 'os', 'as', 'um', 'uma', 'uns', 'umas',
  'de', 'do', 'da', 'dos', 'das', 'que', 'em', 'no', 'na',
  'nos', 'temos', 'tem', 'ha', 'existe', 'algum', 'alguma',
]);

export function singularizePtToken(rawToken: string): string {
  const token = normalizarBusca(rawToken).replace(/[^a-z0-9]/g, '');
  if (token.length <= 2) return token;

  if (/(oes|aes|aos)$/.test(token) && token.length >= 4) {
    return token.replace(/(oes|aes|aos)$/, 'ao');
  }
  if (/(ais|eis|ois|uis)$/.test(token) && token.length > 4) {
    return token.replace(/is$/, 'l');
  }
  if (token.endsWith('ns') && token.length > 3) {
    return `${token.slice(0, -2)}m`;
  }
  if (/(res|zes|ses|nes)$/.test(token) && token.length > 4) {
    return token.slice(0, -2);
  }
  if (token.endsWith('s') && !token.endsWith('ss')) {
    return token.slice(0, -1);
  }
  return token;
}

function tokenizeQuery(text: string): string[] {
  return normalizarBusca(text)
    .split(/\s+/)
    .map((w) => w.replace(/[^a-z0-9]/g, ''))
    .filter((w) => w.length > 0 && !QUERY_STOPWORDS.has(w))
    .map(singularizePtToken)
    .filter(Boolean);
}

export function findInventoryMatches(queryText: string, inventory: InventoryItem[]): InventoryItem[] {
  const queryTokens = tokenizeQuery(queryText);
  if (queryTokens.length === 0) return [];

  return inventory.filter((item) => {
    const itemTokens = normalizarBusca(item.nome)
      .split(/\s+/)
      .map((w) => singularizePtToken(w))
      .filter(Boolean);

    return queryTokens.every((qt) =>
      itemTokens.some((it) => it === qt || it.startsWith(qt) || (it.length >= 3 && qt.startsWith(it))),
    );
  });
}

export function extractWakeWordCommand(
  transcript: string,
  assistantName: string,
): { matched: boolean; command: string } {
  const cleanTranscript = transcript.trim();
  if (!cleanTranscript) return { matched: false, command: '' };

  const target = normalizeWakeToken(assistantName || 'OrdoDomus');
  if (!target) return { matched: false, command: '' };

  const words = cleanTranscript.split(/\s+/);
  // Procura o nome da assistente em qualquer posicao (ex.: ruido antes de "Judite ...")
  for (let start = 0; start < words.length; start += 1) {
    let accumulated = '';
    for (let end = start; end < Math.min(words.length, start + 3); end += 1) {
      accumulated += normalizeWakeToken(words[end]);
      if (isWakeTokenMatch(accumulated, target)) {
        const rest = words.slice(end + 1).join(' ').replace(/^[,.:;!?\-\s]+/, '').trim();
        return { matched: true, command: rest };
      }
      if (accumulated.length > target.length + 1) break;
    }
  }

  return { matched: false, command: '' };
}

const NUMBER_WORDS: Record<string, number> = {
  um: 1,
  uma: 1,
  dois: 2,
  duas: 2,
  tres: 3,
  três: 3,
  quatro: 4,
  cinco: 5,
  seis: 6,
};

function parseQuantityPrefix(text: string): { quantity: number; remainder: string } {
  const numericMatch = text.match(/^\s*(\d+)\s+(.*)$/i);
  if (numericMatch) {
    return {
      quantity: Math.max(1, Number(numericMatch[1]) || 1),
      remainder: numericMatch[2].trim(),
    };
  }

  const wordMatch = text.match(/^\s*(um|uma|dois|duas|tres|três|quatro|cinco|seis)\s+(.*)$/i);
  if (wordMatch) {
    return {
      quantity: NUMBER_WORDS[wordMatch[1].toLowerCase()] ?? 1,
      remainder: wordMatch[2].trim(),
    };
  }

  return { quantity: 1, remainder: text.trim() };
}

export type VoiceCommandClassification =
  | { intent: 'navigate'; tab: AppTab; isConsumoMode: boolean; searchTerm?: string; spokenReply: string }
  | { intent: 'query'; query: string; matches: InventoryItem[]; spokenReply: string }
  | { intent: 'consume'; rawText: string; quantity: number; itemQuery: string; matchedItem: InventoryItem | null; spokenReply: string }
  | { intent: 'entry'; rawText: string; spokenReply: string };

export function classifyVoiceCommand(
  command: string,
  inventory: InventoryItem[],
): VoiceCommandClassification {
  const clean = command.trim();
  const norm = normalizarBusca(clean);

  // 1. Navegação direta
  if (/^(ir para|abrir|mostrar|ver)\s+(faltas|lista de compras|compras)/.test(norm) || norm === 'modo mercado') {
    return {
      intent: 'navigate',
      tab: 'compras',
      isConsumoMode: false,
      spokenReply: 'Abrindo a lista de compras.',
    };
  }
  if (/^(ir para|abrir|mostrar|ver)\s+(estoque|inventario)/.test(norm)) {
    return {
      intent: 'navigate',
      tab: 'inventário',
      isConsumoMode: false,
      spokenReply: 'Abrindo o inventário.',
    };
  }
  if (/^(ir para|abrir|mostrar|ver)\s+(consumo|saida)/.test(norm)) {
    return {
      intent: 'navigate',
      tab: 'inventário',
      isConsumoMode: true,
      spokenReply: 'Abrindo o modo consumo.',
    };
  }
  if (/^(ir para|abrir|mostrar|ver)\s+(dashboard|resumo|estatisticas)/.test(norm)) {
    return {
      intent: 'navigate',
      tab: 'dashboard',
      isConsumoMode: false,
      spokenReply: 'Abrindo o dashboard.',
    };
  }
  if (/^(ir para|abrir|mostrar|ver)\s+(entrada|adicionar|cadastrar)/.test(norm)) {
    return {
      intent: 'navigate',
      tab: 'entrada',
      isConsumoMode: false,
      spokenReply: 'Abrindo a tela de entrada.',
    };
  }

  // 2. Consulta de localização / quantidade ("onde está o azeite", "quantos leites nós temos", "quanto leite tem")
  const queryMatch = norm.match(
    /^(?:onde esta|onde fica|onde guardei|cad[eê]|temos|tem|ha|existe|quantos|quantas|quanto|qual|quais|buscar|procurar|confere se tem|ve se tem|verifique se tem|contra)\s+(?:o|a|os|as|um|uma|algum|alguma|de\s+)?(.+)$/,
  );
  if (queryMatch) {
    let query = queryMatch[1].replace(/[?!.]+$/, '').trim();
    let prev = '';
    while (prev !== query) {
      prev = query;
      query = query
        .replace(/\s+(?:que\s+)?(?:nos\s+temos|temos|tem|ha|existe|no\s+inventario|no\s+estoque|em\s+casa|na\s+casa|aqui)$/i, '')
        .trim();
    }

    const matches = findInventoryMatches(query, inventory);

    if (matches.length === 0) {
      return {
        intent: 'query',
        query,
        matches: [],
        spokenReply: `Não encontrei ${query} no inventário.`,
      };
    }

    const top = matches.slice(0, 3).map((item) => {
      const local = [item.comodo, item.armario, item.caixa].filter(Boolean).join(', ');
      return `${item.nome} em ${local || 'local não informado'}, quantidade ${item.quantidade}`;
    });

    const prefix = matches.length > 1 ? `Encontrei ${matches.length} opções: ` : '';
    return {
      intent: 'query',
      query,
      matches,
      spokenReply: prefix + top.join('. ') + '.',
    };
  }

  // 3. Consumo / Saída ("usei 1 pacote de café", "retirei um leite condensado", "tirei 2 leites")
  const consumeMatch = norm.match(
    /^(?:usei|consumi|tirei|retirei|removi|gastei|peguei|acabou|baixar|baixei|dar baixa em|dei baixa em)\s+(.+)$/,
  );
  if (consumeMatch) {
    const { quantity, remainder } = parseQuantityPrefix(consumeMatch[1]);
    const cleanedItem = remainder
      .replace(/^(?:pacotes?|unidades?|caixas?|latas?|garrafas?|sacos?|vidros?)\s+(?:de\s+)?/i, '')
      .replace(/^(?:de|do|da|dos|das|o|a)\s+/i, '')
      .trim();

    const matchedItem = findInventoryMatches(cleanedItem, inventory)[0] ?? null;

    const spokenReply = matchedItem
      ? `Pronto para dar baixa de ${quantity} em ${matchedItem.nome}.`
      : `Não encontrei ${cleanedItem || 'esse item'} no estoque para dar baixa.`;

    return {
      intent: 'consume',
      rawText: clean,
      quantity,
      itemQuery: cleanedItem,
      matchedItem,
      spokenReply,
    };
  }

  // 4. Entrada padrão ("comprei 2 leites...", ou frase livre de cadastro)
  return {
    intent: 'entry',
    rawText: clean,
    spokenReply: 'vamos fazer uma entrada no estoque.',
  };
}

export function formatSpokenReply(userName: string | null | undefined, message: string): string {
  const firstName = userName?.trim().split(/\s+/)[0];
  if (!firstName) return message;
  const trimmed = message.trim();
  if (!trimmed) return '';
  const loweredFirst = trimmed.charAt(0).toLowerCase() + trimmed.slice(1);
  return `${firstName}, ${loweredFirst}`;
}

if (typeof window !== 'undefined' && 'speechSynthesis' in window) {
  // Pre-aquece a lista de vozes (alguns navegadores carregam de forma assincrona)
  window.speechSynthesis.getVoices?.();
}

let pendingSpeechTimer: number | null = null;

export function speakText(text: string, gender: VoiceGender = 'female'): void {
  if (typeof window === 'undefined' || !('speechSynthesis' in window) || !text.trim()) return;
  try {
    if (pendingSpeechTimer !== null) {
      window.clearTimeout(pendingSpeechTimer);
      pendingSpeechTimer = null;
    }
    window.speechSynthesis.cancel();

    const utterance = new SpeechSynthesisUtterance(text);
    utterance.lang = 'pt-BR';
    utterance.rate = 1.03;

    const voices = window.speechSynthesis.getVoices?.() || [];
    const ptBrVoices = voices
      .filter((v) => v.lang.toLowerCase() === 'pt-br')
      .sort((a, b) => a.name.localeCompare(b.name));
    const ptVoices = ptBrVoices.length > 0
      ? ptBrVoices
      : voices.filter((v) => v.lang.toLowerCase().startsWith('pt')).sort((a, b) => a.name.localeCompare(b.name));

    if (ptVoices.length > 0) {
      const malePattern = /(daniel|antonio|antônio|ricardo|felipe|tiago|thiago|duarte|donato|fabio|fábio|humberto|julio|júlio|nicolau|valerio|valério|male|homem)/i;
      const femalePattern = /(maria|francisca|luciana|helena|joana|thalita|vitoria|vitória|camila|fernanda|raquel|brenda|elza|giovanna|leila|leticia|letícia|manuela|yara|female|mulher|google portugu[eê]s)/i;
      const preferred = ptVoices.find((v) =>
        gender === 'male' ? malePattern.test(v.name) : femalePattern.test(v.name),
      );
      utterance.voice = preferred || ptVoices[0];
      if (!preferred) {
        utterance.pitch = gender === 'male' ? 0.88 : 1.08;
      }
    }

    // Aguarda 250ms apos cancel() para o audio do sistema abrir sem cortar a 1a silaba
    pendingSpeechTimer = window.setTimeout(() => {
      pendingSpeechTimer = null;
      window.speechSynthesis.speak(utterance);
    }, 250);
  } catch {
    // Ignora caso TTS esteja indisponível no dispositivo
  }
}

export function isSpeechRecognitionSupported(): boolean {
  if (typeof window === 'undefined') return false;
  const w = window as unknown as { SpeechRecognition?: unknown; webkitSpeechRecognition?: unknown };
  return Boolean(w.SpeechRecognition || w.webkitSpeechRecognition);
}
