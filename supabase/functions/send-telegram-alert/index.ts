interface TelegramAlertBody {
  unidadeId?: string;
  text?: string;
}

const DEFAULT_ALLOWED_ORIGINS = [
  "http://localhost:5173",
  "http://127.0.0.1:5173",
  "https://ordo-domus.vercel.app",
];

function getAllowedOrigins(): Set<string> {
  const raw = Deno.env.get("ALLOWED_ORIGINS");
  if (!raw) return new Set(DEFAULT_ALLOWED_ORIGINS);
  return new Set(raw.split(",").map((item) => item.trim()).filter(Boolean));
}

function buildCorsHeaders(origin: string | null): Record<string, string> {
  const allowed = getAllowedOrigins();
  const isAllowed = origin !== null && allowed.has(origin);
  return {
    ...(isAllowed ? { "Access-Control-Allow-Origin": origin } : {}),
    "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type",
    "Access-Control-Allow-Methods": "POST, OPTIONS",
    "Vary": "Origin",
  };
}

function jsonResponse(body: unknown, status: number, corsHeaders: Record<string, string>) {
  return new Response(JSON.stringify(body), {
    status,
    headers: { ...corsHeaders, "Content-Type": "application/json" },
  });
}

Deno.serve(async (req: Request) => {
  const corsHeaders = buildCorsHeaders(req.headers.get("origin"));

  if (req.method === "OPTIONS") {
    return new Response("ok", { headers: corsHeaders });
  }
  if (req.method !== "POST") {
    return jsonResponse({ error: "Metodo nao permitido." }, 405, corsHeaders);
  }

  const supabaseUrl = Deno.env.get("SUPABASE_URL");
  const anonKey = Deno.env.get("SUPABASE_ANON_KEY");
  const serviceRoleKey = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY");
  const botToken = Deno.env.get("TELEGRAM_BOT_TOKEN");

  if (!supabaseUrl || !anonKey || !serviceRoleKey) {
    return jsonResponse({ error: "Configuracao Supabase incompleta." }, 500, corsHeaders);
  }
  if (!botToken) {
    return jsonResponse({ error: "TELEGRAM_BOT_TOKEN nao configurado no servidor." }, 400, corsHeaders);
  }

  const authorization = req.headers.get("authorization");
  if (!authorization) {
    return jsonResponse({ error: "Sessao ausente." }, 401, corsHeaders);
  }

  const authRes = await fetch(`${supabaseUrl}/auth/v1/user`, {
    headers: { apikey: anonKey, authorization },
  });
  if (!authRes.ok) {
    return jsonResponse({ error: "Usuario nao autenticado." }, 401, corsHeaders);
  }
  const user = (await authRes.json()) as { id?: string };
  if (!user.id) {
    return jsonResponse({ error: "Usuario invalido." }, 401, corsHeaders);
  }

  let body: TelegramAlertBody;
  try {
    body = (await req.json()) as TelegramAlertBody;
  } catch {
    return jsonResponse({ error: "JSON invalido." }, 400, corsHeaders);
  }

  const unidadeId = body.unidadeId?.trim();
  const text = body.text?.trim();
  if (!unidadeId || !text) {
    return jsonResponse({ error: "unidadeId e text sao obrigatorios." }, 400, corsHeaders);
  }

  const adminHeaders = {
    apikey: serviceRoleKey,
    Authorization: `Bearer ${serviceRoleKey}`,
    "Content-Type": "application/json",
  };

  const memberRes = await fetch(
    `${supabaseUrl}/rest/v1/membros_unidades?unidade_id=eq.${encodeURIComponent(unidadeId)}&user_id=eq.${encodeURIComponent(user.id)}&status=eq.aprovado&papel=eq.admin&select=papel`,
    { headers: adminHeaders },
  );
  const members = (await memberRes.json()) as Array<{ papel: string }>;
  if (!members[0]) {
    return jsonResponse({ error: "Apenas administradores aprovados podem enviar para o grupo." }, 403, corsHeaders);
  }

  const channelRes = await fetch(
    `${supabaseUrl}/rest/v1/canais_telegram_unidade?unidade_id=eq.${encodeURIComponent(unidadeId)}&select=chat_id,chat_titulo`,
    { headers: adminHeaders },
  );
  const channels = (await channelRes.json()) as Array<{ chat_id?: string | null; chat_titulo?: string | null }>;
  const chatId = channels[0]?.chat_id;

  if (!chatId) {
    return jsonResponse({ error: "Nenhum grupo do Telegram vinculado a esta unidade." }, 400, corsHeaders);
  }

  const tgRes = await fetch(`https://api.telegram.org/bot${botToken}/sendMessage`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({
      chat_id: chatId,
      text: text.slice(0, 4000),
      parse_mode: "Markdown",
    }),
  });

  if (!tgRes.ok) {
    const errText = await tgRes.text();
    return jsonResponse({ error: `Falha ao enviar para o Telegram: ${errText.slice(0, 180)}` }, 502, corsHeaders);
  }

  return jsonResponse({ sent: true, chatTitulo: channels[0]?.chat_titulo || "Grupo" }, 200, corsHeaders);
});
