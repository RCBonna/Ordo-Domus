import { useEffect, useState } from 'react';
import type { ReactNode } from 'react';
import { Bell, BellOff, Building2, ExternalLink, Loader2, Mic, Monitor, Moon, Save, Send, Settings, Sun, Unlink } from 'lucide-react';
import { toast } from 'sonner';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { supabase } from '../lib/supabaseClient';
import { logger } from '../lib/logger';
import { loadVoiceSettings, saveVoiceSettings, type VoiceAssistantSettings } from '../lib/voiceAssistant';
import {
  getActiveBrowserPushEndpoint,
  isWebPushSupported,
  subscribeBrowserToWebPush,
  unsubscribeBrowserFromWebPush,
} from '../lib/webPush';
import {
  DEFAULT_NOTIFICATION_PREFERENCES,
  deactivatePushSubscription,
  fetchNotificationPreferences,
  fetchTelegramChannel,
  generateTelegramLinkCode,
  saveNotificationPreferences,
  savePushSubscription,
  sendTestPushAlert,
  unlinkTelegramChannel,
  type NotificationPreferences,
  type TelegramChannelInfo,
} from '../repositories/notificationRepository';
import type { ResolvedTheme, ThemePreference } from '../hooks/useThemePreference';

interface UpdatedUnit {
  id: string;
  nome: string;
}

interface UnitSettingsPanelProps {
  papel: string;
  unidadeId: string;
  unidadeNome: string;
  onUnitUpdated: (unit: { id: string; nome: string }) => void;
  themePreference: ThemePreference;
  resolvedTheme: ResolvedTheme;
  onThemePreferenceChange: (preference: ThemePreference) => void;
}

const UNIT_SETTINGS_SAVE_TIMEOUT_MS = 10_000;

function withTimeout<T>(promise: PromiseLike<T>, timeoutMs: number, onTimeout: () => void): Promise<T> {
  return new Promise((resolve, reject) => {
    const timeoutId = window.setTimeout(() => {
      onTimeout();
      reject(new Error('Tempo limite excedido.'));
    }, timeoutMs);

    Promise.resolve(promise).then(
      (value) => {
        window.clearTimeout(timeoutId);
        resolve(value);
      },
      (error) => {
        window.clearTimeout(timeoutId);
        reject(error);
      }
    );
  });
}

