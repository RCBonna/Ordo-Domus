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
      className="fixed inset-x-0 bottom-0 z-40 border-t border-slate-200/80 bg-white/95 px-2 py-1.5 backdrop-blur-md md:hidden dark:border-border dark:bg-card/95"
    >
      <div className="mx-auto flex max-w-md items-center justify-around">
        {items.map((item) => (
          <button
            key={item.key}
            type="button"
            onClick={item.onClick}
            className={`flex flex-col items-center gap-0.5 rounded-xl px-3 py-1.5 text-[10px] font-black transition-colors ${
              item.active
                ? 'text-primary'
                : 'text-slate-400 hover:text-slate-600 dark:text-muted-foreground dark:hover:text-foreground'
            }`}
          >
            {item.icon}
            <span>{item.label}</span>
          </button>
        ))}
      </div>
    </nav>
  );
}
