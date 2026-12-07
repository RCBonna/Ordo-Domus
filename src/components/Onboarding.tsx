import { useState } from 'react';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { Loader2, Plus, LogIn, AlertCircle, CheckCircle2 } from 'lucide-react';
import { getErrorMessage } from '../lib/utils';
import { logger } from '../lib/logger';
import { captureInviteCodeFromLocation, clearPendingInviteCode } from '../lib/inviteLink';
import { createUnitWithAdmin, requestUnitAccessByInvite } from '../repositories/unitGovernanceRepository';
import { notifyNewInviteAccess } from '../repositories/notificationRepository';

interface OnboardingProps {
  onSuccess: () => void;
}

export default function Onboarding({ onSuccess }: OnboardingProps) {
  const [loading, setLoading] = useState(false);
  const [message, setMessage] = useState<{ type: 'error' | 'success', text: string } | null>(null);
  const [nomeExibicao, setNomeExibicao] = useState('');

  // States para Criar
  const [nomeUnidade, setNomeUnidade] = useState('');

  // States para Entrar
  const [inviteFromLink] = useState<string>(() => captureInviteCodeFromLocation() || '');
  const [codigoUnidade, setCodigoUnidade] = useState<string>(() => inviteFromLink);

  const handleCriarUnidade = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!nomeUnidade.trim() || !nomeExibicao.trim()) return;
    setLoading(true);
    setMessage(null);

    try {
      await createUnitWithAdmin({
        nomeUnidade,
        nomeExibicao,
      });

      setMessage({ type: 'success', text: 'Unidade criada com sucesso!' });
      setTimeout(() => onSuccess(), 1200);
    } catch (err: unknown) {
      logger.warn('Falha ao criar unidade.');
      setMessage({ type: 'error', text: getErrorMessage(err, 'Erro inesperado.') });
    } finally {
      setLoading(false);
    }
  };

  const handleEntrarUnidade = async (e: React.FormEvent) => {
    e.preventDefault();
    const codigoLimpo = codigoUnidade.trim();
    if (!codigoLimpo || !nomeExibicao.trim()) return;
    setLoading(true);
    setMessage(null);

    try {
      await requestUnitAccessByInvite({
        codigoConvite: codigoLimpo,
        nomeExibicao,
      });

      void notifyNewInviteAccess(nomeExibicao);

      setMessage({ type: 'success', text: 'Solicitação enviada! O administrador da unidade precisa aprovar seu acesso.' });
      clearPendingInviteCode();
      setCodigoUnidade('');
      setTimeout(() => onSuccess(), 1800);
    } catch (err: unknown) {
      logger.warn('Falha ao solicitar acesso a unidade.');
      setMessage({ type: 'error', text: getErrorMessage(err, 'Erro inesperado.') });
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="max-w-4xl mx-auto my-12">
      <div className="text-center mb-8">
        <h2 className="text-3xl font-bold tracking-tight text-slate-900 mb-2 dark:text-foreground">Bem-vindo(a) ao Ordo Domus!</h2>
        <p className="text-slate-600 text-lg dark:text-muted-foreground">Para começar, você precisa criar uma Unidade nova ou entrar em uma existente.</p>
      </div>

      <div className="mb-8 max-w-2xl mx-auto rounded-2xl border border-slate-200/80 bg-white p-6 dark:border-border dark:bg-card">
        <div className="space-y-2">
          <Label htmlFor="nomeExibicao">Nome de exibição</Label>
          <Input
            id="nomeExibicao"
            placeholder="Como os administradores devem te reconhecer?"
            value={nomeExibicao}
            onChange={(e) => setNomeExibicao(e.target.value)}
            disabled={loading}
            required
          />
        </div>
      </div>

      {message && (
        <div className={`p-4 mb-8 rounded-xl flex items-start gap-3 text-sm font-medium max-w-2xl mx-auto ${message.type === 'error' ? 'bg-red-50 text-red-800 border border-red-200 dark:border-red-900/60 dark:bg-red-950/40 dark:text-red-200' : 'bg-green-50 text-green-800 border border-green-200 dark:border-green-900/60 dark:bg-green-950/40 dark:text-green-200'}`}>
          {message.type === 'error' ? <AlertCircle className="w-5 h-5 shrink-0 mt-0.5" /> : <CheckCircle2 className="w-5 h-5 shrink-0 mt-0.5" />}
          <span>{message.text}</span>
        </div>
      )}

      <div className="grid md:grid-cols-2 gap-8">
        {/* CARD 1: Criar Unidade */}
        <Card className="border border-slate-200/80 rounded-2xl bg-white shadow-none dark:border-border dark:bg-card">
          <CardHeader>
            <CardTitle className="flex items-center gap-2">
              <Plus className="w-5 h-5 text-primary" />
              Criar minha Unidade
            </CardTitle>
            <CardDescription>
              Seja o administrador do seu próprio inventário.
            </CardDescription>
          </CardHeader>
          <CardContent>
            <form onSubmit={handleCriarUnidade} className="space-y-4">
              <div className="space-y-2">
                <Label htmlFor="nomeUnidade">Nome da Unidade</Label>
                <Input
                  id="nomeUnidade"
                  placeholder="Ex: Casa de Praia, Depósito, Meu Apê..."
                  value={nomeUnidade}
                  onChange={(e) => setNomeUnidade(e.target.value)}
                  disabled={loading}
                  required
                />
              </div>
              <Button type="submit" disabled={loading} className="w-full rounded-xl">
                {loading ? <Loader2 className="w-4 h-4 mr-2 animate-spin" /> : null}
                Criar Nova Unidade
              </Button>
            </form>
          </CardContent>
        </Card>

        {/* CARD 2: Entrar via Código */}
        <Card className="border border-slate-200/80 rounded-2xl bg-white shadow-none dark:border-border dark:bg-card">
          <CardHeader>
            <CardTitle className="flex items-center gap-2">
              <LogIn className="w-5 h-5 text-primary" />
              Entrar via Código
            </CardTitle>
            <CardDescription>
              Se alguém te convidou, cole o código de convite abaixo.
            </CardDescription>
          </CardHeader>
          <CardContent>
            <form onSubmit={handleEntrarUnidade} className="space-y-4">
              <div className="space-y-2">
                <Label htmlFor="codigoUnidade">Código de Convite</Label>
                <Input
                  id="codigoUnidade"
                  placeholder="Cole o código aqui..."
                  value={codigoUnidade}
                  onChange={(e) => setCodigoUnidade(e.target.value)}
                  disabled={loading}
                  required
                />
                {inviteFromLink && codigoUnidade === inviteFromLink && (
                  <p className="text-xs font-medium text-emerald-600 dark:text-emerald-400">
                    Código preenchido automaticamente pelo link de convite. Informe seu nome acima e clique em Solicitar Acesso.
                  </p>
                )}
              </div>
              <Button type="submit" variant="secondary" disabled={loading} className="w-full rounded-xl">
                {loading ? <Loader2 className="w-4 h-4 mr-2 animate-spin" /> : null}
                Solicitar Acesso
              </Button>
            </form>
          </CardContent>
        </Card>
      </div>
    </div>
  );
}
