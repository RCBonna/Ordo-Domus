import webpush from "npm:web-push@3.6.7";

interface NotifyInviteBody {
  unidadeId?: string;
  requesterName?: string;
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
  if (!supabaseUrl || !anonKey || !serviceRoleKey) {
    return jsonResponse({ error: "Configuracao Supabase incompleta." }, 500, corsHeaders);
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
  const caller = (await authRes.json()) as { id?: string; email?: string };
  if (!caller.id) {
    return jsonResponse({ error: "Usuario invalido." }, 401, corsHeaders);
  }

  let body: NotifyInviteBody = {};
  try {
    body = (await req.json()) as NotifyInviteBody;
  } catch {
    body = {};
  }

  const adminHeaders = {
    apikey: serviceRoleKey,
    Authorization: `Bearer ${serviceRoleKey}`,
    "Content-Type": "application/json",
  };

  // Verifica no banco se o solicitante realmente tem pedido pendente (evita spoofing)
  const pendingFilter = body.unidadeId
    ? `unidade_id=eq.${encodeURIComponent(body.unidadeId)}&user_id=eq.${encodeURIComponent(caller.id)}&status=eq.pendente`
    : `user_id=eq.${encodeURIComponent(caller.id)}&status=eq.pendente`;

  const pendingRes = await fetch(
    `${supabaseUrl}/rest/v1/membros_unidades?${pendingFilter}&select=unidade_id,nome,unidades(nome)&order=adicionado_em.desc&limit=1`,
    { headers: adminHeaders },
  );
  const pendingRows = (await pendingRes.json()) as Array<{
    unidade_id: string;
    nome?: string | null;
    unidades?: { nome?: string } | null;
  }>;
  const pending = pendingRows[0];
  if (!pending) {
    return jsonResponse({ error: "Nenhuma solicitacao pendente encontrada." }, 404, corsHeaders);
  }

  const unidadeId = pending.unidade_id;
  const unitName = pending.unidades?.nome || "sua unidade";
  const requesterLabel = (body.requesterName || pending.nome || caller.email || "Novo usuário").trim().slice(0, 80);

  // Busca admins aprovados da unidade
  const adminsRes = await fetch(
    `${supabaseUrl}/rest/v1/membros_unidades?unidade_id=eq.${encodeURIComponent(unidadeId)}&status=eq.aprovado&papel=eq.admin&select=user_id`,
    { headers: adminHeaders },
  );
  const adminRows = (await adminsRes.json()) as Array<{ user_id: string }>;
  const adminIds = adminRows.map((r) => r.user_id);

  if (adminIds.length === 0) {
    return jsonResponse({ notified: 0 }, 200, corsHeaders);
  }

  const prefsRes = await fetch(
    `${supabaseUrl}/rest/v1/preferencias_notificacao?unidade_id=eq.${encodeURIComponent(unidadeId)}&select=user_id,alertar_convites,canal_email`,
    { headers: adminHeaders },
  );
  const prefs = (await prefsRes.json()) as Array<{ user_id: string; alertar_convites: boolean; canal_email: boolean }>;
  const prefMap = new Map(prefs.map((p) => [p.user_id, p]));

  const canaisEnviados: string[] = [];
  const title = `Novo pedido de acesso · ${unitName}`;
  const message = `${requesterLabel} pediu acesso à unidade ${unitName}. Abra as configurações para aprovar.`;

  // 1. Web Push para admins que habilitaram alertar_convites
  const vapidPublicKey = Deno.env.get("VAPID_PUBLIC_KEY");
  const vapidPrivateKey = Deno.env.get("VAPID_PRIVATE_KEY");
  const vapidSubject = Deno.env.get("VAPID_SUBJECT") || "mailto:contato@ordodomus.app";

  if (vapidPublicKey && vapidPrivateKey) {
    const subsRes = await fetch(
      `${supabaseUrl}/rest/v1/push_subscriptions?unidade_id=eq.${encodeURIComponent(unidadeId)}&ativo=eq.true&select=id,user_id,endpoint,p256dh,auth`,
      { headers: adminHeaders },
    );
    const allSubs = (await subsRes.json()) as Array<{
      id: string;
      user_id: string;
      endpoint: string;
      p256dh: string;
      auth: string;
    }>;

    const targetSubs = allSubs.filter((s) => {
      if (!adminIds.includes(s.user_id)) return false;
      const pref = prefMap.get(s.user_id);
      return pref ? pref.alertar_convites : true;
    });

    if (targetSubs.length > 0) {
      webpush.setVapidDetails(vapidSubject, vapidPublicKey, vapidPrivateKey);
      let pushCount = 0;
      for (const sub of targetSubs) {
        try {
          await webpush.sendNotification(
            { endpoint: sub.endpoint, keys: { p256dh: sub.p256dh, auth: sub.auth } },
            JSON.stringify({ title, body: message, url: "/" }),
          );
          pushCount += 1;
        } catch (err) {
          const code = (err as { statusCode?: number })?.statusCode;
          if (code === 404 || code === 410) {
            await fetch(`${supabaseUrl}/rest/v1/push_subscriptions?id=eq.${encodeURIComponent(sub.id)}`, {
              method: "PATCH",
              headers: adminHeaders,
              body: JSON.stringify({ ativo: false, atualizado_em: new Date().toISOString() }),
            });
          }
        }
      }
      if (pushCount > 0) canaisEnviados.push("push");
    }
  }

  // 2. Telegram (se vinculado)
  const botToken = Deno.env.get("TELEGRAM_BOT_TOKEN");
  if (botToken) {
    const tgRes = await fetch(
      `${supabaseUrl}/rest/v1/canais_telegram_unidade?unidade_id=eq.${encodeURIComponent(unidadeId)}&select=chat_id`,
      { headers: adminHeaders },
    );
    const tgRows = (await tgRes.json()) as Array<{ chat_id?: string | null }>;
    const chatId = tgRows[0]?.chat_id;
    if (chatId) {
      const sendRes = await fetch(`https://api.telegram.org/bot${botToken}/sendMessage`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          chat_id: chatId,
          text: `🔔 *${title}*\n${message}`,
          parse_mode: "Markdown",
        }),
      });
      if (sendRes.ok) canaisEnviados.push("telegram");
    }
  }

  // 3. E-mail via Resend (se configurado)
  const resendApiKey = Deno.env.get("RESEND_API_KEY");
  const resendFrom = Deno.env.get("RESEND_FROM_EMAIL") || "Ordo Domus <onboarding@resend.dev>";
  if (resendApiKey) {
    const emails: string[] = [];
    for (const uid of adminIds) {
      const pref = prefMap.get(uid);
      if (pref && (!pref.alertar_convites || !pref.canal_email)) continue;
      const uRes = await fetch(`${supabaseUrl}/auth/v1/admin/users/${encodeURIComponent(uid)}`, {
        headers: adminHeaders,
      });
      if (uRes.ok) {
        const uData = (await uRes.json()) as { email?: string };
        if (uData.email) emails.push(uData.email);
      }
    }

    if (emails.length > 0) {
      const emailRes = await fetch("https://api.resend.com/emails", {
        method: "POST",
        headers: { Authorization: `Bearer ${resendApiKey}`, "Content-Type": "application/json" },
        body: JSON.stringify({ from: resendFrom, to: emails, subject: title, text: message }),
      });
      if (emailRes.ok) canaisEnviados.push("email");
    }
  }

  await fetch(`${supabaseUrl}/rest/v1/alert_dispatch_logs`, {
    method: "POST",
    headers: adminHeaders,
    body: JSON.stringify({
      unidade_id: unidadeId,
      tipo: "invite_alert",
      canais_enviados: canaisEnviados,
      resumo: message,
    }),
  });

  return jsonResponse({ canaisEnviados }, 200, corsHeaders);
});
