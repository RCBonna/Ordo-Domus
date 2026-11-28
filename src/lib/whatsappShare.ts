import type { ManualShoppingItem, ShoppingListItem } from '../types/domain';

interface BuildShoppingListWhatsAppTextParams {
  unitName?: string;
  missingItems: ShoppingListItem[];
  lowItems: ShoppingListItem[];
  manualItems: ManualShoppingItem[];
}

export function buildShoppingListWhatsAppText({
  unitName,
  missingItems,
  lowItems,
  manualItems,
}: BuildShoppingListWhatsAppTextParams): string {
  const header = unitName?.trim()
    ? `🛒 *Lista de Compras — ${unitName.trim()}*`
    : '🛒 *Lista de Compras*';

  const sections: string[] = [header];

  if (missingItems.length > 0) {
    sections.push(
      [
        '*Faltando:*',
        ...missingItems.map((item) => `• ${item.nome} (estoque: ${item.quantidade})`),
      ].join('\n'),
    );
  }

  if (lowItems.length > 0) {
    sections.push(
      [
        '*Estoque baixo:*',
        ...lowItems.map((item) => `• ${item.nome} (estoque: ${item.quantidade})`),
      ].join('\n'),
    );
  }

  if (manualItems.length > 0) {
    sections.push(
      [
        '*Itens manuais:*',
        ...manualItems.map((item) => {
          const obs = item.observacao?.trim() ? ` — ${item.observacao.trim()}` : '';
          return `• ${item.nome} (${item.quantidade}x)${obs}`;
        }),
      ].join('\n'),
    );
  }

  if (sections.length === 1) {
    sections.push('Nenhum item pendente para compra no momento.');
  }

  return sections.join('\n\n');
}

export function buildWhatsAppShareUrl(message: string): string {
  return `https://wa.me/?text=${encodeURIComponent(message)}`;
}
