import { motion } from 'motion/react';
import { useEffect, useState } from 'react';
import type { FormEvent, ReactNode } from 'react';
import { AlertTriangle, Archive, Check, CheckCircle2, Copy, Loader2, Mail, MapPin, MessageCircle, Minus, PackageSearch, Plus, Send, ShoppingBag, ShoppingCart, X } from 'lucide-react';
import { toast } from 'sonner';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { formatarTexto } from '@/src/lib/utils';
import { buildShoppingListWhatsAppText, buildWhatsAppShareUrl } from '../lib/whatsappShare';
import {
  loadMarketChecklist,
  removeMarketKeys,
  saveMarketChecklist,
  setMarketItemQuantity,
  toggleMarketItem,
  type MarketChecklistState,
} from '../lib/marketChecklist';
import { upsertInventoryItem } from '../repositories/inventoryRepository';
import { insertInventoryMovement } from '../repositories/movementRepository';
import { getCurrentUserId } from '../repositories/authRepository';
import { sendEmailDigest, sendTelegramAlert } from '../repositories/notificationRepository';
import type { CompleteManualShoppingItemForm, ManualShoppingItem, ShoppingListItem, ZeroStockLocation } from '../types/domain';

interface ShoppingListProps {
  items: ShoppingListItem[];
  manualItems: ManualShoppingItem[];
  zeroStockLocations: ZeroStockLocation[];
  isLoading: boolean;
  isSavingManualItem: boolean;
  isCompletingManualItemId: string | null;
  canManageManual?: boolean;
  unidadeId?: string;
  unitName?: string;
  onRefresh: () => void;
  onAddManualItem: (nome: string, quantidade: number, observacao: string) => Promise<void>;
  onCancelManualItem: (id: string) => void;
  onCompleteManualItem: (item: ManualShoppingItem, form: CompleteManualShoppingItemForm) => Promise<void>;
  onPrepareManualItem: (item: ManualShoppingItem) => Promise<CompleteManualShoppingItemForm>;
  onNavigateToItem: (nome: string) => void;
}

