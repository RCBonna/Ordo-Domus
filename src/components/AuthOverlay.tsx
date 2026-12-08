import { motion } from 'motion/react';
import { Package } from 'lucide-react';
import { APP_VALIDATION_VERSION } from '../lib/appVersion';
import { captureInviteCodeFromLocation } from '../lib/inviteLink';
import Auth from './Auth';

export function AuthOverlay() {
  const hasInviteCode = Boolean(captureInviteCodeFromLocation());
  return (
    <div className="fixed inset-0 z-[200] flex items-center justify-center p-4">
      <div className="absolute inset-0 bg-slate-900/40 backdrop-blur-md dark:bg-black/60" />
      <motion.div
        initial={{ opacity: 0, scale: 0.95, y: 20 }}
        animate={{ opacity: 1, scale: 1, y: 0 }}
        className="relative z-10 w-full max-w-md bg-white rounded-[40px] shadow-2xl overflow-hidden border border-slate-100 dark:border-border dark:bg-card"
      >
        <div className="p-8 sm:p-10">
          <div className="flex flex-col items-center mb-8">
            <div className="w-16 h-16 bg-primary rounded-[20px] flex items-center justify-center shadow-lg shadow-primary/20 mb-4">
              <Package className="w-10 h-10 text-primary-foreground" />
            </div>
            <h2 className="text-2xl font-black text-slate-900 dark:text-foreground">Bem-vindo ao Ordo</h2>
            <p className="text-slate-400 text-sm font-medium mt-1 dark:text-muted-foreground">Sua casa em ordem, sem esforço</p>
            {hasInviteCode && (
              <p className="mt-3 rounded-xl border border-emerald-200 bg-emerald-50 px-3 py-1.5 text-center text-xs font-semibold text-emerald-700 dark:border-emerald-900/60 dark:bg-emerald-950/30 dark:text-emerald-300">
                Convite detectado: crie sua conta abaixo (ou clique em Entrar se já tiver cadastro) para solicitar acesso.
              </p>
            )}
          </div>
          <Auth />
          <p
            className="mt-5 text-center font-mono text-[10px] font-semibold tracking-wide text-slate-400/80 dark:text-muted-foreground/70"
            title="Versão do aplicativo"
          >
            {APP_VALIDATION_VERSION}
          </p>
        </div>
      </motion.div>
    </div>
  );
}
