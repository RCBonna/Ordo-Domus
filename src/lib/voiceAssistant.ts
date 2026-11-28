import { normalizarBusca } from './utils';
import type { InventoryItem } from '../types/domain';
import type { AppTab } from '../components/MainHeader';

export interface VoiceAssistantSettings {
  assistantName: string;
  speakResponses: boolean;
}

const DEFAULT_VOICE_SETTINGS: VoiceAssistantSettings = {
  assistantName: 'OrdoDomus',
  speakResponses: true,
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
    };
    window.localStorage.setItem(getVoiceStorageKey(userKey), JSON.stringify(clean));
  } catch {
    // Ignora falha de armazenamento em modo privado
  }
}

function normalizeWakeToken(text: string): string {
  return normalizarBusca(text).replace(/[^a-z0-9]/g, '');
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
  let accumulated = '';
  for (let i = 0; i < Math.min(words.length, 3); i += 1) {
    accumulated += normalizeWakeToken(words[i]);
    if (accumulated === target) {
      const rest = words.slice(i + 1).join(' ').replace(/^[,.:;!?\-\s]+/, '').trim();
      return { matched: true, command: rest };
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

  // 2. Consulta de localização / quantidade ("onde está o azeite", "tem leite", "quantos cafés")
  const queryMatch = norm.match(/^(?:onde esta|onde fica|onde guardei|cad[eê]|tem|quantos|quantas|buscar|procurar)\s+(?:o|a|os|as|um|uma|de\s+)?(.+)$/);
  if (queryMatch) {
    const query = queryMatch[1].replace(/[?!.]+$/, '').trim();
    const matches = inventory.filter((item) => {
      const nameNorm = normalizarBusca(item.nome);
      return nameNorm.includes(query) || query.includes(nameNorm);
    });

    if (matches.length === 0) {
      return {
        intent: 'query',
        query,
        matches: [],
        spokenReply: `Não encontrei ${query} no inventário.`,
      };
    }

    const top = matches.slice(0, 2).map((item) => {
      const local = [item.comodo, item.armario, item.caixa].filter(Boolean).join(', ');
      return `${item.nome} está em ${local || 'local não informado'}, quantidade ${item.quantidade}`;
    });

    return {
      intent: 'query',
      query,
      matches,
      spokenReply: top.join('. ') + '.',
    };
  }

  // 3. Consumo / Saída ("usei 1 pacote de café", "tirei 2 leites", "gastei ...")
  const consumeMatch = norm.match(/^(?:usei|consumi|tirei|gastei|peguei|acabou|baixar|dar baixa em)\s+(.+)$/);
  if (consumeMatch) {
    const { quantity, remainder } = parseQuantityPrefix(consumeMatch[1]);
    const cleanedItem = remainder
      .replace(/^(?:pacotes?|unidades?|caixas?|latas?|garrafas?|sacos?|vidros?)\s+(?:de\s+)?/i, '')
      .replace(/^(?:de|do|da|dos|das|o|a)\s+/i, '')
      .trim();

    const matchedItem =
      inventory.find((item) => normalizarBusca(item.nome) === cleanedItem) ??
      inventory.find((item) => {
        const n = normalizarBusca(item.nome);
        return n.includes(cleanedItem) || (cleanedItem.length >= 3 && cleanedItem.includes(n));
      }) ??
      null;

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
    spokenReply: 'Processando entrada no estoque.',
  };
}

export function speakText(text: string): void {
  if (typeof window === 'undefined' || !('speechSynthesis' in window) || !text.trim()) return;
  try {
    window.speechSynthesis.cancel();
    const utterance = new SpeechSynthesisUtterance(text);
    utterance.lang = 'pt-BR';
    utterance.rate = 1.05;
    window.speechSynthesis.speak(utterance);
  } catch {
    // Ignora caso TTS esteja indisponível no dispositivo
  }
}

export function isSpeechRecognitionSupported(): boolean {
  if (typeof window === 'undefined') return false;
  const w = window as unknown as { SpeechRecognition?: unknown; webkitSpeechRecognition?: unknown };
  return Boolean(w.SpeechRecognition || w.webkitSpeechRecognition);
}
