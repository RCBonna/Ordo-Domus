interface EmailDigestBody {
  unidadeId?: string;
  subject?: string;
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

function escapeHtml(value: string): string {
  return value
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;")
    .replaceAll('"', "&quot;");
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
  const resendApiKey = Deno.env.get("RESEND_API_KEY");
  const resendFrom = Deno.env.get("RESEND_FROM_EMAIL") || "Ordo Domus <onboarding@resend.dev>";

  if (!supabaseUrl || !anonKey || !serviceRoleKey) {
    return jsonResponse({ error: "Configuracao Supabase incompleta." }, 500, corsHeaders);
  }
  if (!resendApiKey) {
    return jsonResponse({ error: "RESEND_API_KEY nao configurada no servidor." }, 400, corsHeaders);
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
  const caller = (await authRes.json()) as { id?: string };
  if (!caller.id) {
    return jsonResponse({ error: "Usuario invalido." }, 401, corsHeaders);
  }

  let body: EmailDigestBody;
  try {
    body = (await req.json()) as EmailDigestBody;
  } catch {
    return jsonResponse({ error: "JSON invalido." }, 400, corsHeaders);
  }

  const unidadeId = body.unidadeId?.trim();
  const subject = (body.subject || "Resumo Ordo Domus").trim().slice(0, 140);
  const text = (body.text || "").trim().slice(0, 8000);
  if (!unidadeId || !text) {
    return jsonResponse({ error: "unidadeId e text sao obrigatorios." }, 400, corsHeaders);
  }

  const adminHeaders = {
    apikey: serviceRoleKey,
    Authorization: `Bearer ${serviceRoleKey}`,
    "Content-Type": "application/json",
  };

  const membersRes = await fetch(
    `${supabaseUrl}/rest/v1/membros_unidades?unidade_id=eq.${encodeURIComponent(unidadeId)}&status=eq.aprovado&select=user_id,papel`,
    { headers: adminHeaders },
  );
  const members = (await membersRes.json()) as Array<{ user_id: string; papel: string }>;
  const callerMember = members.find((m) => m.user_id === caller.id);
  if (!callerMember || callerMember.papel !== "admin") {
    return jsonResponse({ error: "Apenas administradores aprovados podem enviar resumos por e-mail." }, 403, corsHeaders);
  }

  const prefsRes = await fetch(
    `${supabaseUrl}/rest/v1/preferencias_notificacao?unidade_id=eq.${encodeURIComponent(unidadeId)}&select=user_id,canal_email`,
    { headers: adminHeaders },
  );
  const prefs = (await prefsRes.json()) as Array<{ user_id: string; canal_email: boolean }>;
  const prefMap = new Map(prefs.map((p) => [p.user_id, p.canal_email]));

  const targetUserIds = members
    .filter((m) => prefMap.get(m.user_id) ?? true)
    .map((m) => m.user_id);

  const emails: string[] = [];
  for (const uid of targetUserIds) {
    const uRes = await fetch(`${supabaseUrl}/auth/v1/admin/users/${encodeURIComponent(uid)}`, {
      headers: adminHeaders,
    });
    if (uRes.ok) {
      const uData = (await uRes.json()) as { email?: string };
      if (uData.email) emails.push(uData.email);
    }
  }

  if (emails.length === 0) {
    return jsonResponse({ error: "Nenhum destinatário com e-mail habilitado." }, 400, corsHeaders);
  }

  const html = `
    <div style="font-family:system-ui,-apple-system,sans-serif;max-width:560px;margin:0 auto;padding:24px;background:#f8fafc;color:#0f172a;border-radius:16px;">
      <h2 style="margin:0 0 12px;font-size:18px;">${escapeHtml(subject)}</h2>
      <pre style="white-space:pre-wrap;font-family:inherit;font-size:14px;line-height:1.6;background:#ffffff;padding:16px;border-radius:12px;border:1px solid #e2e8f0;">${escapeHtml(text)}</pre>
      <p style="margin:16px 0 0;font-size:12px;color:#64748b;">Enviado automaticamente pelo Ordo Domus.</p>
    </div>
  `.trim();

  const resendRes = await fetch("https://api.resend.com/emails", {
    method: "POST",
    headers: {
      Authorization: `Bearer ${resendApiKey}`,
      "Content-Type": "application/json",
    },
    body: JSON.stringify({
      from: resendFrom,
      to: emails,
      subject,
      text,
      html,
    }),
  });

  if (!resendRes.ok) {
    const errText = await resendRes.text();
    return jsonResponse({ error: `Falha ao enviar via Resend: ${errText.slice(0, 180)}` }, 502, corsHeaders);
  }

  return jsonResponse({ sent: emails.length }, 200, corsHeaders);
});
