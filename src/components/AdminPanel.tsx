import { useState, useEffect } from 'react';
import { supabase } from '../lib/supabaseClient';
import { Button } from '@/components/ui/button';
import { Badge } from '@/components/ui/badge';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { AlertCircle, Users, Loader2, Share2, Check, Copy, ShieldCheck, UserMinus, UserCheck, RefreshCw, Mail, Send, Link2 } from 'lucide-react';
import { toast } from 'sonner';
import { logger } from '../lib/logger';
import { getErrorMessage } from '../lib/utils';
import { buildUnitInviteUrl, readStoredInviteAppUrl, saveInviteAppUrl } from '../lib/inviteLink';
import { getOrRegenerateInviteCode, sendUnitInviteEmail } from '../repositories/unitGovernanceRepository';

interface Props {
  unidadeId: string;
  papel: string;
  unidadeNome?: string;
}

interface UnitMember {
  unidade_id: string;
  user_id: string;
  papel: string;
  status: string;
  adicionado_em: string;
  nome?: string | null;
  email?: string | null;
}

const MEMBERS_LOAD_TIMEOUT_MS = 6_000;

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

export default function AdminPanel({ unidadeId, papel, unidadeNome }: Props) {
  const [membros, setMembros] = useState<UnitMember[]>([]);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [copiado, setCopiado] = useState(false);
  const [codigoConvite, setCodigoConvite] = useState<string>(unidadeId);
  const [isDedicatedInviteCode, setIsDedicatedInviteCode] = useState(false);
  const [isRegeneratingCode, setIsRegeneratingCode] = useState(false);
  const [appUrl, setAppUrl] = useState<string>(() => readStoredInviteAppUrl());
  const [inviteName, setInviteName] = useState('');
  const [inviteEmail, setInviteEmail] = useState('');
  const [sendingInvite, setSendingInvite] = useState(false);
  const [copiedLink, setCopiedLink] = useState(false);
  const [inviteFallbackMailto, setInviteFallbackMailto] = useState<string | null>(null);

  const carregarCodigoConvite = async () => {
    try {
      const result = await getOrRegenerateInviteCode(unidadeId, false);
      setCodigoConvite(result.code);
      setIsDedicatedInviteCode(result.isDedicatedCode);
    } catch {
      setCodigoConvite(unidadeId);
      setIsDedicatedInviteCode(false);
    }
  };

  const carregarMembros = async () => {
    if (papel !== 'admin') {
      setLoading(false);
      setLoadError(null);
      return;
    }
    
    setLoading(true);
    setLoadError(null);

    const abortController = new AbortController();

    try {
      // Tenta usar a nova função listar_membros, faz fallback se não existir
      const { data, error } = await withTimeout(
        supabase
          .rpc('listar_membros', { p_unidade_id: unidadeId })
          .abortSignal(abortController.signal),
        MEMBERS_LOAD_TIMEOUT_MS,
        () => abortController.abort()
      );
        
      if (!error && data) {
        setMembros(data);
        return;
      }

      if (error) logger.warn('RPC listar_membros indisponivel para o painel administrativo.');

      const fallbackController = new AbortController();
      const { data: dataOld, error: fallbackError } = await withTimeout(
        supabase
          .rpc('listar_pendentes', { p_unidade_id: unidadeId })
          .abortSignal(fallbackController.signal),
        MEMBERS_LOAD_TIMEOUT_MS,
        () => fallbackController.abort()
      );

      if (fallbackError) throw fallbackError;
      setMembros(dataOld || []);
    } catch {
      logger.warn('Falha ao carregar membros da unidade.');
      setMembros([]);
      setLoadError('Não foi possível carregar os acessos agora. Tente novamente em instantes.');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    if (unidadeId) {
      setCodigoConvite(unidadeId);
      void carregarCodigoConvite();
      void carregarMembros();
    }
  }, [unidadeId, papel]);

  const aprovarConvidado = async (userId: string) => {
    const { error } = await supabase
      .rpc('aprovar_membro', { p_unidade_id: unidadeId, p_user_id: userId });

    if (!error) {
      setMembros(prev => prev.map(m => m.user_id === userId ? { ...m, status: 'aprovado' } : m));
      toast.success("Membro aprovado com sucesso!");
    } else {
      toast.error("Erro ao aprovar membro.");
    }
  };

  const rejeitarOuRemover = async (userId: string, isRejeicao: boolean) => {
    const { error } = await supabase
      .rpc('rejeitar_membro', { p_unidade_id: unidadeId, p_user_id: userId });

    if (!error) {
      setMembros(prev => prev.filter(m => m.user_id !== userId));
      toast.success(isRejeicao ? "Solicitação rejeitada." : "Acesso revogado.");
    } else {
      toast.error("Erro ao processar ação.");
    }
  };

  const alterarPapelMembro = async (userId: string, novoPapel: 'morador' | 'convidado') => {
    const { error } = await supabase.rpc('alterar_papel_membro', {
      p_unidade_id: unidadeId,
      p_user_id: userId,
      p_papel: novoPapel,
    });

    if (!error) {
      setMembros(prev => prev.map(m => m.user_id === userId ? { ...m, papel: novoPapel } : m));
      toast.success(`Papel atualizado para ${novoPapel === 'morador' ? 'Morador' : 'Convidado'}.`);
    } else {
      toast.error("Erro ao alterar papel do membro.");
    }
  };

  const copiarCodigo = () => {
    navigator.clipboard.writeText(codigoConvite);
    setCopiado(true);
    toast.success("Código de convite copiado!");
    setTimeout(() => setCopiado(false), 2000);
  };

  const regenerarCodigo = async () => {
    if (!confirm('Gerar um novo código de convite? O código anterior deixará de funcionar imediatamente para novos convites.')) {
      return;
    }

    setIsRegeneratingCode(true);
    try {
      const result = await getOrRegenerateInviteCode(unidadeId, true);
      setCodigoConvite(result.code);
      setIsDedicatedInviteCode(result.isDedicatedCode);
      toast.success('Novo código de convite gerado!');
    } catch (error) {
      toast.error(getErrorMessage(error, 'Não foi possível gerar novo código.'));
    } finally {
      setIsRegeneratingCode(false);
    }
  };

  let generatedInviteLink = '';
  try {
    generatedInviteLink = buildUnitInviteUrl(appUrl, codigoConvite);
  } catch {
    generatedInviteLink = '';
  }

  const handleAppUrlChange = (value: string) => {
    setAppUrl(value);
    saveInviteAppUrl(value);
  };

  const copiarLinkConvite = () => {
    if (!generatedInviteLink) {
      toast.error('Informe um link válido do sistema (ex.: https://www.scientiam.app.br/).');
      return;
    }
    navigator.clipboard.writeText(generatedInviteLink);
    setCopiedLink(true);
    toast.success('Link de convite copiado!');
    setTimeout(() => setCopiedLink(false), 2000);
  };

  const buildMailtoHref = (nome: string, email: string, inviteUrl: string) => {
    const unitLabel = unidadeNome?.trim() || 'unidade';
    const subject = `Convite para acessar ${unitLabel} no Ordo Domus`;
    const body = [
      `Olá, ${nome}!`,
      '',
      `Você foi convidado(a) para acessar a unidade "${unitLabel}" no Ordo Domus.`,
      '',
      '1. Acesse o link abaixo e selecione a opção "Criar Conta" para cadastrar seu e-mail e criar uma senha (ou use "Entrar" se já tiver conta):',
      inviteUrl,
      '',
      `2. Na tela seguinte, informe seu nome e clique em "Solicitar Acesso" (o código já virá preenchido: ${codigoConvite}).`,
      '',
      '3. Aguarde a autorização do Administrador da unidade.',
    ].join('\n');
    return `mailto:${encodeURIComponent(email)}?subject=${encodeURIComponent(subject)}&body=${encodeURIComponent(body)}`;
  };

  const handleEnviarConviteEmail = async (e: React.FormEvent) => {
    e.preventDefault();
    const nomeLimpo = inviteName.trim();
    const emailLimpo = inviteEmail.trim().toLowerCase();
    if (!nomeLimpo || !emailLimpo) {
      toast.error('Informe o nome e o e-mail da pessoa convidada.');
      return;
    }
    if (!generatedInviteLink) {
      toast.error('Informe um link válido do sistema (ex.: https://www.scientiam.app.br/).');
      return;
    }

    setSendingInvite(true);
    setInviteFallbackMailto(null);
    try {
      const result = await sendUnitInviteEmail({
        unidadeId,
        nomeConvidado: nomeLimpo,
        emailConvidado: emailLimpo,
        appUrl,
      });

      if (!result.ok && result.resendNotConfigured) {
        const fallbackUrl = result.inviteUrl || generatedInviteLink;
        setInviteFallbackMailto(buildMailtoHref(nomeLimpo, emailLimpo, fallbackUrl));
        toast.error('Envio automático requer RESEND_API_KEY no Supabase. Use "Abrir no meu e-mail" abaixo ou configure a chave.');
        return;
      }

      toast.success(`Convite enviado automaticamente para ${emailLimpo}!`);
      setInviteName('');
      setInviteEmail('');
    } catch (error) {
      toast.error(getErrorMessage(error, 'Erro ao enviar convite por e-mail.'));
    } finally {
      setSendingInvite(false);
    }
  };

  if (loading) return (
    <div className="flex items-center justify-center p-12" data-testid="admin-panel-loading">
      <Loader2 className="h-8 w-8 animate-spin text-slate-200 dark:text-muted-foreground" />
    </div>
  );

  const pendentes = membros.filter(m => m.status === 'pendente');
  const aprovados = membros.filter(m => m.status === 'aprovado');

  return (
    <div className="space-y-10">
      {loadError && (
        <div className="flex items-start gap-3 rounded-2xl border border-amber-100 bg-amber-50 p-4 text-amber-800 dark:border-amber-900/70 dark:bg-amber-950/30 dark:text-amber-200">
          <AlertCircle className="mt-0.5 h-5 w-5 shrink-0" />
          <div className="space-y-3">
            <p className="text-sm font-bold leading-relaxed">{loadError}</p>
            <Button
              type="button"
              variant="secondary"
              onClick={carregarMembros}
              className="h-9 rounded-xl bg-white px-4 text-xs font-black text-amber-700 hover:bg-amber-100 dark:bg-card dark:text-amber-300 dark:hover:bg-amber-950/50"
            >
              Tentar novamente
            </Button>
          </div>
        </div>
      )}

      {/* SEÇÃO: CONVITE */}
      <div className="space-y-6">
        <div className="flex items-center justify-between">
          <div className="flex items-center gap-4">
            <div className="rounded-2xl bg-blue-50 p-3 dark:bg-blue-950/40">
              <Share2 className="h-6 w-6 text-blue-500 dark:text-blue-300" />
            </div>
            <div>
              <h3 className="mb-1 text-xl font-black leading-none text-slate-900 dark:text-foreground">Acesso à Unidade</h3>
              <p className="text-xs font-bold uppercase tracking-widest text-slate-400 dark:text-muted-foreground">{unidadeNome || 'Equipe'}</p>
            </div>
          </div>
          <Badge variant="secondary" className="rounded-full border-none bg-slate-100 px-4 py-1.5 text-[10px] font-black text-slate-500 dark:bg-muted dark:text-muted-foreground">
            ATIVA
          </Badge>
        </div>

        <div className="rounded-2xl border border-slate-200/80 bg-slate-50/60 p-6 dark:border-border dark:bg-muted/30">
          <div className="mb-3 flex items-center justify-between gap-2">
            <p className="ml-1 text-[10px] font-black uppercase tracking-widest text-slate-500 dark:text-muted-foreground">
              Código de Convite da Unidade
            </p>
            {isDedicatedInviteCode && (
              <Button
                type="button"
                variant="ghost"
                size="sm"
                onClick={regenerarCodigo}
                disabled={isRegeneratingCode}
                className="h-8 rounded-xl px-3 text-xs font-bold text-slate-600 hover:text-primary dark:text-muted-foreground dark:hover:text-foreground"
              >
                <RefreshCw className={`mr-1.5 h-3.5 w-3.5 ${isRegeneratingCode ? 'animate-spin' : ''}`} />
                Gerar novo código
              </Button>
            )}
          </div>
          <div className="flex items-center gap-3">
            <div className="flex-1 overflow-hidden truncate rounded-xl border border-slate-200 bg-white px-5 py-4 font-mono text-sm font-bold tracking-tight text-slate-700 dark:border-border dark:bg-card dark:text-foreground">
              {codigoConvite}
            </div>
            <Button 
              onClick={copiarCodigo}
              size="icon"
              title="Copiar código de convite"
              className={`h-14 w-14 rounded-xl transition-colors ${
                copiado ? 'bg-emerald-500 hover:bg-emerald-600 text-white' : 'bg-slate-900 hover:bg-slate-800 text-white dark:bg-primary dark:text-primary-foreground dark:hover:bg-primary/90'
              }`}
            >
              {copiado ? <Check className="w-6 h-6" /> : <Copy className="w-5 h-5" />}
            </Button>
          </div>

          <div className="mt-5 flex items-center gap-3 rounded-xl border border-emerald-200/60 bg-emerald-50/60 p-4 dark:border-emerald-900/60 dark:bg-emerald-950/25">
            <div className="rounded-lg bg-white p-2 dark:bg-emerald-950/50">
              <ShieldCheck className="h-4 w-4 text-emerald-600 dark:text-emerald-300" />
            </div>
            <p className="text-xs font-semibold leading-relaxed text-emerald-800 dark:text-emerald-200">
              Compartilhe este código apenas com quem deseja convidar. Novos acessos entram sempre como convidados pendentes de aprovação manual e o código pode ser renovado a qualquer momento.
            </p>
          </div>

          <form onSubmit={handleEnviarConviteEmail} className="mt-6 space-y-4 border-t border-slate-200/80 pt-6 dark:border-border">
            <div className="flex items-center gap-2">
              <Mail className="h-4 w-4 text-primary" />
              <span className="text-xs font-black uppercase tracking-widest text-slate-700 dark:text-foreground">
                Enviar convite automático por e-mail
              </span>
            </div>

            <div className="space-y-1.5">
              <Label htmlFor="invite-app-url" className="text-xs font-semibold text-slate-600 dark:text-muted-foreground">
                Link do sistema (Web)
              </Label>
              <div className="flex items-center gap-2">
                <Input
                  id="invite-app-url"
                  type="url"
                  value={appUrl}
                  onChange={(e) => handleAppUrlChange(e.target.value)}
                  placeholder="https://www.scientiam.app.br/"
                  className="bg-white dark:bg-card"
                  required
                />
                <Button
                  type="button"
                  variant="outline"
                  onClick={copiarLinkConvite}
                  title="Copiar link completo com código"
                  className="shrink-0 rounded-xl"
                >
                  {copiedLink ? <Check className="mr-1.5 h-4 w-4 text-emerald-500" /> : <Link2 className="mr-1.5 h-4 w-4" />}
                  {copiedLink ? 'Copiado' : 'Copiar link'}
                </Button>
              </div>
              {generatedInviteLink && (
                <p className="truncate font-mono text-[11px] text-slate-400 dark:text-muted-foreground" title={generatedInviteLink}>
                  Link gerado: {generatedInviteLink}
                </p>
              )}
            </div>

            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
              <div className="space-y-1.5">
                <Label htmlFor="invite-person-name" className="text-xs font-semibold text-slate-600 dark:text-muted-foreground">
                  Nome da pessoa
                </Label>
                <Input
                  id="invite-person-name"
                  value={inviteName}
                  onChange={(e) => setInviteName(e.target.value)}
                  placeholder="Ex.: Maria Silva"
                  className="bg-white dark:bg-card"
                  disabled={sendingInvite}
                  required
                />
              </div>
              <div className="space-y-1.5">
                <Label htmlFor="invite-person-email" className="text-xs font-semibold text-slate-600 dark:text-muted-foreground">
                  E-mail da pessoa
                </Label>
                <Input
                  id="invite-person-email"
                  type="email"
                  value={inviteEmail}
                  onChange={(e) => setInviteEmail(e.target.value)}
                  placeholder="maria@exemplo.com"
                  className="bg-white dark:bg-card"
                  disabled={sendingInvite}
                  required
                />
              </div>
            </div>

            <div className="flex flex-wrap items-center gap-3">
              <Button
                type="submit"
                disabled={sendingInvite}
                className="rounded-xl font-bold"
              >
                {sendingInvite ? <Loader2 className="mr-2 h-4 w-4 animate-spin" /> : <Send className="mr-2 h-4 w-4" />}
                Enviar convite por e-mail
              </Button>

              {inviteFallbackMailto && (
                <a
                  href={inviteFallbackMailto}
                  className="inline-flex h-10 items-center rounded-xl border border-slate-200 bg-white px-4 text-xs font-bold text-slate-700 hover:bg-slate-100 dark:border-border dark:bg-card dark:text-foreground dark:hover:bg-muted"
                >
                  <Mail className="mr-2 h-4 w-4" />
                  Abrir no meu e-mail
                </a>
              )}
            </div>
          </form>
        </div>
      </div>

      {/* SEÇÃO: PENDENTES */}
      {pendentes.length > 0 && (
        <div className="space-y-6">
          <div className="flex items-center gap-4">
            <div className="rounded-2xl bg-amber-50 p-3 dark:bg-amber-950/40">
              <Users className="h-6 w-6 text-amber-500 dark:text-amber-300" />
            </div>
            <div>
              <h3 className="mb-1 text-xl font-black leading-none text-slate-900 dark:text-foreground">Solicitações</h3>
              <p className="text-xs font-bold uppercase tracking-widest text-amber-500 dark:text-amber-300">Aprovações Pendentes</p>
            </div>
            <Badge className="bg-amber-500 text-white border-none font-black text-[10px] ml-auto">
              {pendentes.length}
            </Badge>
          </div>

          <div className="space-y-3">
            {pendentes.map(convite => {
              const identity = getMemberIdentity(convite);
              return (
              <div 
                key={convite.user_id} 
                className="group flex items-center justify-between rounded-[28px] border border-slate-100 bg-white p-6 transition-all hover:border-amber-200 hover:shadow-lg hover:shadow-amber-500/5 dark:border-border dark:bg-card dark:hover:border-amber-900/70 dark:hover:shadow-none"
              >
                <div className="flex items-center gap-4">
                  <div className="flex h-14 w-14 items-center justify-center rounded-2xl border border-slate-100 bg-slate-50 text-slate-300 dark:border-border dark:bg-muted dark:text-muted-foreground">
                    <Users className="h-7 w-7" />
                  </div>
                  <div className="flex flex-col">
                    <span className="text-[10px] font-black uppercase tracking-widest text-slate-300 dark:text-muted-foreground">Solicitante</span>
                    <span className={`text-sm font-black text-slate-700 dark:text-foreground ${identity.isFallback ? 'font-mono text-xs' : ''}`}>
                      {identity.primary}
                    </span>
                    {identity.secondary && (
                      <span className="mt-0.5 text-xs font-bold text-slate-500 dark:text-muted-foreground">{identity.secondary}</span>
                    )}
                    <span className="mt-1 text-[10px] font-bold text-slate-400 dark:text-muted-foreground">
                      Enviado em {new Date(convite.adicionado_em).toLocaleDateString()}
                    </span>
                  </div>
                </div>
                
                <div className="flex items-center gap-2">
                  <Button 
                    variant="ghost" 
                    onClick={() => rejeitarOuRemover(convite.user_id, true)} 
                    className="h-12 w-12 rounded-2xl p-0 text-slate-300 transition-all hover:bg-rose-50 hover:text-rose-500 dark:text-muted-foreground dark:hover:bg-rose-950/40 dark:hover:text-rose-300"
                    title="Rejeitar"
                  >
                    <UserMinus className="w-5 h-5" />
                  </Button>
                  <Button 
                    onClick={() => aprovarConvidado(convite.user_id)} 
                    className="h-12 rounded-2xl bg-amber-500 px-6 text-xs font-black text-white shadow-lg shadow-amber-200 transition-all hover:bg-amber-600 active:scale-95 dark:shadow-none"
                  >
                    <span className="flex items-center gap-2">
                      <UserCheck className="w-4 h-4" />
                      APROVAR
                    </span>
                  </Button>
                </div>
              </div>
              );
            })}
          </div>
        </div>
      )}

      {/* SEÇÃO: MEMBROS APROVADOS */}
      {aprovados.length > 0 && (
        <div className="space-y-6">
          <div className="flex items-center gap-4">
            <div className="rounded-2xl bg-slate-50 p-3 dark:bg-muted">
              <ShieldCheck className="h-6 w-6 text-slate-500 dark:text-muted-foreground" />
            </div>
            <div>
              <h3 className="mb-1 text-xl font-black leading-none text-slate-900 dark:text-foreground">Membros</h3>
              <p className="text-xs font-bold uppercase tracking-widest text-slate-500 dark:text-muted-foreground">Equipe Ativa</p>
            </div>
            <Badge className="ml-auto border-none bg-slate-200 text-[10px] font-black text-slate-600 dark:bg-muted dark:text-muted-foreground">
              {aprovados.length}
            </Badge>
          </div>

          <div className="space-y-3">
            {aprovados.map(membro => {
              const identity = getMemberIdentity(membro);
              return (
              <div 
                key={membro.user_id} 
                className="group flex items-center justify-between rounded-[28px] border border-slate-100 bg-white p-6 transition-all hover:border-slate-200 dark:border-border dark:bg-card dark:hover:border-muted-foreground/30"
              >
                <div className="flex items-center gap-4">
                  <div className="flex h-14 w-14 items-center justify-center rounded-2xl border border-slate-100 bg-slate-50 text-slate-400 dark:border-border dark:bg-muted dark:text-muted-foreground">
                    <UserCheck className="h-6 w-6" />
                  </div>
                  <div className="flex flex-col">
                    <div className="flex items-center gap-2">
                      <span className={`text-sm font-black text-slate-700 dark:text-foreground ${identity.isFallback ? 'font-mono text-xs' : ''}`}>
                        {identity.primary}
                      </span>
                      {membro.papel === 'admin' ? (
                        <Badge variant="secondary" className="border-none bg-blue-50 px-2 py-0.5 text-[9px] font-black tracking-widest text-blue-600 dark:bg-blue-950/40 dark:text-blue-300">
                          ADMIN
                        </Badge>
                      ) : membro.papel === 'morador' ? (
                        <Badge variant="secondary" className="border-none bg-emerald-50 px-2 py-0.5 text-[9px] font-black tracking-widest text-emerald-700 dark:bg-emerald-950/40 dark:text-emerald-300">
                          MORADOR
                        </Badge>
                      ) : (
                        <Badge variant="secondary" className="border-none bg-slate-100 px-2 py-0.5 text-[9px] font-black tracking-widest text-slate-600 dark:bg-muted dark:text-muted-foreground">
                          CONVIDADO
                        </Badge>
                      )}
                    </div>
                    {identity.secondary && (
                      <span className="mt-0.5 text-xs font-bold text-slate-500 dark:text-muted-foreground">{identity.secondary}</span>
                    )}
                    <span className="mt-1 text-[10px] font-bold text-slate-400 dark:text-muted-foreground">
                      Membro desde {new Date(membro.adicionado_em).toLocaleDateString()}
                    </span>
                  </div>
                </div>
                
                {membro.papel !== 'admin' && (
                  <div className="flex items-center gap-2">
                    <select
                      aria-label={`Papel de ${identity.primary}`}
                      value={membro.papel === 'morador' ? 'morador' : 'convidado'}
                      onChange={(e) => alterarPapelMembro(membro.user_id, e.target.value as 'morador' | 'convidado')}
                      className="h-10 rounded-xl border border-slate-200 bg-slate-50 px-3 text-xs font-bold text-slate-700 outline-none focus:ring-2 focus:ring-primary/20 dark:border-border dark:bg-muted dark:text-foreground"
                    >
                      <option value="convidado">Convidado (Leitura)</option>
                      <option value="morador">Morador (Adicionar)</option>
                    </select>
                    <Button 
                      variant="ghost" 
                      onClick={() => {
                        if (confirm('Tem certeza que deseja remover este membro da unidade?')) {
                          rejeitarOuRemover(membro.user_id, false);
                        }
                      }} 
                      className="h-10 rounded-xl px-4 text-xs font-bold text-slate-400 transition-all hover:bg-rose-50 hover:text-rose-600 dark:text-muted-foreground dark:hover:bg-rose-950/40 dark:hover:text-rose-300"
                    >
                      Remover
                    </Button>
                  </div>
                )}
              </div>
              );
            })}
          </div>
        </div>
      )}
    </div>
  );
}

function getMemberIdentity(member: UnitMember) {
  const name = member.nome?.trim();
  const email = member.email?.trim();
  const fallback = `${member.user_id.slice(0, 18)}...`;

  if (name) {
    return {
      primary: name,
      secondary: email || fallback,
      isFallback: false,
    };
  }

  if (email) {
    return {
      primary: email,
      secondary: fallback,
      isFallback: false,
    };
  }

  return {
    primary: fallback,
    secondary: null,
    isFallback: true,
  };
}
