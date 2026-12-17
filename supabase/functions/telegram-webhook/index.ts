interface TelegramChat {
  id: number;
  title?: string;
  type?: string;
}

interface TelegramUpdate {
  message?: {
    text?: string;
    chat?: TelegramChat;
  };
  my_chat_member?: {
    chat?: TelegramChat;
  };
}

function extractLinkCode(text: string | undefined): string | null {
  if (!text) return null;
  const match = text.match(/OD-[A-Z0-9]{6}/i);
  return match ? match[0].toUpperCase() : null;
}

function timingSafeEqual(a: string, b: string): boolean {
  const enc = new TextEncoder();
  const aBytes = enc.encode(a);
  const bBytes = enc.encode(b);
  if (aBytes.length !== bBytes.length) return false;
  let diff = 0;
  for (let i = 0; i < aBytes.length; i++) {
    diff |= aBytes[i] ^ bBytes[i];
  }
  return diff === 0;
}

Deno.serve(async (req: Request) => {
  if (req.method !== "POST") {
    return new Response("Method Not Allowed", { status: 405 });
  }

  const webhookSecret = Deno.env.get("TELEGRAM_WEBHOOK_SECRET");
  if (!webhookSecret) {
    return new Response("Webhook secret not configured", { status: 503 });
  }
  const incoming = req.headers.get("x-telegram-bot-api-secret-token") ?? "";
  if (!timingSafeEqual(incoming, webhookSecret)) {
    return new Response("Unauthorized", { status: 401 });
  }

  const supabaseUrl = Deno.env.get("SUPABASE_URL");
  const serviceRoleKey = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY");
  const botToken = Deno.env.get("TELEGRAM_BOT_TOKEN");

  if (!supabaseUrl || !serviceRoleKey || !botToken) {
    return new Response("OK", { status: 200 });
  }

  let update: TelegramUpdate;
  try {
    update = (await req.json()) as TelegramUpdate;
  } catch {
    return new Response("OK", { status: 200 });
  }

  const chat = update.message?.chat || update.my_chat_member?.chat;
  const code = extractLinkCode(update.message?.text);
  if (!chat || !code) {
    return new Response("OK", { status: 200 });
  }

  const adminHeaders = {
    apikey: serviceRoleKey,
    Authorization: `Bearer ${serviceRoleKey}`,
    "Content-Type": "application/json",
  };

  const lookupRes = await fetch(
    `${supabaseUrl}/rest/v1/canais_telegram_unidade?codigo_vinculo=eq.${encodeURIComponent(code)}&select=unidade_id,unidades(nome)`,
    { headers: adminHeaders },
  );
  const matches = (await lookupRes.json()) as Array<{
    unidade_id: string;
    unidades?: { nome?: string } | null;
  }>;

  const target = matches[0];
  if (!target) {
    return new Response("OK", { status: 200 });
  }

  const chatTitle = chat.title?.trim() || "Grupo da Família";
  await fetch(
    `${supabaseUrl}/rest/v1/canais_telegram_unidade?unidade_id=eq.${encodeURIComponent(target.unidade_id)}`,
    {
      method: "PATCH",
      headers: adminHeaders,
      body: JSON.stringify({
        chat_id: String(chat.id),
        chat_titulo: chatTitle,
        codigo_vinculo: null,
        vinculado_em: new Date().toISOString(),
        atualizado_em: new Date().toISOString(),
      }),
    },
  );

  const unitName = target.unidades?.nome || "sua unidade";
  await fetch(`https://api.telegram.org/bot${botToken}/sendMessage`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({
      chat_id: chat.id,
      text: `✅ Grupo vinculado ao Ordo Domus (${unitName})!\nPor aqui enviarei a lista de compras e alertas da casa.`,
    }),
  });

  return new Response("OK", { status: 200 });
});
