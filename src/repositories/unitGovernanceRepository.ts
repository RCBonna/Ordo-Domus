import { supabase } from '../lib/supabaseClient';
import { logger } from '../lib/logger';

export interface CreateUnitWithAdminParams {
  nomeUnidade: string;
  nomeExibicao: string;
}

export interface RequestUnitAccessParams {
  codigoConvite: string;
  nomeExibicao: string;
}

function isMissingRpcError(error: { code?: string; message?: string } | null, rpcName: string) {
  const message = error?.message?.toLowerCase() || '';
  return error?.code === 'PGRST202' || message.includes(rpcName.toLowerCase());
}

export async function createUnitWithAdmin({
  nomeUnidade,
  nomeExibicao,
}: CreateUnitWithAdminParams): Promise<{ id: string; nome: string; codigo_convite?: string }> {
  const cleanUnitName = nomeUnidade.trim();
  const cleanProfileName = nomeExibicao.trim();

  const { data, error } = await supabase.rpc('criar_unidade_com_admin', {
    p_nome: cleanUnitName,
    p_nome_perfil: cleanProfileName,
  });

  if (!error && data) {
    return data as { id: string; nome: string; codigo_convite?: string };
  }

  if (error && !isMissingRpcError(error, 'criar_unidade_com_admin')) {
    throw new Error(error.message || 'Não foi possível criar a unidade.');
  }

  logger.warn('RPC criar_unidade_com_admin ainda nao publicada; usando fallback legado.');

  const { data: userData } = await supabase.auth.getUser();
  if (!userData.user) {
    throw new Error('Usuário não logado.');
  }

  const { error: profileError } = await supabase
    .from('perfis')
    .upsert({
      id: userData.user.id,
      nome: cleanProfileName,
      email: userData.user.email || null,
    }, { onConflict: 'id' });

  if (profileError) throw new Error(profileError.message);

  const newUnitId = crypto.randomUUID();
  const { error: unitError } = await supabase
    .from('unidades')
    .insert({ id: newUnitId, nome: cleanUnitName });

  if (unitError) throw new Error(unitError.message);

  const { error: memberError } = await supabase
    .from('membros_unidades')
    .insert({
      unidade_id: newUnitId,
      user_id: userData.user.id,
      papel: 'admin',
      status: 'aprovado',
    });

  if (memberError) throw new Error(memberError.message);

  return { id: newUnitId, nome: cleanUnitName };
}

export async function requestUnitAccessByInvite({
  codigoConvite,
  nomeExibicao,
}: RequestUnitAccessParams): Promise<void> {
  const cleanCode = codigoConvite.trim();
  const cleanProfileName = nomeExibicao.trim();

  const { error } = await supabase.rpc('solicitar_acesso_por_convite', {
    p_codigo_convite: cleanCode,
    p_nome_perfil: cleanProfileName,
  });

  if (!error) {
    return;
  }

  if (!isMissingRpcError(error, 'solicitar_acesso_por_convite')) {
    throw new Error(error.message || 'Não foi possível solicitar acesso à unidade.');
  }

  logger.warn('RPC solicitar_acesso_por_convite ainda nao publicada; usando fallback legado.');

  const { data: userData } = await supabase.auth.getUser();
  if (!userData.user) {
    throw new Error('Usuário não logado.');
  }

  const { error: profileError } = await supabase
    .from('perfis')
    .upsert({
      id: userData.user.id,
      nome: cleanProfileName,
      email: userData.user.email || null,
    }, { onConflict: 'id' });

  if (profileError) throw new Error(profileError.message);

  const { error: memberError } = await supabase
    .from('membros_unidades')
    .insert({
      unidade_id: cleanCode,
      user_id: userData.user.id,
      papel: 'convidado',
      status: 'pendente',
    });

  if (memberError) {
    if (memberError.code === '23503') {
      throw new Error('Código de convite inválido ou expirado.');
    }
    if (memberError.code === '23505') {
      throw new Error('Você já enviou uma solicitação para esta unidade.');
    }
    throw new Error(memberError.message);
  }
}

export async function getOrRegenerateInviteCode(
  unidadeId: string,
  regenerate = false,
): Promise<{ code: string; isDedicatedCode: boolean }> {
  const { data, error } = await supabase.rpc('obter_ou_regenerar_codigo_convite', {
    p_unidade_id: unidadeId,
    p_regenerar: regenerate,
  });

  if (!error && typeof data === 'string' && data.trim()) {
    return {
      code: data.trim(),
      isDedicatedCode: true,
    };
  }

  if (error && !isMissingRpcError(error, 'obter_ou_regenerar_codigo_convite')) {
    throw new Error(error.message || 'Não foi possível obter o código de convite.');
  }

  if (regenerate) {
    throw new Error('Aplique a migration de segurança no Supabase para habilitar a rotação de código de convite.');
  }

  return {
    code: unidadeId,
    isDedicatedCode: false,
  };
}

export interface SendUnitInviteEmailParams {
  unidadeId: string;
  nomeConvidado: string;
  emailConvidado: string;
  appUrl: string;
}

export interface SendUnitInviteEmailResult {
  ok: boolean;
  inviteUrl?: string;
  resendNotConfigured?: boolean;
  errorMessage?: string;
}

export async function sendUnitInviteEmail({
  unidadeId,
  nomeConvidado,
  emailConvidado,
  appUrl,
}: SendUnitInviteEmailParams): Promise<SendUnitInviteEmailResult> {
  const { data, error } = await supabase.functions.invoke('send-unit-invite', {
    body: {
      unidadeId,
      nomeConvidado: nomeConvidado.trim(),
      emailConvidado: emailConvidado.trim().toLowerCase(),
      appUrl: appUrl.trim(),
    },
  });

  if (error) {
    const context = (error as { context?: Response }).context;
    if (context && typeof context.json === 'function') {
      try {
        const payload = (await context.json()) as {
          error?: string;
          code?: string;
          inviteUrl?: string;
        };
        if (payload.code === 'RESEND_NOT_CONFIGURED') {
          return {
            ok: false,
            inviteUrl: payload.inviteUrl,
            resendNotConfigured: true,
            errorMessage: payload.error || 'Envio automático ainda não configurado no servidor (RESEND_API_KEY ausente).',
          };
        }
        if (payload.error) {
          throw new Error(payload.error);
        }
      } catch (parseErr) {
        if (parseErr instanceof Error && parseErr.message !== error.message) {
          throw parseErr;
        }
      }
    }
    throw new Error(error.message || 'Não foi possível enviar o convite por e-mail.');
  }

  return {
    ok: true,
    inviteUrl: (data as { inviteUrl?: string } | null)?.inviteUrl,
  };
}
