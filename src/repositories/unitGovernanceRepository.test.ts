import { beforeEach, describe, expect, it, vi } from 'vitest';

const { mockRpc } = vi.hoisted(() => ({
  mockRpc: vi.fn(),
}));

vi.mock('../lib/supabaseClient', () => ({
  supabase: {
    rpc: mockRpc,
  },
}));

import {
  createUnitWithAdmin,
  getOrRegenerateInviteCode,
  requestUnitAccessByInvite,
} from './unitGovernanceRepository';

describe('unitGovernanceRepository', () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it('cria unidade com admin de forma transacional via RPC', async () => {
    mockRpc.mockResolvedValue({
      data: { id: 'u-1', nome: 'Casa Praia', codigo_convite: 'convite-123' },
      error: null,
    });

    const result = await createUnitWithAdmin({
      nomeUnidade: '  Casa Praia  ',
      nomeExibicao: '  Roberto  ',
    });

    expect(mockRpc).toHaveBeenCalledWith('criar_unidade_com_admin', {
      p_nome: 'Casa Praia',
      p_nome_perfil: 'Roberto',
    });
    expect(result).toEqual({
      id: 'u-1',
      nome: 'Casa Praia',
      codigo_convite: 'convite-123',
    });
  });

  it('solicita acesso usando codigo_convite dedicado sem enviar papel ou status do cliente', async () => {
    mockRpc.mockResolvedValue({
      data: { unidade_nome: 'Casa Praia', status: 'pendente' },
      error: null,
    });

    await requestUnitAccessByInvite({
      codigoConvite: '  convite-abc  ',
      nomeExibicao: '  Convidado  ',
    });

    expect(mockRpc).toHaveBeenCalledWith('solicitar_acesso_por_convite', {
      p_codigo_convite: 'convite-abc',
      p_nome_perfil: 'Convidado',
    });
  });

  it('obtem ou regenera codigo de convite via RPC governada', async () => {
    mockRpc.mockResolvedValue({
      data: 'novo-codigo-uuid',
      error: null,
    });

    const result = await getOrRegenerateInviteCode('unit-id-1', true);

    expect(mockRpc).toHaveBeenCalledWith('obter_ou_regenerar_codigo_convite', {
      p_unidade_id: 'unit-id-1',
      p_regenerar: true,
    });
    expect(result).toEqual({
      code: 'novo-codigo-uuid',
      isDedicatedCode: true,
    });
  });
});