export function ShoppingList({
  items,
  manualItems,
  zeroStockLocations,
  isLoading,
  isSavingManualItem,
  isCompletingManualItemId,
  canManageManual = true,
  unidadeId,
  unitName,
  onRefresh,
  onAddManualItem,
  onCancelManualItem,
  onCompleteManualItem,
  onPrepareManualItem,
  onNavigateToItem,
}: ShoppingListProps) {
  const [manualName, setManualName] = useState('');
  const [manualQuantity, setManualQuantity] = useState(1);
  const [manualNote, setManualNote] = useState('');
  const [marketState, setMarketState] = useState<MarketChecklistState>(() => loadMarketChecklist(unidadeId));
  const [isCheckingOutMarket, setIsCheckingOutMarket] = useState(false);

  useEffect(() => {
    setMarketState(loadMarketChecklist(unidadeId));
  }, [unidadeId]);

  const updateMarketState = (updater: (prev: MarketChecklistState) => MarketChecklistState) => {
    setMarketState((prev) => {
      const next = updater(prev);
      saveMarketChecklist(unidadeId, next);
      return next;
    });
  };

  const missingItems = items.filter((item) => item.prioridade === 'faltando');
  const lowStockItems = items.filter((item) => item.prioridade === 'baixo');
  const hasAutomaticAlerts = items.length + zeroStockLocations.length > 0;
  const totalCartTargets = items.length + manualItems.length;
  const validCheckedKeys = marketState.checkedKeys.filter(
    (key) =>
      items.some((i) => `auto:${i.id}` === key) ||
      manualItems.some((m) => `manual:${m.id}` === key),
  );

  const handleCheckoutMarketCart = async () => {
    if (!unidadeId || validCheckedKeys.length === 0 || !canManageManual) return;
    setIsCheckingOutMarket(true);
    let completedCount = 0;
    const completedKeys: string[] = [];

    try {
      const userId = await getCurrentUserId();

      for (const key of validCheckedKeys) {
        const qty = Math.max(1, marketState.quantities[key] ?? 1);
        if (key.startsWith('auto:')) {
          const itemId = key.slice(5);
          const autoItem = items.find((i) => i.id === itemId);
          if (!autoItem) continue;
          const comodo = autoItem.comodos[0] || 'Despensa';
          await upsertInventoryItem({
            unidadeId,
            nome: autoItem.nome,
            categoria: autoItem.categoria || 'Geral',
            comodo,
            armario: '',
            caixa: '',
            quantidade: qty,
            validade: '',
          });
          await insertInventoryMovement({
            unidade_id: unidadeId,
            item_nome: autoItem.nome,
            categoria: autoItem.categoria || 'Geral',
            comodo,
            quantidade: qty,
            tipo: 'entrada',
            user_id: userId ?? undefined,
          });
          completedCount += 1;
          completedKeys.push(key);
        } else if (key.startsWith('manual:')) {
          const manualId = key.slice(7);
          const manualItem = manualItems.find((m) => m.id === manualId);
          if (!manualItem) continue;
          const defaults = await onPrepareManualItem(manualItem);
          await onCompleteManualItem(manualItem, {
            ...defaults,
            categoria: defaults.categoria || 'Geral',
            comodo: defaults.comodo || 'Despensa',
            quantidade: marketState.quantities[key] ?? manualItem.quantidade ?? 1,
          });
          completedCount += 1;
          completedKeys.push(key);
        }
      }

      if (completedKeys.length > 0) {
        updateMarketState((prev) => removeMarketKeys(prev, completedKeys));
        onRefresh();
        toast.success(`${completedCount} item(ns) adicionados ao estoque!`);
      }
    } catch {
      toast.error('Erro ao dar entrada nos itens marcados.');
    } finally {
      setIsCheckingOutMarket(false);
    }
  };

  const handleSubmitManualItem = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    await onAddManualItem(manualName, manualQuantity, manualNote);
    setManualName('');
    setManualQuantity(1);
    setManualNote('');
  };

  return (
    <motion.div
      initial={{ opacity: 0 }}
      animate={{ opacity: 1 }}
      className="space-y-8"
    >
      <div className="flex flex-col gap-4 md:flex-row md:items-center md:justify-between">
        <div>
          <p className="text-xs font-black uppercase tracking-[0.2em] text-slate-400 dark:text-muted-foreground">Reposicao</p>
          <h2 className="mt-1 text-3xl font-black tracking-tight text-slate-900 dark:text-foreground">Lista de Compras</h2>
        </div>
        <div className="flex flex-wrap items-center gap-3">
          <div className="rounded-2xl border border-slate-100 bg-white px-4 py-3 text-sm font-black text-slate-500 shadow-sm dark:border-border dark:bg-card dark:text-muted-foreground">
            {items.length + manualItems.length} itens na compra
          </div>
          <Button
            type="button"
            variant="outline"
            disabled={items.length + manualItems.length === 0}
            onClick={async () => {
              const text = buildShoppingListWhatsAppText({
                unitName,
                missingItems,
                lowItems: lowStockItems,
                manualItems,
              });
              try {
                await navigator.clipboard.writeText(text);
                toast.success('Lista copiada!');
              } catch {
                toast.error('Não foi possível copiar a lista.');
              }
            }}
            className="h-12 rounded-2xl font-black"
          >
            <Copy className="mr-2 h-4 w-4" />
            Copiar
          </Button>
          <Button
            type="button"
            disabled={items.length + manualItems.length === 0}
            onClick={() => {
              const text = buildShoppingListWhatsAppText({
                unitName,
                missingItems,
                lowItems: lowStockItems,
                manualItems,
              });
              window.open(buildWhatsAppShareUrl(text), '_blank', 'noopener,noreferrer');
            }}
            className="h-12 rounded-2xl bg-emerald-600 font-black text-white hover:bg-emerald-700 dark:bg-emerald-600 dark:hover:bg-emerald-500"
          >
            <MessageCircle className="mr-2 h-4 w-4" />
            WhatsApp
          </Button>
          {canManageManual && unidadeId && (
            <>
              <Button
                type="button"
                variant="outline"
                disabled={items.length + manualItems.length === 0}
                onClick={async () => {
                  const text = buildShoppingListWhatsAppText({
                    unitName,
                    missingItems,
                    lowItems: lowStockItems,
                    manualItems,
                  });
                  try {
                    const res = await sendTelegramAlert(unidadeId, text);
                    toast.success(`Lista enviada para o grupo "${res.chatTitulo}" no Telegram!`);
                  } catch {
                    toast.error('Configure e vincule o grupo do Telegram em Configurações antes de enviar.');
                  }
                }}
                className="h-12 rounded-2xl font-black"
              >
                <Send className="mr-2 h-4 w-4" />
                Telegram
              </Button>
              <Button
                type="button"
                variant="outline"
                disabled={items.length + manualItems.length === 0}
                onClick={async () => {
                  const text = buildShoppingListWhatsAppText({
                    unitName,
                    missingItems,
                    lowItems: lowStockItems,
                    manualItems,
                  });
                  try {
                    const res = await sendEmailDigest(
                      unidadeId,
                      `Lista de Compras — ${unitName || 'Ordo Domus'}`,
                      text,
                    );
                    toast.success(`Resumo enviado por e-mail para ${res.sent} membro(s)!`);
                  } catch {
                    toast.error('E-mail via Resend ainda não configurado ou sem destinatários.');
                  }
                }}
                className="h-12 rounded-2xl font-black"
              >
                <Mail className="mr-2 h-4 w-4" />
                E-mail
              </Button>
            </>
          )}
          <Button
            type="button"
            variant={marketState.isMarketMode ? 'default' : 'outline'}
            onClick={() => updateMarketState((prev) => ({ ...prev, isMarketMode: !prev.isMarketMode }))}
            className="h-12 rounded-2xl font-black"
          >
            <ShoppingBag className="mr-2 h-4 w-4" />
            {marketState.isMarketMode ? 'Sair do Mercado' : 'Modo Mercado'}
          </Button>
          <Button
            type="button"
            variant="outline"
            onClick={onRefresh}
            disabled={isLoading}
            className="h-12 rounded-2xl font-black"
          >
            <PackageSearch className="mr-2 h-4 w-4" />
            Atualizar
          </Button>
        </div>
      </div>

      {marketState.isMarketMode && (
        <div className="rounded-[28px] border border-emerald-200 bg-emerald-50/70 p-5 shadow-sm dark:border-emerald-900/60 dark:bg-emerald-950/20">
          <div className="flex flex-col gap-4 md:flex-row md:items-center md:justify-between">
            <div>
              <p className="text-xs font-black uppercase tracking-widest text-emerald-700 dark:text-emerald-300">
                Modo Mercado ativo (salvo offline no aparelho)
              </p>
              <p className="mt-1 text-lg font-black text-slate-900 dark:text-foreground">
                {validCheckedKeys.length} de {totalCartTargets} itens no carrinho
              </p>
            </div>
            <div className="flex flex-wrap items-center gap-2">
              {validCheckedKeys.length > 0 && (
                <Button
                  type="button"
                  variant="outline"
                  onClick={() => updateMarketState((prev) => removeMarketKeys(prev, validCheckedKeys))}
                  className="h-11 rounded-xl font-black"
                >
                  Limpar marcados
                </Button>
              )}
              {canManageManual && validCheckedKeys.length > 0 && (
                <Button
                  type="button"
                  disabled={isCheckingOutMarket}
                  onClick={handleCheckoutMarketCart}
                  className="h-11 rounded-xl bg-emerald-600 font-black text-white hover:bg-emerald-700"
                >
                  {isCheckingOutMarket ? (
                    <Loader2 className="mr-2 h-4 w-4 animate-spin" />
                  ) : (
                    <Check className="mr-2 h-4 w-4" />
                  )}
                  Dar entrada nos marcados ({validCheckedKeys.length})
                </Button>
              )}
            </div>
          </div>
          {totalCartTargets > 0 && (
            <div className="mt-3 h-2.5 w-full overflow-hidden rounded-full bg-emerald-100 dark:bg-emerald-950/60">
              <div
                className="h-full rounded-full bg-emerald-600 transition-all duration-300 dark:bg-emerald-400"
                style={{ width: `${Math.round((validCheckedKeys.length / totalCartTargets) * 100)}%` }}
              />
            </div>
          )}
        </div>
      )}

      <div className="space-y-6">
        {canManageManual && (
          <ManualShoppingSection
            items={manualItems}
            isSaving={isSavingManualItem}
            manualName={manualName}
            manualQuantity={manualQuantity}
            manualNote={manualNote}
            setManualName={setManualName}
            setManualQuantity={setManualQuantity}
            setManualNote={setManualNote}
            onSubmit={handleSubmitManualItem}
            onCancelItem={onCancelManualItem}
            onCompleteItem={onCompleteManualItem}
            onPrepareItem={onPrepareManualItem}
            isCompletingItemId={isCompletingManualItemId}
            marketMode={marketState.isMarketMode}
            checkedKeys={marketState.checkedKeys}
            marketQuantities={marketState.quantities}
            onToggleMarketKey={(key) => updateMarketState((prev) => toggleMarketItem(prev, key))}
            onChangeMarketQty={(key, qty) => updateMarketState((prev) => setMarketItemQuantity(prev, key, qty))}
          />
        )}

        {!hasAutomaticAlerts ? (
          <div className="rounded-[32px] border border-dashed border-slate-200 bg-white p-12 text-center dark:border-border dark:bg-card">
            <div className="mx-auto mb-6 flex h-16 w-16 items-center justify-center rounded-3xl bg-emerald-50 dark:bg-emerald-950/40">
              <CheckCircle2 className="h-8 w-8 text-emerald-500 dark:text-emerald-300" />
            </div>
            <h3 className="mb-2 text-xl font-black text-slate-800 dark:text-foreground">Sem alertas automáticos</h3>
            <p className="font-medium text-slate-400 dark:text-muted-foreground">Itens reponíveis entram aqui quando a soma total do produto fica crítica.</p>
          </div>
        ) : (
          <>
          <div className="grid grid-cols-1 gap-6 lg:grid-cols-2">
            <ShoppingGroup
              title="Faltando"
              description="Soma total zerada"
              icon={<AlertTriangle className="h-5 w-5" />}
              tone="rose"
              items={missingItems}
              onNavigateToItem={onNavigateToItem}
              marketMode={marketState.isMarketMode}
              checkedKeys={marketState.checkedKeys}
              marketQuantities={marketState.quantities}
              onToggleMarketKey={(key) => updateMarketState((prev) => toggleMarketItem(prev, key))}
              onChangeMarketQty={(key, qty) => updateMarketState((prev) => setMarketItemQuantity(prev, key, qty))}
            />
            <ShoppingGroup
              title="Estoque baixo"
              description="Soma total igual a 1"
              icon={<ShoppingCart className="h-5 w-5" />}
              tone="amber"
              items={lowStockItems}
              onNavigateToItem={onNavigateToItem}
              marketMode={marketState.isMarketMode}
              checkedKeys={marketState.checkedKeys}
              marketQuantities={marketState.quantities}
              onToggleMarketKey={(key) => updateMarketState((prev) => toggleMarketItem(prev, key))}
              onChangeMarketQty={(key, qty) => updateMarketState((prev) => setMarketItemQuantity(prev, key, qty))}
            />
          </div>
          <ZeroStockLocationGroup
            locations={zeroStockLocations}
            onNavigateToItem={onNavigateToItem}
          />
          </>
        )}
      </div>
    </motion.div>
  );
}

