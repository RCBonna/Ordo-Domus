import { supabase } from '../lib/supabaseClient';
import type { SerializedPushSubscription } from '../lib/webPush';

export interface NotificationPreferences {
  alertar_validade: boolean;
  alertar_estoque_baixo: boolean;
  alertar_convites: boolean;
}

export const DEFAULT_NOTIFICATION_PREFERENCES: NotificationPreferences = {
  alertar_validade: true,
  alertar_estoque_baixo: true,
  alertar_convites: true,
};

export async function fetchNotificationPreferences(
  unidadeId: string,
  userId: string,
): Promise<NotificationPreferences> {
  const { data, error } = await supabase
    .from('preferencias_notificacao')
    .select('alertar_validade,alertar_estoque_baixo,alertar_convites')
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
