import { useMemo, useState } from 'react';
import { Activity, AlertTriangle, ChevronDown, ChevronUp, Inbox, ShoppingCart, Sparkles } from 'lucide-react';
import type { HistoryItem, InventoryItem } from '../types/domain';
import { getValidityStatus } from '../lib/utils';

interface UnitCommunicationBarProps {
  unitName: string;
  inventory: InventoryItem[];
  history: HistoryItem[];
  shoppingCount: number;
  pendingTriageCount: number;
  onGoToShopping: () => void;
  onGoToExpiring: (filter: 'vencidos' | 'vence_30') => void;
  onOpenTriage: () => void;
}

function formatRelativeTime(isoDate: string): string {
  const timestamp = Date.parse(isoDate);
  if (Number.isNaN(timestamp)) return '';

  const diffMinutes = Math.max(0, Math.floor((Date.now() - timestamp) / 60000));
  if (diffMinutes < 1) return 'agora';
  if (diffMinutes < 60) return `há ${diffMinutes} min`;

  const diffHours = Math.floor(diffMinutes / 60);
  if (diffHours < 24) return `há ${diffHours}h`;

  const diffDays = Math.floor(diffHours / 24);
  if (diffDays === 1) return 'ontem';
  if (diffDays < 7) return `há ${diffDays} dias`;

  return new Date(timestamp).toLocaleDateString('pt-BR', { day: '2-digit', month: '2-digit' });
}

function getMovementBadge(tipo: HistoryItem['tipo']) {
  switch (tipo) {
    case 'entrada':
      return { label: '+', className: 'bg-emerald-100 text-emerald-700 dark:bg-emerald-950/50 dark:text-emerald-300', verb: 'adicionou' };
    case 'consumo':
      return { label: '-', className: 'bg-rose-100 text-rose-700 dark:bg-rose-950/50 dark:text-rose-300', verb: 'consumiu' };
    case 'exclusao':
      return { label: '×', className: 'bg-slate-200 text-slate-700 dark:bg-muted dark:text-muted-foreground', verb: 'removeu' };
    default:
      return { label: '~', className: 'bg-sky-100 text-sky-700 dark:bg-sky-950/50 dark:text-sky-300', verb: 'ajustou' };
  }
}