export function UnitSettingsPanel({
  papel,
  unidadeId,
  unidadeNome,
  onUnitUpdated,
  themePreference,
  resolvedTheme,
  onThemePreferenceChange,
}: UnitSettingsPanelProps) {
  const [name, setName] = useState(unidadeNome);
  const [isSaving, setIsSaving] = useState(false);
  const [pushSupported] = useState(() => isWebPushSupported());
  const [pushEndpoint, setPushEndpoint] = useState<string | null>(null);
  const [isPushBusy, setIsPushBusy] = useState(false);
  const [isTestingPush, setIsTestingPush] = useState(false);
  const [prefs, setPrefs] = useState<NotificationPreferences>(DEFAULT_NOTIFICATION_PREFERENCES);
  const [userId, setUserId] = useState<string | null>(null);
  const [telegramChannel, setTelegramChannel] = useState<TelegramChannelInfo>({
    chatId: null,
    chatTitulo: null,
    codigoVinculo: null,
    vinculadoEm: null,
  });
  const [isTelegramBusy, setIsTelegramBusy] = useState(false);
  const [voiceSettings, setVoiceSettings] = useState<VoiceAssistantSettings>(() => loadVoiceSettings(null));
  const [userEmailKey, setUserEmailKey] = useState<string | null>(null);

  useEffect(() => {
    let active = true;
    void (async () => {
      const [{ data }, endpoint] = await Promise.all([
        supabase.auth.getUser(),
        getActiveBrowserPushEndpoint(),
      ]);
      if (!active) return;
      const uid = data.user?.id ?? null;
      const emailKey = data.user?.email ?? uid;
      setUserId(uid);
      setUserEmailKey(emailKey);
      setVoiceSettings(loadVoiceSettings(emailKey));
      setPushEndpoint(endpoint);
      if (uid) {
        const [loaded, tg] = await Promise.all([
          fetchNotificationPreferences(unidadeId, uid),
          papel === 'admin' ? fetchTelegramChannel(unidadeId) : Promise.resolve(null),
        ]);
        if (active) {
          setPrefs(loaded);
          if (tg) setTelegramChannel(tg);
        }
      }
    })();
    return () => { active = false; };
  }, [unidadeId, papel]);
  const isAdmin = papel === 'admin';
  const normalizedName = name.trim();
  const hasChanges = normalizedName !== unidadeNome.trim();

  useEffect(() => {
    setName(unidadeNome);
  }, [unidadeNome]);

  const saveSettings = async () => {
    if (!isAdmin || !hasChanges || !normalizedName) return;

    setIsSaving(true);
    const abortController = new AbortController();

    try {
      const { data, error } = await withTimeout(
        supabase
          .rpc('atualizar_configuracao_unidade', {
            p_unidade_id: unidadeId,
            p_nome: normalizedName,
          })
          .abortSignal(abortController.signal)
          .single(),
        UNIT_SETTINGS_SAVE_TIMEOUT_MS,
        () => abortController.abort()
      );

      const updatedUnit = data as UpdatedUnit | null;

      if (error || !updatedUnit) {
        logger.warn('Falha ao atualizar configuracao da unidade.');
        toast.error(error?.message || 'Nao foi possivel atualizar a unidade.');
        return;
      }

      onUnitUpdated({ id: updatedUnit.id, nome: updatedUnit.nome });
      toast.success('Unidade atualizada.');
    } catch {
      logger.warn('Falha ao atualizar configuracao da unidade.');
      toast.error('Nao foi possivel salvar agora. Tente novamente em instantes.');
    } finally {
      setIsSaving(false);
    }
  };

  return (
    <div className="space-y-6">
      <div className="flex items-start gap-4">
        <div className="rounded-2xl bg-emerald-50 p-3 text-emerald-600 dark:bg-emerald-950/40 dark:text-emerald-300">
          <Settings className="h-6 w-6" />
        </div>
        <div>
          <p className="mb-1 text-[10px] font-black uppercase tracking-widest text-emerald-500 dark:text-emerald-300">Configuracoes</p>
          <h3 className="text-xl font-black leading-tight text-slate-900 dark:text-foreground">Unidade</h3>
          <p className="mt-1 text-sm font-medium leading-relaxed text-slate-500 dark:text-muted-foreground">
            Dados basicos, governanca e espaco para preferencias futuras.
          </p>
        </div>
      </div>

      <div className="rounded-[28px] border border-slate-100 bg-slate-50/70 p-5 dark:border-border dark:bg-muted/40">
        <div className="mb-4 flex items-center gap-3">
          <Building2 className="h-5 w-5 text-slate-400 dark:text-muted-foreground" />
          <p className="text-xs font-black uppercase tracking-widest text-slate-400 dark:text-muted-foreground">Dados basicos</p>
        </div>
        <div className="space-y-2">
          <Label htmlFor="unit-name">Nome da unidade</Label>
          <div className="flex flex-col gap-3 sm:flex-row">
            <Input
              id="unit-name"
              value={name}
              onChange={(event) => setName(event.target.value)}
              disabled={!isAdmin || isSaving}
              maxLength={120}
              className="h-11 rounded-2xl bg-white dark:bg-card"
            />
            <Button
              type="button"
              onClick={saveSettings}
              disabled={!isAdmin || !hasChanges || !normalizedName || isSaving}
              className="h-11 gap-2 rounded-2xl px-5 font-black"
            >
              {isSaving ? <Loader2 className="h-4 w-4 animate-spin" /> : <Save className="h-4 w-4" />}
              Salvar
            </Button>
          </div>
        </div>
      </div>

      <div className="grid gap-3 sm:grid-cols-3">
        <GovernanceTile
          label="Papel atual"
          value={papel === 'admin' ? 'Admin' : papel === 'morador' ? 'Morador' : 'Convidado'}
        />
        <GovernanceTile label="Identificador" value={unidadeId.slice(0, 8)} />
        <GovernanceTile label="Edicao" value={isAdmin ? 'Liberada' : 'Bloqueada'} />
      </div>

      <div className="rounded-[28px] border border-slate-100 bg-slate-50/70 p-5 dark:border-border dark:bg-muted/40">
        <div className="mb-4 flex items-center justify-between gap-3">
          <div className="flex items-center gap-3">
            <Monitor className="h-5 w-5 text-slate-400 dark:text-muted-foreground" />
            <p className="text-xs font-black uppercase tracking-widest text-slate-400 dark:text-muted-foreground">Tema</p>
          </div>
          <span className="rounded-full bg-white px-3 py-1 text-[10px] font-black uppercase tracking-widest text-slate-400 dark:bg-card dark:text-muted-foreground">
            {resolvedTheme === 'dark' ? 'Escuro' : 'Claro'}
          </span>
        </div>
        <div className="grid gap-2 sm:grid-cols-3" role="radiogroup" aria-label="Tema visual">
          <ThemePreferenceButton
            icon={<Monitor className="h-4 w-4" />}
            isActive={themePreference === 'system'}
            label="Automático"
            onClick={() => onThemePreferenceChange('system')}
          />
          <ThemePreferenceButton
            icon={<Sun className="h-4 w-4" />}
            isActive={themePreference === 'light'}
            label="Claro"
            onClick={() => onThemePreferenceChange('light')}
          />
          <ThemePreferenceButton
            icon={<Moon className="h-4 w-4" />}
            isActive={themePreference === 'dark'}
            label="Escuro"
            onClick={() => onThemePreferenceChange('dark')}
          />
        </div>
      </div>

      <div className="rounded-[28px] border border-slate-100 bg-slate-50/70 p-5 dark:border-border dark:bg-muted/40">
        <div className="mb-4 flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-3">
            {pushEndpoint ? (
              <Bell className="h-5 w-5 text-emerald-600 dark:text-emerald-400" />
            ) : (
              <BellOff className="h-5 w-5 text-slate-400 dark:text-muted-foreground" />
            )}
            <div>
              <p className="text-xs font-black uppercase tracking-widest text-slate-400 dark:text-muted-foreground">
                Notificações no Celular (Push)
              </p>
              <p className="text-xs font-medium text-slate-500 dark:text-muted-foreground">
                {pushEndpoint ? 'Ativo neste dispositivo' : 'Desativado neste dispositivo'}
              </p>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            {pushEndpoint && (
              <Button
                type="button"
                variant="outline"
                disabled={isTestingPush}
                onClick={async () => {
                  setIsTestingPush(true);
                  try {
                    const res = await sendTestPushAlert(unidadeId, unidadeNome);
                    toast.success(res.sent > 0 ? 'Notificação de teste enviada!' : 'Nenhuma inscrição ativa encontrada.');
                  } catch {
                    toast.error('Falha ao enviar notificação de teste.');
                  } finally {
                    setIsTestingPush(false);
                  }
                }}
                className="h-10 gap-2 rounded-xl text-xs font-black"
              >
                {isTestingPush ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <Send className="h-3.5 w-3.5" />}
                Testar alerta
              </Button>
            )}
            <Button
              type="button"
              variant={pushEndpoint ? 'outline' : 'default'}
              disabled={!pushSupported || isPushBusy || !userId}
              onClick={async () => {
                if (!userId) return;
                setIsPushBusy(true);
                try {
                  if (pushEndpoint) {
                    const removed = await unsubscribeBrowserFromWebPush();
                    if (removed) await deactivatePushSubscription(userId, removed);
                    setPushEndpoint(null);
                    toast.success('Notificações Push desativadas neste dispositivo.');
                  } else {
                    const vapidKey = import.meta.env.VITE_VAPID_PUBLIC_KEY?.trim();
                    if (!vapidKey) {
                      toast.error('Chave VAPID pública não configurada no ambiente.');
                      return;
                    }
                    const sub = await subscribeBrowserToWebPush(vapidKey);
                    await savePushSubscription(unidadeId, userId, sub);
                    setPushEndpoint(sub.endpoint);
                    toast.success('Notificações Push ativadas!');
                  }
                } catch (err) {
                  toast.error(err instanceof Error ? err.message : 'Não foi possível atualizar o Push.');
                } finally {
                  setIsPushBusy(false);
                }
              }}
              className="h-10 rounded-xl text-xs font-black"
            >
              {isPushBusy ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : pushEndpoint ? 'Desativar' : 'Ativar no dispositivo'}
            </Button>
          </div>
        </div>

        {!pushSupported && (
          <p className="mb-3 text-xs font-medium text-amber-700 dark:text-amber-300">
            Este navegador não suporta Push. No iPhone, adicione o app à Tela de Início primeiro.
          </p>
        )}

        <div className="grid gap-2 sm:grid-cols-3">
          {(
            [
              { key: 'alertar_validade', label: 'Alertas de validade' },
              { key: 'alertar_estoque_baixo', label: 'Estoque baixo / compras' },
              ...(isAdmin ? [{ key: 'alertar_convites', label: 'Novos convites' }] : []),
              { key: 'canal_email', label: 'Receber por E-mail' },
              { key: 'canal_telegram', label: 'Receber no Telegram' },
            ] as Array<{ key: keyof NotificationPreferences; label: string }>
          ).map((item) => (
            <label
              key={item.key}
              className="flex cursor-pointer items-center gap-2.5 rounded-2xl border border-slate-100 bg-white px-3.5 py-3 text-xs font-bold text-slate-700 dark:border-border dark:bg-card dark:text-foreground"
            >
              <input
                type="checkbox"
                checked={prefs[item.key]}
                disabled={!userId}
                onChange={async (e) => {
                  if (!userId) return;
                  const next = { ...prefs, [item.key]: e.target.checked };
                  setPrefs(next);
                  try {
                    await saveNotificationPreferences(unidadeId, userId, next);
                  } catch {
                    setPrefs(prefs);
                    toast.error('Erro ao salvar preferência.');
                  }
                }}
                className="h-4 w-4 rounded border-slate-300 text-primary focus:ring-primary"
              />
              <span>{item.label}</span>
            </label>
          ))}
        </div>
      </div>

      {isAdmin && (
        <div className="rounded-[28px] border border-slate-100 bg-slate-50/70 p-5 dark:border-border dark:bg-muted/40">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div>
              <p className="text-xs font-black uppercase tracking-widest text-slate-400 dark:text-muted-foreground">
                Grupo da Família (Telegram)
              </p>
              <p className="mt-0.5 text-xs font-medium text-slate-500 dark:text-muted-foreground">
                {telegramChannel.chatId
                  ? `Vinculado a: ${telegramChannel.chatTitulo || 'Grupo da Família'}`
                  : 'Nenhum grupo vinculado ainda.'}
              </p>
            </div>

            <div className="flex flex-wrap items-center gap-2">
              {telegramChannel.chatId && (
                <Button
                  type="button"
                  variant="outline"
                  disabled={isTelegramBusy}
                  onClick={async () => {
                    setIsTelegramBusy(true);
                    try {
                      await unlinkTelegramChannel(unidadeId);
                      setTelegramChannel({ chatId: null, chatTitulo: null, codigoVinculo: null, vinculadoEm: null });
                      toast.success('Grupo do Telegram desvinculado.');
                    } catch {
                      toast.error('Erro ao desvincular grupo.');
                    } finally {
                      setIsTelegramBusy(false);
                    }
                  }}
                  className="h-10 gap-2 rounded-xl text-xs font-black"
                >
                  <Unlink className="h-3.5 w-3.5" />
                  Desvincular
                </Button>
              )}
              <Button
                type="button"
                variant={telegramChannel.chatId ? 'outline' : 'default'}
                disabled={isTelegramBusy}
                onClick={async () => {
                  setIsTelegramBusy(true);
                  try {
                    const code = await generateTelegramLinkCode(unidadeId);
                    setTelegramChannel((prev) => ({ ...prev, codigoVinculo: code }));
                    toast.success('Código de vínculo gerado!');
                  } catch {
                    toast.error('Erro ao gerar código de vínculo.');
                  } finally {
                    setIsTelegramBusy(false);
                  }
                }}
                className="h-10 gap-2 rounded-xl text-xs font-black"
              >
                {isTelegramBusy ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <Send className="h-3.5 w-3.5" />}
                {telegramChannel.chatId ? 'Re-vincular grupo' : 'Gerar código de vínculo'}
              </Button>
            </div>
          </div>

          {telegramChannel.codigoVinculo && (
            <div className="mt-4 rounded-2xl border border-slate-200 bg-white p-4 text-xs dark:border-border dark:bg-card">
              <p className="font-bold text-slate-700 dark:text-foreground">
                Código de vínculo: <span className="font-mono text-primary">{telegramChannel.codigoVinculo}</span>
              </p>
              <p className="mt-1 text-slate-500 dark:text-muted-foreground">
                Adicione o bot no grupo da família e envie <code className="rounded bg-slate-100 px-1.5 py-0.5 dark:bg-muted">/start {telegramChannel.codigoVinculo}</code>.
              </p>
              {import.meta.env.VITE_TELEGRAM_BOT_USERNAME?.trim() && (
                <a
                  href={`https://t.me/${import.meta.env.VITE_TELEGRAM_BOT_USERNAME.trim()}?startgroup=${encodeURIComponent(telegramChannel.codigoVinculo)}`}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="mt-2 inline-flex items-center gap-1.5 font-black text-primary hover:underline"
                >
                  <ExternalLink className="h-3.5 w-3.5" />
                  Abrir Telegram e escolher grupo
                </a>
              )}
            </div>
          )}
        </div>
      )}

      <div className="rounded-[28px] border border-slate-100 bg-slate-50/70 p-5 dark:border-border dark:bg-muted/40">
        <div className="mb-4 flex items-center gap-3">
          <Mic className="h-5 w-5 text-primary" />
          <div>
            <p className="text-xs font-black uppercase tracking-widest text-slate-400 dark:text-muted-foreground">
              Assistente de Voz (Wake Word)
            </p>
            <p className="text-xs font-medium text-slate-500 dark:text-muted-foreground">
              Palavra de ativação para o Modo Mãos Livres (ex.: OrdoDomus, Jarvis, Judite)
            </p>
          </div>
        </div>
        <div className="grid gap-3 sm:grid-cols-2 sm:items-center">
          <Input
            value={voiceSettings.assistantName}
            onChange={(e) => {
              const next = { ...voiceSettings, assistantName: e.target.value };
              setVoiceSettings(next);
              saveVoiceSettings(userEmailKey, next);
            }}
            placeholder="Ex: OrdoDomus, Jarvis, Judite"
            className="h-11 rounded-2xl border-slate-200 bg-white font-bold dark:border-border dark:bg-card"
          />
          <select
            aria-label="Voz da resposta"
            value={voiceSettings.voiceGender}
            onChange={(e) => {
              const next = { ...voiceSettings, voiceGender: e.target.value as 'female' | 'male' };
              setVoiceSettings(next);
              saveVoiceSettings(userEmailKey, next);
            }}
            className="h-11 rounded-2xl border border-slate-200 bg-white px-3 text-xs font-bold text-slate-700 outline-none focus:ring-2 focus:ring-primary/20 dark:border-border dark:bg-card dark:text-foreground"
          >
            <option value="female">Voz Feminina</option>
            <option value="male">Voz Masculina</option>
          </select>
          <label className="sm:col-span-2 flex cursor-pointer items-center gap-2.5 rounded-2xl border border-slate-100 bg-white px-4 py-3 text-xs font-bold text-slate-700 dark:border-border dark:bg-card dark:text-foreground">
            <input
              type="checkbox"
              checked={voiceSettings.speakResponses}
              onChange={(e) => {
                const next = { ...voiceSettings, speakResponses: e.target.checked };
                setVoiceSettings(next);
                saveVoiceSettings(userEmailKey, next);
              }}
              className="h-4 w-4 rounded border-slate-300 text-primary focus:ring-primary"
            />
            <span>Responder em voz alta (iniciando pelo seu nome)</span>
          </label>
        </div>
      </div>
    </div>
  );
}