interface ManualShoppingSectionProps {
  items: ManualShoppingItem[];
  isSaving: boolean;
  manualName: string;
  manualQuantity: number;
  manualNote: string;
  setManualName: (value: string) => void;
  setManualQuantity: (value: number) => void;
  setManualNote: (value: string) => void;
  onSubmit: (event: FormEvent<HTMLFormElement>) => void;
  onCancelItem: (id: string) => void;
  onCompleteItem: (item: ManualShoppingItem, form: CompleteManualShoppingItemForm) => Promise<void>;
  onPrepareItem: (item: ManualShoppingItem) => Promise<CompleteManualShoppingItemForm>;
  isCompletingItemId: string | null;
  marketMode: boolean;
  checkedKeys: string[];
  marketQuantities: Record<string, number>;
  onToggleMarketKey: (key: string) => void;
  onChangeMarketQty: (key: string, qty: number) => void;
}

function ManualShoppingSection({
  items,
  isSaving,
  manualName,
  manualQuantity,
  manualNote,
  setManualName,
  setManualQuantity,
  setManualNote,
  onSubmit,
  onCancelItem,
  onCompleteItem,
  onPrepareItem,
  isCompletingItemId,
  marketMode,
  checkedKeys,
  marketQuantities,
  onToggleMarketKey,
  onChangeMarketQty,
}: ManualShoppingSectionProps) {
  const [editingPurchaseId, setEditingPurchaseId] = useState<string | null>(null);
  const [purchaseForm, setPurchaseForm] = useState<CompleteManualShoppingItemForm>({
    categoria: '',
    comodo: '',
    armario: '',
    caixa: '',
    validade: '',
    quantidade: 1,
  });

  const startPurchase = async (item: ManualShoppingItem) => {
    setEditingPurchaseId(item.id);
    setPurchaseForm(await onPrepareItem(item));
  };

  const submitPurchase = async (item: ManualShoppingItem) => {
    await onCompleteItem(item, purchaseForm);
    setEditingPurchaseId(null);
  };

  const isPurchaseFormReady = purchaseForm.categoria.trim().length > 0 && purchaseForm.comodo.trim().length > 0;

  return (
    <section className="rounded-[28px] border border-slate-100 bg-white p-5 shadow-sm dark:border-border dark:bg-card">
      <div className="mb-5 flex items-center justify-between gap-4">
        <div className="flex items-center gap-3">
          <div className="flex h-11 w-11 items-center justify-center rounded-2xl border border-emerald-100 bg-emerald-50 text-emerald-600 dark:border-emerald-900/60 dark:bg-emerald-950/40 dark:text-emerald-300">
            <Plus className="h-5 w-5" />
          </div>
          <div>
            <h3 className="text-lg font-black text-slate-900 dark:text-foreground">Itens manuais</h3>
            <p className="text-xs font-bold uppercase tracking-widest text-slate-400 dark:text-muted-foreground">Adicionados diretamente na lista</p>
          </div>
        </div>
        <span className="rounded-full bg-slate-50 px-3 py-1 text-xs font-black text-slate-400 dark:bg-muted dark:text-muted-foreground">
          {items.length}
        </span>
      </div>

      <form onSubmit={onSubmit} className="grid grid-cols-1 gap-3 md:grid-cols-[1fr_120px_1fr_auto]">
        <Input
          value={manualName}
          onChange={(event) => setManualName(event.target.value)}
          placeholder="Adicionar item manual..."
          className="h-12 rounded-2xl bg-slate-50 border-slate-100 font-bold dark:border-border dark:bg-muted"
        />
        <Input
          type="number"
          min={1}
          value={manualQuantity}
          onChange={(event) => setManualQuantity(Math.max(1, Number(event.target.value)))}
          className="h-12 rounded-2xl bg-slate-50 border-slate-100 font-bold dark:border-border dark:bg-muted"
        />
        <Input
          value={manualNote}
          onChange={(event) => setManualNote(event.target.value)}
          placeholder="Observação opcional"
          className="h-12 rounded-2xl bg-slate-50 border-slate-100 font-bold dark:border-border dark:bg-muted"
        />
        <Button type="submit" disabled={isSaving} className="h-12 rounded-2xl font-black">
          <Plus className="mr-2 h-4 w-4" />
          Adicionar
        </Button>
      </form>

      {items.length > 0 && (
        <div className="mt-5 grid grid-cols-1 gap-3 md:grid-cols-2">
          {items.map((item) => {
            const marketKey = `manual:${item.id}`;
            const isChecked = checkedKeys.includes(marketKey);
            const marketQty = marketQuantities[marketKey] ?? item.quantidade ?? 1;
            return (
            <div key={item.id} className={`rounded-2xl border p-4 transition-all ${marketMode && isChecked ? 'border-emerald-200 bg-emerald-50/50 dark:border-emerald-900/60 dark:bg-emerald-950/20' : 'border-slate-100 bg-slate-50/60 dark:border-border dark:bg-muted/50'}`}>
              <div className="flex items-center justify-between gap-4">
                <div className="flex min-w-0 items-center gap-3">
                  {marketMode && (
                    <button
                      type="button"
                      onClick={() => onToggleMarketKey(marketKey)}
                      aria-label={`Marcar ${item.nome} no carrinho`}
                      className={`flex h-7 w-7 shrink-0 items-center justify-center rounded-xl border-2 transition-colors ${
                        isChecked
                          ? 'border-emerald-600 bg-emerald-600 text-white'
                          : 'border-slate-300 bg-white dark:border-border dark:bg-card'
                      }`}
                    >
                      {isChecked && <Check className="h-4 w-4" />}
                    </button>
                  )}
                  <div className="min-w-0">
                    <p className={`truncate text-sm font-black text-slate-800 dark:text-foreground ${marketMode && isChecked ? 'line-through opacity-60' : ''}`}>
                      {formatarTexto(item.nome)}
                    </p>
                    <p className="mt-1 truncate text-xs font-bold text-slate-400 dark:text-muted-foreground">
                      Qtd. {item.quantidade}{item.observacao ? ` - ${item.observacao}` : ''}
                    </p>
                  </div>
                </div>
                {marketMode && (
                  <div className="flex shrink-0 items-center gap-1 rounded-xl border border-slate-200 bg-white px-1.5 py-1 dark:border-border dark:bg-card">
                    <button
                      type="button"
                      onClick={() => onChangeMarketQty(marketKey, Math.max(1, marketQty - 1))}
                      className="p-1 text-slate-500 hover:text-slate-900 dark:text-muted-foreground dark:hover:text-foreground"
                    >
                      <Minus className="h-3.5 w-3.5" />
                    </button>
                    <span className="min-w-[20px] text-center text-xs font-black">{marketQty}</span>
                    <button
                      type="button"
                      onClick={() => onChangeMarketQty(marketKey, marketQty + 1)}
                      className="p-1 text-slate-500 hover:text-slate-900 dark:text-muted-foreground dark:hover:text-foreground"
                    >
                      <Plus className="h-3.5 w-3.5" />
                    </button>
                  </div>
                )}
                <div className="flex shrink-0 items-center gap-2">
                  <button
                    type="button"
                    onClick={() => startPurchase(item)}
                    className="rounded-xl bg-emerald-50 px-3 py-2 text-xs font-black text-emerald-600 shadow-sm transition-colors hover:bg-emerald-100 dark:bg-emerald-950/40 dark:text-emerald-300 dark:hover:bg-emerald-900/50"
                    title="Registrar compra no inventário"
                  >
                    <Check className="mr-1 inline h-4 w-4" />
                    Compra
                  </button>
                  <button
                    type="button"
                    onClick={() => onCancelItem(item.id)}
                    className="rounded-xl bg-white p-2 text-slate-400 shadow-sm transition-colors hover:text-rose-500 dark:bg-card dark:text-muted-foreground dark:hover:text-rose-300"
                    title="Remover item manual"
                  >
                    <X className="h-4 w-4" />
                  </button>
                </div>
              </div>

              {editingPurchaseId === item.id && (
                <div className="mt-4 grid grid-cols-1 gap-3 rounded-2xl border border-emerald-100 bg-white p-4 md:grid-cols-2 dark:border-emerald-900/60 dark:bg-card">
                  <Input
                    value={purchaseForm.categoria}
                    onChange={(event) => setPurchaseForm({ ...purchaseForm, categoria: event.target.value })}
                    placeholder="Categoria"
                    required
                    className="h-11 rounded-xl bg-slate-50 border-slate-100 font-bold dark:border-border dark:bg-muted"
                  />
                  <Input
                    value={purchaseForm.comodo}
                    onChange={(event) => setPurchaseForm({ ...purchaseForm, comodo: event.target.value })}
                    placeholder="Cômodo"
                    required
                    className="h-11 rounded-xl bg-slate-50 border-slate-100 font-bold dark:border-border dark:bg-muted"
                  />
                  <Input
                    value={purchaseForm.armario}
                    onChange={(event) => setPurchaseForm({ ...purchaseForm, armario: event.target.value })}
                    placeholder="Armário/prateleira"
                    className="h-11 rounded-xl bg-slate-50 border-slate-100 font-bold dark:border-border dark:bg-muted"
                  />
                  <Input
                    value={purchaseForm.caixa}
                    onChange={(event) => setPurchaseForm({ ...purchaseForm, caixa: event.target.value })}
                    placeholder="Caixa/gaveta"
                    className="h-11 rounded-xl bg-slate-50 border-slate-100 font-bold dark:border-border dark:bg-muted"
                  />
                  <Input
                    value={purchaseForm.validade}
                    onChange={(event) => setPurchaseForm({ ...purchaseForm, validade: event.target.value })}
                    placeholder="Validade opcional"
                    className="h-11 rounded-xl bg-slate-50 border-slate-100 font-bold dark:border-border dark:bg-muted"
                  />
                  <Input
                    type="number"
                    min={1}
                    value={purchaseForm.quantidade}
                    onChange={(event) => setPurchaseForm({ ...purchaseForm, quantidade: Math.max(1, Number(event.target.value)) })}
                    className="h-11 rounded-xl bg-slate-50 border-slate-100 font-bold dark:border-border dark:bg-muted"
                  />
                  <div className="flex gap-2 md:col-span-2">
                    <Button
                      type="button"
                      onClick={() => submitPurchase(item)}
                      disabled={isCompletingItemId === item.id || !isPurchaseFormReady}
                      className="h-11 rounded-xl font-black"
                    >
                      <Check className="mr-2 h-4 w-4" />
                      Adicionar ao inventário
                    </Button>
                    <Button
                      type="button"
                      variant="outline"
                      onClick={() => setEditingPurchaseId(null)}
                      className="h-11 rounded-xl font-black"
                    >
                      Cancelar
                    </Button>
                  </div>
                </div>
              )}
            </div>
            );
          })}
        </div>
      )}
    </section>
  );
}