export function UnitCommunicationBar({
  unitName,
  inventory,
  history,
  shoppingCount,
  pendingTriageCount,
  onGoToShopping,
  onGoToExpiring,
  onOpenTriage,
}: UnitCommunicationBarProps) {
  const [isFeedOpen, setIsFeedOpen] = useState(false);

  const { expiredCount, expiringSoonCount } = useMemo(() => {
    let expired = 0;
    let soon = 0;

    for (const item of inventory) {
      const status = getValidityStatus(item.validade_date || item.validade);
      if (status?.kind === 'expired') expired += 1;
      else if (status?.kind === 'next_7' || status?.kind === 'next_30') soon += 1;
    }

    return { expiredCount: expired, expiringSoonCount: soon };
  }, [inventory]);

  const recentFeed = useMemo(() => history.slice(0, 8), [history]);
  const hasAlerts = expiredCount > 0 || expiringSoonCount > 0 || shoppingCount > 0 || pendingTriageCount > 0;

  return (
    <div className="mb-6 rounded-[24px] border border-slate-100 bg-white/90 px-4 py-3 shadow-sm backdrop-blur-sm dark:border-border dark:bg-card/90">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex flex-wrap items-center gap-2 text-xs font-bold">
          <span className="inline-flex items-center gap-1.5 rounded-full bg-slate-100 px-3 py-1 text-slate-700 dark:bg-muted dark:text-foreground">
            <Sparkles className="h-3.5 w-3.5 text-primary" />
            {unitName}
          </span>

          {!hasAlerts && (
            <span className="text-slate-500 dark:text-muted-foreground">
              Tudo em ordem por aqui.
            </span>
          )}

          {expiredCount > 0 && (
            <button
              type="button"
              onClick={() => onGoToExpiring('vencidos')}
              className="inline-flex items-center gap-1.5 rounded-full bg-rose-50 px-3 py-1 text-rose-700 transition-colors hover:bg-rose-100 dark:bg-rose-950/40 dark:text-rose-300"
            >
              <AlertTriangle className="h-3.5 w-3.5" />
              {expiredCount} {expiredCount === 1 ? 'vencido' : 'vencidos'}
            </button>
          )}

          {expiringSoonCount > 0 && (
            <button
              type="button"
              onClick={() => onGoToExpiring('vence_30')}
              className="inline-flex items-center gap-1.5 rounded-full bg-amber-50 px-3 py-1 text-amber-800 transition-colors hover:bg-amber-100 dark:bg-amber-950/40 dark:text-amber-300"
            >
              <AlertTriangle className="h-3.5 w-3.5" />
              {expiringSoonCount} {expiringSoonCount === 1 ? 'vence em breve' : 'vencem em breve'}
            </button>
          )}

          {shoppingCount > 0 && (
            <button
              type="button"
              onClick={onGoToShopping}
              className="inline-flex items-center gap-1.5 rounded-full bg-sky-50 px-3 py-1 text-sky-700 transition-colors hover:bg-sky-100 dark:bg-sky-950/40 dark:text-sky-300"
            >
              <ShoppingCart className="h-3.5 w-3.5" />
              {shoppingCount} na lista de compras
            </button>
          )}

          {pendingTriageCount > 0 && (
            <button
              type="button"
              onClick={onOpenTriage}
              className="inline-flex items-center gap-1.5 rounded-full bg-violet-50 px-3 py-1 text-violet-700 transition-colors hover:bg-violet-100 dark:bg-violet-950/40 dark:text-violet-300"
            >
              <Inbox className="h-3.5 w-3.5" />
              {pendingTriageCount} na triagem
            </button>
          )}
        </div>

        <button
          type="button"
          onClick={() => setIsFeedOpen((prev) => !prev)}
          className="inline-flex items-center gap-1.5 rounded-full border border-slate-200 px-3 py-1 text-xs font-bold text-slate-600 transition-colors hover:bg-slate-50 dark:border-border dark:text-muted-foreground dark:hover:bg-muted"
        >
          <Activity className="h-3.5 w-3.5 text-primary" />
          Atividade recente ({recentFeed.length})
          {isFeedOpen ? <ChevronUp className="h-3.5 w-3.5" /> : <ChevronDown className="h-3.5 w-3.5" />}
        </button>
      </div>

      {isFeedOpen && (
        <div className="mt-3 border-t border-slate-100 pt-3 dark:border-border">
          {recentFeed.length === 0 ? (
            <p className="text-xs font-medium text-slate-400 dark:text-muted-foreground">
              Nenhuma movimentação registrada ainda nesta unidade.
            </p>
          ) : (
            <ul className="grid gap-2 sm:grid-cols-2">
              {recentFeed.map((entry, idx) => {
                const badge = getMovementBadge(entry.tipo);
                const qty = entry.quantidade ?? 1;
                return (
                  <li
                    key={`${entry.data}-${entry.item}-${idx}`}
                    className="flex items-center justify-between gap-2 rounded-2xl bg-slate-50/80 px-3 py-2 text-xs dark:bg-muted/50"
                  >
                    <div className="flex min-w-0 items-center gap-2">
                      <span className={`inline-flex h-5 w-5 shrink-0 items-center justify-center rounded-full font-black ${badge.className}`}>
                        {badge.label}
                      </span>
                      <span className="truncate font-bold text-slate-700 dark:text-foreground">
                        {qty}x {entry.item}
                      </span>
                      {entry.usuarioNome && (
                        <span className="hidden truncate text-[11px] font-medium text-slate-500 sm:inline dark:text-muted-foreground">
                          · {entry.usuarioNome}
                        </span>
                      )}
                      {entry.comodo && (
                        <span className="hidden truncate text-[11px] font-medium text-slate-400 sm:inline dark:text-muted-foreground">
                          · {entry.comodo}
                        </span>
                      )}
                    </div>
                    <span className="shrink-0 text-[11px] font-semibold text-slate-400 dark:text-muted-foreground">
                      {entry.data ? formatRelativeTime(entry.data) : 'agora'}
                    </span>
                  </li>
                );
              })}
            </ul>
          )}
        </div>
      )}
    </div>
  );
}