function ThemePreferenceButton({
  icon,
  isActive,
  label,
  onClick,
}: {
  icon: ReactNode;
  isActive: boolean;
  label: string;
  onClick: () => void;
}) {
  return (
    <button
      type="button"
      role="radio"
      aria-checked={isActive}
      onClick={onClick}
      className={`flex h-12 items-center justify-center gap-2 rounded-2xl border px-3 text-sm font-black transition-all ${
        isActive
          ? 'border-primary bg-primary text-primary-foreground shadow-lg shadow-primary/10'
          : 'border-slate-100 bg-white text-slate-500 hover:border-primary/20 hover:bg-primary/5 hover:text-primary dark:border-border dark:bg-card dark:text-muted-foreground dark:hover:bg-accent dark:hover:text-foreground'
      }`}
    >
      {icon}
      {label}
    </button>
  );
}

function GovernanceTile({ label, value }: { label: string; value: string }) {
  return (
    <div className="rounded-2xl border border-slate-100 bg-white p-4 dark:border-border dark:bg-card">
      <p className="text-[10px] font-black uppercase tracking-widest text-slate-400 dark:text-muted-foreground">{label}</p>
      <p className="mt-1 truncate text-sm font-black text-slate-800 dark:text-foreground">{value}</p>
    </div>
  );
}
