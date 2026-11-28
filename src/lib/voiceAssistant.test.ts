import { describe, expect, it } from 'vitest';
import { classifyVoiceCommand, extractWakeWordCommand } from './voiceAssistant';
import type { InventoryItem } from '../types/domain';

const sampleInventory: InventoryItem[] = [
  {
    id: '1',
    unidade_id: 'u1',
    nome: 'Azeite Extra Virgem',
    categoria: 'Alimentos',
    comodo: 'Cozinha',
    armario: 'Armário 1',
    caixa: '',
    quantidade: 2,
    validade: '12/2026',
  },
  {
    id: '2',
    unidade_id: 'u1',
    nome: 'Café Torrado',
    categoria: 'Alimentos',
    comodo: 'Despensa',
    armario: '',
    caixa: '',
    quantidade: 3,
    validade: '',
  },
];

describe('voiceAssistant', () => {
  it('extracts command after configurable wake word', () => {
    expect(extractWakeWordCommand('Judite, onde está o azeite?', 'Judite')).toEqual({
      matched: true,
      command: 'onde está o azeite?',
    });
    expect(extractWakeWordCommand('Ordo Domus usei 1 café', 'OrdoDomus')).toEqual({
      matched: true,
      command: 'usei 1 café',
    });
    expect(extractWakeWordCommand('comprei leite hoje', 'Jarvis')).toEqual({
      matched: false,
      command: '',
    });
  });

  it('answers location queries directly from inventory', () => {
    const result = classifyVoiceCommand('onde está o azeite?', sampleInventory);
    expect(result.intent).toBe('query');
    if (result.intent === 'query') {
      expect(result.matches).toHaveLength(1);
      expect(result.spokenReply).toContain('Cozinha, Armário 1');
      expect(result.spokenReply).toContain('quantidade 2');
    }
  });

  it('classifies consume intent and finds matching inventory item', () => {
    const result = classifyVoiceCommand('usei um pacote de café', sampleInventory);
    expect(result.intent).toBe('consume');
    if (result.intent === 'consume') {
      expect(result.quantity).toBe(1);
      expect(result.matchedItem?.id).toBe('2');
    }
  });

  it('classifies navigation and entry commands', () => {
    const nav = classifyVoiceCommand('abrir faltas', sampleInventory);
    expect(nav.intent).toBe('navigate');

    const entry = classifyVoiceCommand('comprei 2 leites na geladeira', sampleInventory);
    expect(entry.intent).toBe('entry');
  });
});