interface ZeroStockLocationGroupProps {
  locations: ZeroStockLocation[];
  onNavigateToItem: (nome: string) => void;
}

function ZeroStockLocationGroup({ locations, onNavigateToItem }: ZeroStockLocationGroupProps) {
  return (
    <section className="rounded-[28px] border border-slate-100 bg-white p-5 shadow-sm dark:border-border dark:bg-card">
      <div className="mb-5 flex items-center justify-between gap-4">
        <div className="flex items-center gap-3">
          <div className="flex h-11 w-11 items-center justify-center rounded-2xl border border-sky-100 bg-sky-50 text-sky-600 dark:border-sky-900/60 dark:bg-sky-950/40 dark:text-sky-300">
            <MapPin className="h-5 w-5" />
          </div>
          <div>
            <h3 className="text-lg font-black text-slate-900 dark:text-foreground">Locais zerados</h3>
            <p className="text-xs font-bold uppercase tracking-widest text-slate-400 dark:text-muted-foreground">Controle de posicoes sem saldo</p>
          </div>
        </div>
        <span className="rounded-full bg-slate-50 px-3 py-1 text-xs font-black text-slate-400 dark:bg-muted dark:text-muted-foreground">
          {locations.length}
        </span>
      </div>

      {locations.length === 0 ? (
        <div className="rounded-2xl border border-dashed border-slate-100 p-8 text-center text-sm font-bold text-slate-300 dark:border-border dark:text-muted-foreground">
          Nenhum local zerado.
        </div>
      ) : (
        <div className="grid grid-cols-1 gap-3 md:grid-cols-2">
          {locations.map((location) => (
            <button
              key={location.id}
              type="button"
              onClick={() => onNavigateToItem(location.nome)}
              className="flex w-full items-start justify-between gap-4 rounded-2xl border border-slate-100 bg-slate-50/60 p-4 text-left transition-all hover:border-sky-200 hover:bg-sky-50 dark:border-border dark:bg-muted/50 dark:hover:border-sky-900/60 dark:hover:bg-sky-950/30"
            >
              <div className="min-w-0">
                <p className="truncate text-sm font-black text-slate-800 dark:text-foreground">{formatarTexto(location.nome)}</p>
                <p className="mt-1 truncate text-xs font-bold text-slate-400 dark:text-muted-foreground">
                  {formatarTexto(location.categoria || 'Sem categoria')} - {formatarTexto(location.comodo)}
                </p>
                <p className="mt-2 flex items-center gap-1 truncate text-[11px] font-bold text-slate-400 dark:text-muted-foreground">
                  <Archive className="h-3 w-3 shrink-0" />
                  {[location.armario, location.caixa].filter(Boolean).map(formatarTexto).join(' / ') || 'Local interno nao informado'}
                </p>
              </div>
              <div className="shrink-0 rounded-xl bg-white px-3 py-2 text-xs font-black text-sky-600 shadow-sm dark:bg-card dark:text-sky-300">
                Qtd. 0
              </div>
            </button>
          ))}
        </div>
      )}
    </section>
  );
}

