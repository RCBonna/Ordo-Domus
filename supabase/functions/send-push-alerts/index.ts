import webpush from "npm:web-push@3.6.7";

type AlertType = "test" | "expiry" | "shopping" | "invite";

interface PushRequestBody {
  unidadeId?: string;
  action?: AlertType;
  title?: string;
  body?: string;
  url?: string;
}

interface SubscriptionRow {
  id: string;
  user_id: string;
  endpoint: string;
  p256dh: string;
  auth: string;
}

interface PreferenceRow {
  user_id: string;
  alertar_validade: boolean;
  alertar_estoque_baixo: boolean;
  alertar_convites: boolean;
}

const DEFAULT_ALLOWED_ORIGINS = [
  "http://localhost:5173",
  "http://127.0.0.1:5173",
  "https://ordo-domus.vercel.app",
];

function getAllowedOrigins(): Set<string> {
  const raw = Deno.env.get("ALLOWED_ORIGINS");
  if (!raw) return new Set(DEFAULT_ALLOWED_ORIGINS);
  return new Set(
    raw.split(",").map((item) => item.trim()).filter(Boolean),
  );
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
  const vapidPublicKey = Deno.env.get("VAPID_PUBLIC_KEY");
  const vapidPrivateKey = Deno.env.get("VAPID_PRIVATE_KEY");
  const vapidSubject = Deno.env.get("VAPID_SUBJECT") || "mailto:contato@ordodomus.app";

  if (!supabaseUrl || !anonKey || !serviceRoleKey || !vapidPublicKey || !vapidPrivateKey) {
    return jsonResponse({ error: "Configuracao de Web Push incompleta no servidor." }, 500, corsHeaders);
  }

  const authorization = req.headers.get("authorization");
  if (!authorization) {
    return jsonResponse({ error: "Sessao ausente." }, 401, corsHeaders);
  }

  const authResponse = await fetch(`${supabaseUrl}/auth/v1/user`, {
    headers: { apikey: anonKey, authorization },
  });
  if (!authResponse.ok) {
    return jsonResponse({ error: "Usuario nao autenticado." }, 401, corsHeaders);
  }
  const userData = (await authResponse.json()) as { id?: string };
  if (!userData.id) {
    return jsonResponse({ error: "Usuario invalido." }, 401, corsHeaders);
  }

  let body: PushRequestBody;
  try {
    body = (await req.json()) as PushRequestBody;
  } catch {
    return jsonResponse({ error: "JSON invalido." }, 400, corsHeaders);
  }

  const unidadeId = body.unidadeId?.trim();
  const action: AlertType = body.action || "test";
  if (!unidadeId) {
    return jsonResponse({ error: "unidadeId obrigatorio." }, 400, corsHeaders);
  }

  const adminHeaders = {
    apikey: serviceRoleKey,
    Authorization: `Bearer ${serviceRoleKey}`,
    "Content-Type": "application/json",
  };

  // Verifica vinculo aprovado na unidade
  const memberRes = await fetch(
    `${supabaseUrl}/rest/v1/membros_unidades?unidade_id=eq.${encodeURIComponent(unidadeId)}&user_id=eq.${encodeURIComponent(userData.id)}&status=eq.aprovado&select=papel`,
    { headers: adminHeaders },
  );
  const members = (await memberRes.json()) as Array<{ papel: string }>;
  const member = members[0];
  if (!member) {
    return jsonResponse({ error: "Acesso negado para esta unidade." }, 403, corsHeaders);
  }

  if (action !== "test" && member.papel !== "admin") {
    return jsonResponse({ error: "Apenas administradores podem disparar alertas para a unidade." }, 403, corsHeaders);
  }

  const subsUrl = action === "test"
    ? `${supabaseUrl}/rest/v1/push_subscriptions?unidade_id=eq.${encodeURIComponent(unidadeId)}&user_id=eq.${encodeURIComponent(userData.id)}&ativo=eq.true&select=id,user_id,endpoint,p256dh,auth`
    : `${supabaseUrl}/rest/v1/push_subscriptions?unidade_id=eq.${encodeURIComponent(unidadeId)}&ativo=eq.true&select=id,user_id,endpoint,p256dh,auth`;

  const subsRes = await fetch(subsUrl, { headers: adminHeaders });
  let subscriptions = (await subsRes.json()) as SubscriptionRow[];

  if (action !== "test" && subscriptions.length > 0) {
    const prefsRes = await fetch(
      `${supabaseUrl}/rest/v1/preferencias_notificacao?unidade_id=eq.${encodeURIComponent(unidadeId)}&select=user_id,alertar_validade,alertar_estoque_baixo,alertar_convites`,
      { headers: adminHeaders },
    );
    const prefs = (await prefsRes.json()) as PreferenceRow[];
    const prefMap = new Map(prefs.map((p) => [p.user_id, p]));

    subscriptions = subscriptions.filter((sub) => {
      const pref = prefMap.get(sub.user_id);
      if (!pref) return true; // default opt-in quando assinou push
      if (action === "expiry") return pref.alertar_validade;
      if (action === "shopping") return pref.alertar_estoque_baixo;
      if (action === "invite") return pref.alertar_convites;
      return true;
    });
  }

  webpush.setVapidDetails(vapidSubject, vapidPublicKey, vapidPrivateKey);

  const notificationPayload = JSON.stringify({
    title: (body.title || "Ordo Domus").slice(0, 80),
    body: (body.body || "Notificação de teste ativada com sucesso no seu dispositivo.").slice(0, 220),
    url: body.url || "/",
  });

  let sent = 0;
  let deactivated = 0;

  for (const sub of subscriptions) {
    try {
      await webpush.sendNotification(
        {
          endpoint: sub.endpoint,
          keys: { p256dh: sub.p256dh, auth: sub.auth },
        },
        notificationPayload,
      );
      sent += 1;
    } catch (err) {
      const statusCode = (err as { statusCode?: number })?.statusCode;
      if (statusCode === 404 || statusCode === 410) {
        await fetch(`${supabaseUrl}/rest/v1/push_subscriptions?id=eq.${encodeURIComponent(sub.id)}`, {
          method: "PATCH",
          headers: adminHeaders,
          body: JSON.stringify({ ativo: false, atualizado_em: new Date().toISOString() }),
        });
        deactivated += 1;
      }
    }
  }

  return jsonResponse({ sent, deactivated, totalTargets: subscriptions.length }, 200, corsHeaders);
});
