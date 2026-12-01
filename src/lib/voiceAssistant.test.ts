import { describe, expect, it } from 'vitest';
import { classifyVoiceCommand, extractWakeWordCommand, singularizePtToken } from './voiceAssistant';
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
  {
    id: '3',
    unidade_id: 'u1',
    nome: 'Leite Parmalat',
    categoria: 'Laticínios',
    comodo: 'Quarto',
    armario: '',
    caixa: '',
    quantidade: 4,
    validade: '',
  },
  {
    id: '4',
    unidade_id: 'u1',
    nome: 'Leite Condensado',
    categoria: 'Laticínios',
    comodo: 'Despensa',
    armario: '',
    caixa: '',
    quantidade: 2,
    validade: '',
  },
];

describe('voiceAssistant', () => {
  it('singularizes Portuguese plural tokens', () => {
    expect(singularizePtToken('leites')).toBe('leite');
    expect(singularizePtToken('pães')).toBe('pao');
    expect(singularizePtToken('limões')).toBe('limao');
    expect(singularizePtToken('itens')).toBe('item');
  });

  it('extracts command after configurable wake word', () => {
    expect(extractWakeWordCommand('Judite, onde está o azeite?', 'Judite')).toEqual({
      matched: true,
      command: 'onde está o azeite?',
    });
    expect(extractWakeWordCommand('Ordo Domus usei 1 café', 'OrdoDomus')).toEqual({
      matched: true,
      command: 'usei 1 café',
    });
    expect(extractWakeWordCommand('aham agora Judite, onde está o azeite?', 'Judite')).toEqual({
      matched: true,
      command: 'onde está o azeite?',
    });
    expect(extractWakeWordCommand('Judith Abrir dashboard', 'Judite')).toEqual({
      matched: true,
      command: 'Abrir dashboard',
    });
    expect(extractWakeWordCommand('comprei leite hoje', 'Jarvis')).toEqual({
      matched: false,
      command: '',
    });
  });

  it('answers location and plural queries listing matching variants', () => {
    const result = classifyVoiceCommand('onde está o azeite?', sampleInventory);
    expect(result.intent).toBe('query');
    if (result.intent === 'query') {
      expect(result.matches).toHaveLength(1);
      expect(result.spokenReply).toContain('Cozinha, Armário 1');
      expect(result.spokenReply).toContain('quantidade 2');
    }

    const pluralMilk = classifyVoiceCommand('quantos leites nós temos', sampleInventory);
    expect(pluralMilk.intent).toBe('query');
    if (pluralMilk.intent === 'query') {
      expect(pluralMilk.query).toBe('leites');
      expect(pluralMilk.matches).toHaveLength(2);
      expect(pluralMilk.spokenReply).toContain('Leite Parmalat');
      expect(pluralMilk.spokenReply).toContain('Leite Condensado');
    }

    const specificMilk = classifyVoiceCommand('temos leite condensado?', sampleInventory);
    expect(specificMilk.intent).toBe('query');
    if (specificMilk.intent === 'query') {
      expect(specificMilk.matches).toHaveLength(1);
      expect(specificMilk.matches[0].nome).toBe('Leite Condensado');
    }

    const notFound = classifyVoiceCommand('temos gelatina no inventário', sampleInventory);
    expect(notFound.intent).toBe('query');
    if (notFound.intent === 'query') {
      expect(notFound.query).toBe('gelatina');
      expect(notFound.matches).toHaveLength(0);
    }
  });

  it('classifies consume intent and finds matching inventory item', () => {
    const result = classifyVoiceCommand('usei um pacote de café', sampleInventory);
    expect(result.intent).toBe('consume');
    if (result.intent === 'consume') {
      expect(result.quantity).toBe(1);
      expect(result.matchedItem?.id).toBe('2');
    }

    const retirei = classifyVoiceCommand('retirei um leite condensado', sampleInventory);
    expect(retirei.intent).toBe('consume');
    if (retirei.intent === 'consume') {
      expect(retirei.quantity).toBe(1);
      expect(retirei.matchedItem?.id).toBe('4');
    }
  });

  it('classifies navigation and entry commands', () => {
    const nav = classifyVoiceCommand('abrir faltas', sampleInventory);
    expect(nav.intent).toBe('navigate');

    const entry = classifyVoiceCommand('comprei 2 leites na geladeira', sampleInventory);
    expect(entry.intent).toBe('entry');
  });
});
