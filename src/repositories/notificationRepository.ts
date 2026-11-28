import { supabase } from '../lib/supabaseClient';
import type { SerializedPushSubscription } from '../lib/webPush';

export interface NotificationPreferences {
  alertar_validade: boolean;
  alertar_estoque_baixo: boolean;
  alertar_convites: boolean;
  canal_email: boolean;
  canal_telegram: boolean;
}

export const DEFAULT_NOTIFICATION_PREFERENCES: NotificationPreferences = {
  alertar_validade: true,
  alertar_estoque_baixo: true,
  alertar_convites: true,
  canal_email: true,
  canal_telegram: true,
};

export interface TelegramChannelInfo {
  chatId: string | null;
  chatTitulo: string | null;
  codigoVinculo: string | null;
  vinculadoEm: string | null;
}

export async function fetchNotificationPreferences(
  unidadeId: string,
  userId: string,
): Promise<NotificationPreferences> {
  const { data, error } = await supabase
    .from('preferencias_notificacao')
    .select('alertar_validade,alertar_estoque_baixo,alertar_convites,canal_email,canal_telegram')
    .eq('unidade_id', unidadeId)
    .eq('user_id', userId)
    .maybeSingle();

  if (error || !data) {
    return { ...DEFAULT_NOTIFICATION_PREFERENCES };
  }

  return {
    alertar_validade: Boolean(data.alertar_validade),
    alertar_estoque_baixo: Boolean(data.alertar_estoque_baixo),
    alertar_convites: Boolean(data.alertar_convites),
    canal_email: data.canal_email ?? true,
    canal_telegram: data.canal_telegram ?? true,
  };
}

export async function saveNotificationPreferences(
  unidadeId: string,
  userId: string,
  prefs: NotificationPreferences,
): Promise<void> {
  const { error } = await supabase
    .from('preferencias_notificacao')
    .upsert(
      {
        unidade_id: unidadeId,
        user_id: userId,
        ...prefs,
        atualizado_em: new Date().toISOString(),
      },
      { onConflict: 'unidade_id,user_id' },
    );

  if (error) throw error;
}

export async function savePushSubscription(
  unidadeId: string,
  userId: string,
  sub: SerializedPushSubscription,
): Promise<void> {
  const { error } = await supabase
    .from('push_subscriptions')
    .upsert(
      {
        unidade_id: unidadeId,
        user_id: userId,
        endpoint: sub.endpoint,
        p256dh: sub.p256dh,
        auth: sub.auth,
        user_agent: typeof navigator !== 'undefined' ? navigator.userAgent.slice(0, 250) : null,
        ativo: true,
        atualizado_em: new Date().toISOString(),
      },
      { onConflict: 'user_id,endpoint' },
    );

  if (error) throw error;
}

export async function deactivatePushSubscription(userId: string, endpoint: string): Promise<void> {
  const { error } = await supabase
    .from('push_subscriptions')
    .update({ ativo: false, atualizado_em: new Date().toISOString() })
    .eq('user_id', userId)
    .eq('endpoint', endpoint);

  if (error) throw error;
}

export async function sendTestPushAlert(unidadeId: string, unidadeNome: string): Promise<{ sent: number }> {
  const { data, error } = await supabase.functions.invoke('send-push-alerts', {
    body: {
      unidadeId,
      action: 'test',
      title: `Ordo Domus · ${unidadeNome}`,
      body: 'Notificações Push ativadas neste dispositivo!',
      url: '/',
    },
  });

  if (error) throw error;
  return { sent: Number((data as { sent?: number })?.sent ?? 0) };
}

export async function fetchTelegramChannel(unidadeId: string): Promise<TelegramChannelInfo> {
  const { data, error } = await supabase
    .from('canais_telegram_unidade')
    .select('chat_id,chat_titulo,codigo_vinculo,vinculado_em')
    .eq('unidade_id', unidadeId)
    .maybeSingle();

  if (error || !data) {
    return { chatId: null, chatTitulo: null, codigoVinculo: null, vinculadoEm: null };
  }

  return {
    chatId: data.chat_id ?? null,
    chatTitulo: data.chat_titulo ?? null,
    codigoVinculo: data.codigo_vinculo ?? null,
    vinculadoEm: data.vinculado_em ?? null,
  };
}

export async function generateTelegramLinkCode(unidadeId: string): Promise<string> {
  const { data, error } = await supabase.rpc('gerar_codigo_vinculo_telegram', {
    p_unidade_id: unidadeId,
  });

  if (error || !data) {
    throw error || new Error('Não foi possível gerar o código de vínculo.');
  }
  return String(data);
}

export async function unlinkTelegramChannel(unidadeId: string): Promise<void> {
  const { error } = await supabase
    .from('canais_telegram_unidade')
    .delete()
    .eq('unidade_id', unidadeId);

  if (error) throw error;
}

export async function sendTelegramAlert(unidadeId: string, text: string): Promise<{ chatTitulo: string }> {
  const { data, error } = await supabase.functions.invoke('send-telegram-alert', {
    body: { unidadeId, text },
  });

  if (error) throw error;
  return { chatTitulo: String((data as { chatTitulo?: string })?.chatTitulo || 'Grupo') };
}

export async function sendEmailDigest(
  unidadeId: string,
  subject: string,
  text: string,
): Promise<{ sent: number }> {
  const { data, error } = await supabase.functions.invoke('send-email-digest', {
    body: { unidadeId, subject, text },
  });

  if (error) throw error;
  return { sent: Number((data as { sent?: number })?.sent ?? 0) };
}

export async function notifyNewInviteAccess(requesterName: string): Promise<void> {
  try {
    await supabase.functions.invoke('notify-new-invite', {
      body: { requesterName },
    });
  } catch {
    // Notificacao em segundo plano nao deve bloquear a solicitacao de acesso
  }
}
