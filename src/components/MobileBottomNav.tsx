import { BarChart2, ClipboardList, Layers, PlusCircle, ShoppingCart } from 'lucide-react';
import type { AppTab } from './MainHeader';

interface MobileBottomNavProps {
  activeTab: AppTab;
  isConsumoMode: boolean;
  isAdmin: boolean;
  onSelectTab: (tab: AppTab, consumoMode: boolean) => void;
}

export function MobileBottomNav({
  activeTab,
  isConsumoMode,
  isAdmin,
  onSelectTab,
}: MobileBottomNavProps) {
  const items: Array<{
    key: string;
    label: string;
    active: boolean;
    icon: React.ReactNode;
    onClick: () => void;
  }> = [
    {
      key: 'entrada',
      label: 'Entrada',
      active: activeTab === 'entrada',
      icon: <PlusCircle className="h-5 w-5" />,
      onClick: () => onSelectTab('entrada', false),
    },
    {
      key: 'inventario',
      label: 'Estoque',
      active: activeTab === 'inventário' && !isConsumoMode,
      icon: <Layers className="h-5 w-5" />,
      onClick: () => onSelectTab('inventário', false),
    },
    {
      key: 'compras',
      label: 'Faltas',
      active: activeTab === 'compras',
      icon: <ClipboardList className="h-5 w-5" />,
      onClick: () => onSelectTab('compras', false),
    },
    ...(isAdmin
      ? [
          {
            key: 'consumo',
            label: 'Consumo',
            active: activeTab === 'inventário' && isConsumoMode,
            icon: <ShoppingCart className="h-5 w-5" />,
            onClick: () => onSelectTab('inventário', true),
          },
        ]
      : []),
    {
      key: 'dashboard',
      label: 'Painel',
      active: activeTab === 'dashboard',
      icon: <BarChart2 className="h-5 w-5" />,
      onClick: () => onSelectTab('dashboard', false),
    },
  ];

  return (
    <nav
      aria-label="Navegação rápida mobile"
      className="fixed inset-x-0 bottom-0 z-40 border-t border-slate-200/80 bg-white/95 px-2 pt-1.5 pb-[max(0.5rem,env(safe-area-inset-bottom))] shadow-[0_-4px_20px_rgba(15,23,42,0.06)] backdrop-blur-md md:hidden dark:border-border dark:bg-card/95 dark:shadow-[0_-4px_20px_rgba(0,0,0,0.3)]"
    >
      <div className="mx-auto flex max-w-md items-center justify-around gap-1">
        {items.map((item) => (
          <button
            key={item.key}
            type="button"
            onClick={item.onClick}
            aria-current={item.active ? 'page' : undefined}
            className={`flex min-h-[48px] min-w-[56px] flex-1 touch-manipulation flex-col items-center justify-center gap-0.5 rounded-2xl px-2 py-1.5 text-[11px] font-bold transition-colors ${
              item.active
                ? 'bg-primary/10 text-primary'
                : 'text-slate-500 hover:text-slate-700 dark:text-muted-foreground dark:hover:text-foreground'
            }`}
          >
            {item.icon}
            <span className="leading-none">{item.label}</span>
          </button>
        ))}
      </div>
    </nav>
  );
}
