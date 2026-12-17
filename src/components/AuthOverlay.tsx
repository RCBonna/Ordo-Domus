import { createPortal } from 'react-dom';
import { m } from 'motion/react';
import { Package } from 'lucide-react';
import { APP_VALIDATION_VERSION } from '../lib/appVersion';
import { captureInviteCodeFromLocation } from '../lib/inviteLink';
import Auth from './Auth';

export function AuthOverlay() {
  const hasInviteCode = Boolean(captureInviteCodeFromLocation());
  const content = (
    <div className="fixed inset-0 z-[200] overflow-y-auto overscroll-contain bg-slate-900/40 backdrop-blur-md dark:bg-black/60">
      <div className="flex min-h-full items-start justify-center px-3 py-5 sm:items-center sm:p-4">
        <m.div
          initial={{ opacity: 0, scale: 0.96, y: 12 }}
          animate={{ opacity: 1, scale: 1, y: 0 }}
          className="relative z-10 w-full max-w-md rounded-3xl sm:rounded-[40px] border border-slate-100 bg-white shadow-2xl dark:border-border dark:bg-card"
        >
          <div className="p-5 sm:p-10">
            <div className="mb-5 sm:mb-8 flex flex-col items-center">
              <div className="mb-3 sm:mb-4 flex h-12 w-12 sm:h-16 sm:w-16 items-center justify-center rounded-2xl sm:rounded-[20px] bg-primary shadow-lg shadow-primary/20">
                <Package className="h-7 w-7 sm:h-10 sm:w-10 text-primary-foreground" />
              </div>
              <h2 className="text-xl sm:text-2xl font-black text-slate-900 dark:text-foreground">Bem-vindo ao Ordo</h2>
              <p className="mt-1 text-xs sm:text-sm font-medium text-slate-400 dark:text-muted-foreground">Sua casa em ordem, sem esforço</p>
              {hasInviteCode && (
                <p className="mt-3 rounded-xl border border-emerald-200 bg-emerald-50 px-3 py-1.5 text-center text-xs font-semibold text-emerald-700 dark:border-emerald-900/60 dark:bg-emerald-950/30 dark:text-emerald-300">
                  Convite detectado: crie sua conta abaixo (ou clique em Entrar se já tiver cadastro) para solicitar acesso.
                </p>
              )}
            </div>
            <Auth />
            <p
              className="mt-4 sm:mt-5 text-center font-mono text-[10px] font-semibold tracking-wide text-slate-400/80 dark:text-muted-foreground/70"
              title="Versão do aplicativo"
            >
              {APP_VALIDATION_VERSION}
            </p>
          </div>
        </m.div>
      </div>
    </div>
  );

  if (typeof document === 'undefined') return content;
  return createPortal(content, document.body);
}
