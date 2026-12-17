import { useEffect, useState } from 'react';
import { createPortal } from 'react-dom';
import { Loader2, Mail, Phone, Save, Shield, User, X } from 'lucide-react';
import { toast } from 'sonner';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { updateMyProfile } from '../repositories/profileRepository';
import { getErrorMessage } from '../lib/utils';

function formatBrazilianPhone(raw: string): string {
  const digits = raw.replace(/\D/g, '').slice(0, 11);
  if (digits.length === 0) return '';
  if (digits.length <= 2) return `(${digits}`;
  if (digits.length <= 6) return `(${digits.slice(0, 2)}) ${digits.slice(2)}`;
  if (digits.length <= 10) {
    return `(${digits.slice(0, 2)}) ${digits.slice(2, 6)}-${digits.slice(6)}`;
  }
  return `(${digits.slice(0, 2)}) ${digits.slice(2, 7)}-${digits.slice(7)}`;
}

interface UserProfileModalProps {
  isOpen: boolean;
  onClose: () => void;
  email: string | null;
  initialName: string | null;
  initialPhone: string | null;
  roleLabel: string;
  onSaved: (updated: { nome: string; telefone: string }) => void;
}

export function UserProfileModal({
  isOpen,
  onClose,
  email,
  initialName,
  initialPhone,
  roleLabel,
  onSaved,
}: UserProfileModalProps) {
  const [nome, setNome] = useState(initialName || '');
  const [telefone, setTelefone] = useState(initialPhone || '');
  const [isSaving, setIsSaving] = useState(false);

  useEffect(() => {
    if (isOpen) {
      setNome(initialName || '');
      setTelefone(formatBrazilianPhone(initialPhone || ''));
    }
  }, [isOpen, initialName, initialPhone]);

  if (!isOpen) return null;

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!nome.trim()) {
      toast.error('Informe seu nome.');
      return;
    }
    setIsSaving(true);
    try {
      const formattedPhone = formatBrazilianPhone(telefone);
      const updated = await updateMyProfile({ nome, telefone: formattedPhone });
      onSaved(updated);
      toast.success('Cadastro atualizado!');
      onClose();
    } catch (err) {
      toast.error(getErrorMessage(err, 'Não foi possível salvar seu cadastro.'));
    } finally {
      setIsSaving(false);
    }
  };

  const modal = (
    <div className="fixed inset-0 z-[110] overflow-y-auto overscroll-contain bg-slate-950/60 backdrop-blur-sm">
      <div className="flex min-h-full items-start sm:items-center justify-center p-3 py-5 sm:p-4">
        <div className="w-full max-w-md rounded-3xl border border-slate-200 bg-white p-5 sm:p-6 shadow-2xl dark:border-border dark:bg-card">
        <div className="mb-5 flex items-center justify-between gap-3">
          <div className="flex items-center gap-3">
            <div className="flex h-11 w-11 items-center justify-center rounded-2xl bg-primary/10 text-primary">
              <User className="h-5 w-5" />
            </div>
            <div>
              <h2 className="text-lg font-black text-slate-900 dark:text-foreground">Meu Cadastro</h2>
              <p className="text-xs font-medium text-slate-500 dark:text-muted-foreground">
                Ajuste seu nome de exibição e telefone
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Fechar"
            className="rounded-xl p-2 text-slate-400 hover:bg-slate-100 hover:text-slate-700 dark:text-muted-foreground dark:hover:bg-muted dark:hover:text-foreground"
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        <form onSubmit={handleSubmit} className="space-y-4">
          <div className="space-y-1.5">
            <Label htmlFor="profile-name">Nome</Label>
            <Input
              id="profile-name"
              value={nome}
              onChange={(e) => setNome(e.target.value)}
              placeholder="Seu nome completo"
              required
              className="h-11 rounded-2xl font-bold"
            />
          </div>

          <div className="space-y-1.5">
            <Label htmlFor="profile-phone" className="flex items-center gap-1.5">
              <Phone className="h-3.5 w-3.5 text-slate-400" />
              Telefone / WhatsApp
            </Label>
            <Input
              id="profile-phone"
              type="tel"
              value={telefone}
              onChange={(e) => setTelefone(formatBrazilianPhone(e.target.value))}
              placeholder="(47) 99999-9999"
              maxLength={15}
              className="h-11 rounded-2xl font-bold"
            />
          </div>

          <div className="grid gap-3 rounded-2xl border border-slate-100 bg-slate-50/80 p-3.5 text-xs dark:border-border dark:bg-muted/40">
            <div className="flex items-center justify-between gap-2">
              <span className="flex items-center gap-1.5 font-bold text-slate-500 dark:text-muted-foreground">
                <Mail className="h-3.5 w-3.5" /> E-mail (bloqueado)
              </span>
              <span className="truncate font-bold text-slate-700 dark:text-foreground">{email || '-'}</span>
            </div>
            <div className="flex items-center justify-between gap-2">
              <span className="flex items-center gap-1.5 font-bold text-slate-500 dark:text-muted-foreground">
                <Shield className="h-3.5 w-3.5" /> Perfil na unidade
              </span>
              <span className="rounded-full bg-white px-2.5 py-0.5 text-[11px] font-black text-primary shadow-sm dark:bg-card">
                {roleLabel}
              </span>
            </div>
          </div>

          <div className="flex justify-end gap-2 pt-2">
            <Button type="button" variant="outline" onClick={onClose} className="h-11 rounded-2xl font-black">
              Cancelar
            </Button>
            <Button type="submit" disabled={isSaving} className="h-11 gap-2 rounded-2xl px-5 font-black">
              {isSaving ? <Loader2 className="h-4 w-4 animate-spin" /> : <Save className="h-4 w-4" />}
              Salvar
            </Button>
          </div>
        </form>
        </div>
      </div>
    </div>
  );

  if (typeof document === 'undefined') return modal;
  return createPortal(modal, document.body);
}
