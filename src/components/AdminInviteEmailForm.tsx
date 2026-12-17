import { useState } from 'react';
import { Check, Link2, Loader2, Mail, Send } from 'lucide-react';
import { toast } from 'sonner';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { buildUnitInviteUrl, readStoredInviteAppUrl, saveInviteAppUrl } from '../lib/inviteLink';
import { getErrorMessage } from '../lib/utils';
import { sendUnitInviteEmail } from '../repositories/unitGovernanceRepository';

interface AdminInviteEmailFormProps {
  unidadeId: string;
  unidadeNome?: string;
  codigoConvite: string;
}

export function AdminInviteEmailForm({
  unidadeId,
  unidadeNome,
  codigoConvite,
}: AdminInviteEmailFormProps) {
  const [appUrl, setAppUrl] = useState<string>(() => readStoredInviteAppUrl());
  const [inviteName, setInviteName] = useState('');
  const [inviteEmail, setInviteEmail] = useState('');
  const [sendingInvite, setSendingInvite] = useState(false);
  const [copiedLink, setCopiedLink] = useState(false);
  const [inviteFallbackMailto, setInviteFallbackMailto] = useState<string | null>(null);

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

  return (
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
        <Button type="submit" disabled={sendingInvite} className="rounded-xl font-bold">
          {sendingInvite ? <Loader2 className="mr-2 h-4 w-4 animate-spin" /> : <Send className="mr-2 h-4 w-4" />}
          Enviar convite por e-mail
        </Button>

        {inviteFallbackMailto && (
          <a
            href={inviteFallbackMailto}
            className="inline-flex min-h-11 sm:min-h-0 sm:h-10 items-center rounded-xl border border-slate-200 bg-white px-4 text-xs font-bold text-slate-700 hover:bg-slate-100 dark:border-border dark:bg-card dark:text-foreground dark:hover:bg-muted"
          >
            <Mail className="mr-2 h-4 w-4" />
            Abrir no meu e-mail
          </a>
        )}
      </div>
    </form>
  );
}
