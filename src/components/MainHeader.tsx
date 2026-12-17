import { useEffect, useState } from 'react';
import { m } from 'motion/react';
import { Package, Settings, LogOut, ChevronDown, Check, BarChart2, Table as TableIcon, Box, ShoppingCart, MapPin, ClipboardList, User, Mic, MicOff } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { APP_VALIDATION_VERSION } from '../lib/appVersion';
import type { UnitMembership } from '../types/domain';

export type AppTab = 'entrada' | 'inventário' | 'compras' | 'consumo' | 'dashboard' | 'saas-admin';

interface MainHeaderProps {
  unidades: UnitMembership[];
  unidadeAtiva: UnitMembership | null;
  setUnidadeAtiva: (unidade: UnitMembership | null) => void;
  activeTab: AppTab;
  setActiveTab: (tab: AppTab) => void;
  pendentesCount: number;
  onOpenAdminModal: () => void;
  onOpenProfileModal: () => void;
  onSignOut: () => void;
  currentUserEmail: string | null;
  currentUserName?: string | null;
  isConsumoMode: boolean;
  setIsConsumoMode: (val: boolean) => void;
  isSistemaLiberado: boolean;
  isSystemAdmin: boolean;
}

export function MainHeader({
  unidades,
  unidadeAtiva,
  setUnidadeAtiva,
  activeTab,
  setActiveTab,
  pendentesCount,
  onOpenAdminModal,
  onOpenProfileModal,
  onSignOut,
  currentUserEmail,
  currentUserName,
  isConsumoMode,
  setIsConsumoMode,
  isSistemaLiberado,
  isSystemAdmin
}: MainHeaderProps) {
  const [isUnitMenuOpen, setIsUnitMenuOpen] = useState(false);
  const [isVoiceListening, setIsVoiceListening] = useState(false);
  const canSwitchUnit = unidades.length > 1;

  useEffect(() => {
    const handleListeningChange = (event: Event) => {
      const detail = (event as CustomEvent<{ isListening?: boolean }>).detail;
      setIsVoiceListening(Boolean(detail?.isListening));
    };
    window.addEventListener('ordo-voice-listening-change', handleListeningChange);
    return () => window.removeEventListener('ordo-voice-listening-change', handleListeningChange);
  }, []);

  const handleSelectUnit = (unidade: UnitMembership) => {
    setUnidadeAtiva(unidade);
    setIsUnitMenuOpen(false);
  };

  return (
    <div className="sticky top-0 z-50 border-b border-slate-200/50 bg-slate-50/90 px-3 pb-2.5 pt-[max(0.625rem,env(safe-area-inset-top))] backdrop-blur-xl transition-colors dark:border-border/60 dark:bg-background/90 sm:px-8 sm:py-4">
      <div className="max-w-7xl mx-auto flex items-center justify-between gap-2 sm:gap-4">
        
        {/* Lado Esquerdo: Logo e Seletor */}
        <div className="flex min-w-0 items-center gap-2.5 sm:gap-6">
          <div className="flex shrink-0 items-center gap-2.5 sm:gap-3 group cursor-pointer" onClick={() => setActiveTab('dashboard')}>
            <div className="w-9 h-9 sm:w-10 sm:h-10 bg-primary rounded-2xl flex items-center justify-center shadow-lg shadow-primary/30 group-hover:scale-105 transition-transform">
              <Package className="w-5 h-5 sm:w-6 sm:h-6 text-primary-foreground" />
            </div>
            <div className={`${unidadeAtiva ? 'hidden sm:flex' : 'flex'} flex-col`}>
              <h1 className="text-lg sm:text-2xl font-black text-slate-900 tracking-tighter flex items-center gap-1 leading-none dark:text-foreground">
                ORDO <span className="text-primary">DOMUS</span>
              </h1>
              <p className="text-[10px] font-black text-slate-400 uppercase tracking-widest leading-none mt-1 dark:text-muted-foreground">Smart Home Inventory</p>
              
              {/* Seletor de Unidade Compacto (Abaixo do Nome se não selecionada) */}
              {!unidadeAtiva && unidades.length > 0 && (
                <m.div 
                  initial={{ opacity: 0, y: -10 }}
                  animate={{ opacity: 1, y: 0 }}
                  className="mt-3 flex flex-wrap gap-2"
                >
                  {unidades.map(u => (
                    <button
                      key={u.id}
                      onClick={(e) => {
                        e.stopPropagation();
                        setUnidadeAtiva(u);
                      }}
                      className="px-3 py-1.5 bg-white/50 hover:bg-primary/5 border border-slate-200 hover:border-primary/30 rounded-xl text-[9px] font-black text-slate-500 hover:text-primary transition-all uppercase tracking-widest shadow-sm dark:border-border dark:bg-card/80 dark:text-muted-foreground"
                    >
                      {u.nome}
                    </button>
                  ))}
                </m.div>
              )}
            </div>
          </div>
          
          {unidadeAtiva && (
            <>
              <div className="h-8 w-px bg-slate-200 hidden dark:bg-border sm:block" />
              <div className="relative flex min-w-0 flex-col gap-0.5 sm:gap-1">
                <p className="hidden sm:block text-[9px] font-black text-slate-300 uppercase tracking-widest leading-none ml-1 dark:text-muted-foreground">Unidade Ativa</p>
                <button
                  type="button"
                  onClick={(e) => {
                    e.stopPropagation();
                    if (canSwitchUnit) {
                      setIsUnitMenuOpen((current) => !current);
                    }
                  }}
                  aria-haspopup={canSwitchUnit ? 'menu' : undefined}
                  aria-expanded={canSwitchUnit ? isUnitMenuOpen : undefined}
                  className={`flex min-h-[40px] max-w-[165px] sm:max-w-none items-center gap-1.5 sm:gap-2 bg-white px-3 sm:px-4 py-1.5 sm:py-2 rounded-2xl border border-slate-100 group transition-all shadow-sm text-left dark:border-border dark:bg-card ${
                    canSwitchUnit ? 'cursor-pointer hover:border-primary/20 hover:bg-primary/5 dark:hover:bg-accent' : 'cursor-default'
                  }`}
                  title={canSwitchUnit ? 'Trocar unidade' : 'Unidade ativa'}
                >
                  <MapPin className="w-3.5 h-3.5 shrink-0 text-primary opacity-60 group-hover:opacity-100 transition-opacity" />
                  <span className="truncate font-bold text-xs sm:text-sm text-slate-700 dark:text-foreground">{unidadeAtiva.nome}</span>
                  {canSwitchUnit && (
                    <ChevronDown className={`ml-0.5 sm:ml-2 w-3.5 h-3.5 shrink-0 text-slate-400 transition-transform dark:text-muted-foreground ${isUnitMenuOpen ? 'rotate-180 text-primary' : ''}`} />
                  )}
                </button>

                {canSwitchUnit && isUnitMenuOpen && (
                  <m.div
                    initial={{ opacity: 0, y: -6 }}
                    animate={{ opacity: 1, y: 0 }}
                    className="absolute left-0 top-full z-50 mt-2 w-64 overflow-hidden rounded-2xl border border-slate-100 bg-white p-1 shadow-xl shadow-slate-200/70 dark:border-border dark:bg-popover dark:shadow-black/30"
                    role="menu"
                  >
                    {unidades.map((unidade) => {
                      const isActive = unidade.id === unidadeAtiva.id;

                      return (
                        <button
                          key={unidade.id}
                          type="button"
                          onClick={(e) => {
                            e.stopPropagation();
                            handleSelectUnit(unidade);
                          }}
                          className={`flex w-full items-center justify-between gap-3 rounded-xl px-3 py-2.5 text-left text-sm font-bold transition-colors ${
                            isActive
                              ? 'bg-primary/5 text-primary'
                              : 'text-slate-600 hover:bg-slate-50 hover:text-slate-900 dark:text-muted-foreground dark:hover:bg-accent dark:hover:text-foreground'
                          }`}
                          role="menuitem"
                        >
                          <span className="truncate">{unidade.nome}</span>
                          {isActive && <Check className="h-4 w-4 shrink-0" />}
                        </button>
                      );
                    })}
                  </m.div>
                )}
              </div>
            </>
          )}
        </div>

        {/* Lado Direito: User e Ações */}
        {currentUserEmail && (
          <div className="flex shrink-0 items-center justify-end gap-1.5 sm:gap-6">
            <div className="flex items-center gap-1.5 sm:gap-3">
              {/* Botão de Voz integrado no mobile (evita FAB flutuante sobrepondo conteúdo) */}
              {unidadeAtiva && isSistemaLiberado && (
                <Button
                  type="button"
                  onClick={() => window.dispatchEvent(new CustomEvent('ordo-voice-command-trigger'))}
                  variant={isVoiceListening ? 'destructive' : 'outline'}
                  size="icon"
                  title="Falar comando de voz"
                  aria-label="Falar comando de voz"
                  className={`md:hidden w-10 h-10 rounded-2xl transition-all ${
                    isVoiceListening
                      ? 'animate-pulse bg-rose-600 text-white border-rose-600'
                      : 'border-slate-200 text-slate-600 hover:border-primary/30 hover:bg-primary/5 dark:border-border dark:bg-card dark:text-foreground'
                  }`}
                >
                  {isVoiceListening ? <MicOff className="w-4 h-4" /> : <Mic className="w-4 h-4" />}
                </Button>
              )}

              {/* Botão de Configurações / Admin */}
              {unidadeAtiva && unidadeAtiva.papel === 'admin' && (
                <Button
                  onClick={onOpenAdminModal}
                  variant="outline"
                  size="icon"
                  title="Configurações da unidade"
                  className="relative w-11 h-11 rounded-2xl border-slate-200 hover:border-primary/30 hover:bg-primary/5 transition-all group dark:border-border dark:bg-card dark:hover:bg-accent"
                >
                  <Settings className="w-5 h-5 text-slate-500 group-hover:text-primary transition-colors dark:text-muted-foreground" />
                  {pendentesCount > 0 && (
                    <m.div 
                      initial={{ scale: 0 }}
                      animate={{ scale: 1 }}
                      className="absolute -top-1 -right-1 w-5 h-5 bg-rose-500 text-white text-[10px] font-black rounded-full flex items-center justify-center border-2 border-white shadow-sm dark:border-card"
                    >
                      {pendentesCount}
                    </m.div>
                  )}
                </Button>
              )}

              <div className="h-8 w-px bg-slate-200 hidden dark:bg-border sm:block mx-1" />

              <button
                type="button"
                onClick={onOpenProfileModal}
                title="Editar meu cadastro (nome e telefone)"
                className="hidden sm:flex flex-col items-end rounded-2xl px-2.5 py-1 text-right transition-colors hover:bg-slate-100 dark:hover:bg-accent"
              >
                <p className="text-[10px] font-black text-slate-400 uppercase tracking-widest leading-none mb-1 dark:text-muted-foreground">Usuário</p>
                <p className="text-sm font-bold text-slate-700 max-w-[160px] truncate dark:text-foreground">
                  {currentUserName?.trim() || currentUserEmail}
                </p>
                <p
                  className="mt-0.5 font-mono text-[9px] font-bold leading-none text-slate-400 dark:text-muted-foreground"
                  title="Versão temporária para validação"
                >
                  {APP_VALIDATION_VERSION}
                </p>
              </button>

              <Button
                type="button"
                variant="ghost"
                size="icon"
                onClick={onOpenProfileModal}
                title="Meu Cadastro"
                className="sm:hidden w-11 h-11 rounded-2xl text-slate-500 hover:bg-slate-100 dark:text-muted-foreground dark:hover:bg-accent"
              >
                <User className="w-5 h-5" />
              </Button>

              {isSystemAdmin && (
                <Button 
                  variant="outline" 
                  size="icon" 
                  title="SaaS Admin (Métricas Globais)"
                  className={`relative w-11 h-11 rounded-2xl transition-all group ${
                    activeTab === 'saas-admin'
                      ? 'border-emerald-500 bg-emerald-50 text-emerald-700 dark:border-emerald-500 dark:bg-emerald-950/60 dark:text-emerald-200'
                      : 'border-emerald-200 text-emerald-600 hover:border-emerald-400 hover:bg-emerald-50 dark:border-emerald-900/60 dark:text-emerald-300 dark:hover:bg-emerald-950/40'
                  }`}
                  onClick={() => setActiveTab(activeTab === 'saas-admin' ? (unidadeAtiva ? 'dashboard' : 'entrada') : 'saas-admin')}
                >
                  <BarChart2 className="w-5 h-5 group-hover:scale-110 transition-transform" />
                </Button>
              )}

              <Button 
                variant="ghost" 
                size="icon" 
                title="Sair do sistema"
                className="w-11 h-11 rounded-2xl hover:bg-rose-50 hover:text-rose-500 text-slate-400 transition-colors dark:text-muted-foreground dark:hover:bg-rose-950/40 dark:hover:text-rose-300"
                onClick={onSignOut}
              >
                <LogOut className="w-5 h-5" />
              </Button>
            </div>
          </div>
        )}
      </div>

      {/* Tabs de Navegação Desktop (no mobile a navegação fica na MobileBottomNav na zona do polegar) */}
      {unidadeAtiva && isSistemaLiberado && (
        <div className="hidden md:block max-w-7xl mx-auto mt-5 overflow-x-auto">
          <div className="flex items-center gap-1 sm:gap-2 p-1 bg-slate-100/50 w-fit rounded-[20px] border border-slate-200/30 dark:border-border dark:bg-muted/40">
            <button 
              onClick={() => {
                setActiveTab('entrada');
                setIsConsumoMode(false);
              }}
              title="Adicionar novos itens ao estoque"
              className={`flex items-center gap-2 px-4 sm:px-6 py-2.5 rounded-2xl text-xs sm:text-sm font-black transition-all whitespace-nowrap ${activeTab === 'entrada' ? 'bg-white text-primary shadow-sm dark:bg-card' : 'text-slate-400 hover:text-slate-600 dark:text-muted-foreground dark:hover:text-foreground'}`}
            >
              <Box className="w-4 h-4" /> ENTRADA
            </button>
            <button 
              onClick={() => {
                setActiveTab('inventário');
                setIsConsumoMode(false);
              }}
              title="Ver e editar lista de produtos"
              className={`flex items-center gap-2 px-4 sm:px-6 py-2.5 rounded-2xl text-xs sm:text-sm font-black transition-all whitespace-nowrap ${activeTab === 'inventário' && !isConsumoMode ? 'bg-white text-primary shadow-sm dark:bg-card' : 'text-slate-400 hover:text-slate-600 dark:text-muted-foreground dark:hover:text-foreground'}`}
            >
              <TableIcon className="w-4 h-4" /> INVENTÁRIO
            </button>
            <button
              onClick={() => {
                setActiveTab('compras');
                setIsConsumoMode(false);
              }}
              title="Ver itens faltando e estoque baixo"
              className={`flex items-center gap-2 px-4 sm:px-6 py-2.5 rounded-2xl text-xs sm:text-sm font-black transition-all whitespace-nowrap ${activeTab === 'compras' ? 'bg-white text-primary shadow-sm dark:bg-card' : 'text-slate-400 hover:text-slate-600 dark:text-muted-foreground dark:hover:text-foreground'}`}
            >
              <ClipboardList className="w-4 h-4" /> FALTAS
            </button>
            {unidadeAtiva?.papel === 'admin' && (
              <button 
                onClick={() => {
                  setActiveTab('inventário');
                  setIsConsumoMode(true);
                }}
                title="Registrar saída e consumo de itens"
                className={`flex items-center gap-2 px-4 sm:px-6 py-2.5 rounded-2xl text-xs sm:text-sm font-black transition-all whitespace-nowrap ${activeTab === 'inventário' && isConsumoMode ? 'bg-white text-primary shadow-sm dark:bg-card' : 'text-slate-400 hover:text-slate-600 dark:text-muted-foreground dark:hover:text-foreground'}`}
              >
                <ShoppingCart className="w-4 h-4" /> CONSUMO
              </button>
            )}
            <button 
              onClick={() => {
                setActiveTab('dashboard');
                setIsConsumoMode(false);
              }}
              title="Ver estatísticas e histórico de movimentações"
              className={`flex items-center gap-2 px-4 sm:px-6 py-2.5 rounded-2xl text-xs sm:text-sm font-black transition-all whitespace-nowrap ${activeTab === 'dashboard' ? 'bg-white text-primary shadow-sm dark:bg-card' : 'text-slate-400 hover:text-slate-600 dark:text-muted-foreground dark:hover:text-foreground'}`}
            >
              <BarChart2 className="w-4 h-4" /> DASHBOARD
            </button>
          </div>
        </div>
      )}
    </div>
  );
}