interface ShoppingGroupProps {
  title: string;
  description: string;
  icon: ReactNode;
  tone: 'rose' | 'amber';
  items: ShoppingListItem[];
  onNavigateToItem: (nome: string) => void;
  marketMode: boolean;
  checkedKeys: string[];
  marketQuantities: Record<string, number>;
  onToggleMarketKey: (key: string) => void;
  onChangeMarketQty: (key: string, qty: number) => void;
}

function ShoppingGroup({
  title,
  description,
  icon,
  tone,
  items,
  onNavigateToItem,
  marketMode,
  checkedKeys,
  marketQuantities,
  onToggleMarketKey,
  onChangeMarketQty,
}: ShoppingGroupProps) {
  const toneClasses = tone === 'rose'
    ? 'bg-rose-50 text-rose-600 border-rose-100 dark:border-rose-900/60 dark:bg-rose-950/40 dark:text-rose-300'
    : 'bg-amber-50 text-amber-600 border-amber-100 dark:border-amber-900/60 dark:bg-amber-950/40 dark:text-amber-300';

  return (
    <section className="rounded-[28px] border border-slate-100 bg-white p-5 shadow-sm dark:border-border dark:bg-card">
      <div className="mb-5 flex items-center justify-between gap-4">
        <div className="flex items-center gap-3">
          <div className={`flex h-11 w-11 items-center justify-center rounded-2xl border ${toneClasses}`}>
            {icon}
          </div>
          <div>
            <h3 className="text-lg font-black text-slate-900 dark:text-foreground">{title}</h3>
            <p className="text-xs font-bold uppercase tracking-widest text-slate-400 dark:text-muted-foreground">{description}</p>
          </div>
        </div>
        <span className="rounded-full bg-slate-50 px-3 py-1 text-xs font-black text-slate-400 dark:bg-muted dark:text-muted-foreground">
          {items.length}
        </span>
      </div>

      {items.length === 0 ? (
        <div className="rounded-2xl border border-dashed border-slate-100 p-8 text-center text-sm font-bold text-slate-300 dark:border-border dark:text-muted-foreground">
          Sem itens nesta faixa.
        </div>
      ) : (
        <div className="space-y-3">
          {items.map((item) => {
            const marketKey = `auto:${item.id}`;
            const isChecked = checkedKeys.includes(marketKey);
            const marketQty = marketQuantities[marketKey] ?? 1;
            return (
              <div
                key={item.id}
                className={`flex w-full items-center justify-between gap-4 rounded-2xl border p-4 transition-all ${
                  marketMode && isChecked
                    ? 'border-emerald-200 bg-emerald-50/50 dark:border-emerald-900/60 dark:bg-emerald-950/20'
                    : 'border-slate-100 bg-slate-50/60 hover:border-primary/20 hover:bg-primary/5 dark:border-border dark:bg-muted/50 dark:hover:bg-accent'
                }`}
              >
                <div className="flex min-w-0 flex-1 items-center gap-3">
                  {marketMode && (
                    <button
                      type="button"
                      onClick={() => onToggleMarketKey(marketKey)}
                      aria-label={`Marcar ${item.nome} no carrinho`}
                      className={`flex h-7 w-7 shrink-0 items-center justify-center rounded-xl border-2 transition-colors ${
                        isChecked
                          ? 'border-emerald-600 bg-emerald-600 text-white'
                          : 'border-slate-300 bg-white dark:border-border dark:bg-card'
                      }`}
                    >
                      {isChecked && <Check className="h-4 w-4" />}
                    </button>
                  )}
                  <button
                    type="button"
                    onClick={() => (marketMode ? onToggleMarketKey(marketKey) : onNavigateToItem(item.nome))}
                    className="min-w-0 flex-1 text-left"
                  >
                    <p className={`truncate text-sm font-black text-slate-800 dark:text-foreground ${marketMode && isChecked ? 'line-through opacity-60' : ''}`}>
                      {formatarTexto(item.nome)}
                    </p>
                    <p className="mt-1 truncate text-xs font-bold text-slate-400 dark:text-muted-foreground">
                      {formatarTexto(item.categoria || 'Sem categoria')} - {formatarComodos(item.comodos)}
                    </p>
                    {item.totalRegistros > 1 && (
                      <p className="mt-1 text-[11px] font-black uppercase tracking-widest text-slate-300 dark:text-muted-foreground">
                        Soma de {item.totalRegistros} registros
                      </p>
                    )}
                  </button>
                </div>
                {marketMode ? (
                  <div className="flex shrink-0 items-center gap-1 rounded-xl border border-slate-200 bg-white px-1.5 py-1 dark:border-border dark:bg-card">
                    <button
                      type="button"
                      onClick={() => onChangeMarketQty(marketKey, Math.max(1, marketQty - 1))}
                      className="p-1 text-slate-500 hover:text-slate-900 dark:text-muted-foreground dark:hover:text-foreground"
                    >
                      <Minus className="h-3.5 w-3.5" />
                    </button>
                    <span className="min-w-[20px] text-center text-xs font-black">{marketQty}</span>
                    <button
                      type="button"
                      onClick={() => onChangeMarketQty(marketKey, marketQty + 1)}
                      className="p-1 text-slate-500 hover:text-slate-900 dark:text-muted-foreground dark:hover:text-foreground"
                    >
                      <Plus className="h-3.5 w-3.5" />
                    </button>
                  </div>
                ) : (
                  <div className="shrink-0 rounded-xl bg-white px-3 py-2 text-xs font-black text-slate-500 shadow-sm dark:bg-card dark:text-muted-foreground">
                    Total {item.quantidade}
                  </div>
                )}
              </div>
            );
          })}
        </div>
      )}
    </section>
  );
}

function formatarComodos(comodos: string[]) {
  if (comodos.length === 0) return 'Sem cômodo';
  if (comodos.length <= 2) return comodos.map(formatarTexto).join(', ');
  return `${comodos.slice(0, 2).map(formatarTexto).join(', ')} +${comodos.length - 2}`;
}
