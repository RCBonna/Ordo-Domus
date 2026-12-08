interface SendUnitInviteBody {
  unidadeId?: string;
  nomeConvidado?: string;
  emailConvidado?: string;
  appUrl?: string;
}

const DEFAULT_APP_URL = "https://www.scientiam.app.br/";

const DEFAULT_ALLOWED_ORIGINS = [
  "http://localhost:5173",
  "http://127.0.0.1:5173",
  "http://localhost:3000",
  "http://127.0.0.1:3000",
  "https://ordo-domus.vercel.app",
  "https://www.scientiam.app.br",
  "https://scientiam.app.br",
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

function buildInviteUrl(rawAppUrl: string | undefined, inviteCode: string): string {
  const candidate = (rawAppUrl || "").trim() || DEFAULT_APP_URL;
  const normalized = /^https?:\/\//i.test(candidate) ? candidate : `https://${candidate}`;
  const parsed = new URL(normalized);
  parsed.searchParams.set("convite", inviteCode);
  return parsed.toString();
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

  let body: SendUnitInviteBody;
  try {
    body = (await req.json()) as SendUnitInviteBody;
  } catch {
    return jsonResponse({ error: "JSON invalido." }, 400, corsHeaders);
  }

  const unidadeId = body.unidadeId?.trim();
  const nomeConvidado = body.nomeConvidado?.trim();
  const emailConvidado = body.emailConvidado?.trim().toLowerCase();

  if (!unidadeId || !nomeConvidado || !emailConvidado) {
    return jsonResponse({ error: "Informe unidade, nome e e-mail do convidado." }, 400, corsHeaders);
  }
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(emailConvidado)) {
    return jsonResponse({ error: "E-mail do convidado invalido." }, 400, corsHeaders);
  }

  const serviceHeaders = {
    apikey: serviceRoleKey,
    Authorization: `Bearer ${serviceRoleKey}`,
  };

  // Verifica se o chamador e admin aprovado da unidade
  const memberRes = await fetch(
    `${supabaseUrl}/rest/v1/membros_unidades?unidade_id=eq.${encodeURIComponent(unidadeId)}&user_id=eq.${encodeURIComponent(caller.id)}&status=eq.aprovado&papel=eq.admin&select=user_id`,
    { headers: serviceHeaders },
  );
  if (!memberRes.ok) {
    return jsonResponse({ error: "Falha ao validar permissao na unidade." }, 500, corsHeaders);
  }
  const memberRows = (await memberRes.json()) as Array<{ user_id: string }>;
  if (memberRows.length === 0) {
    return jsonResponse({ error: "Apenas administradores aprovados podem enviar convites." }, 403, corsHeaders);
  }

  // Busca dados da unidade e codigo_convite
  const unitRes = await fetch(
    `${supabaseUrl}/rest/v1/unidades?id=eq.${encodeURIComponent(unidadeId)}&select=id,nome,codigo_convite`,
    { headers: serviceHeaders },
  );
  if (!unitRes.ok) {
    return jsonResponse({ error: "Falha ao carregar dados da unidade." }, 500, corsHeaders);
  }
  const units = (await unitRes.json()) as Array<{ id: string; nome: string; codigo_convite?: string | null }>;
  const unit = units[0];
  if (!unit) {
    return jsonResponse({ error: "Unidade nao encontrada." }, 404, corsHeaders);
  }

  const codigoConvite = unit.codigo_convite?.trim() || unit.id;
  let inviteUrl: string;
  try {
    inviteUrl = buildInviteUrl(body.appUrl, codigoConvite);
  } catch {
    return jsonResponse({ error: "Link do sistema invalido. Use uma URL como https://www.scientiam.app.br/" }, 400, corsHeaders);
  }

  if (!resendApiKey) {
    return jsonResponse(
      {
        error: "RESEND_API_KEY nao configurada no servidor Supabase.",
        code: "RESEND_NOT_CONFIGURED",
        inviteUrl,
      },
      400,
      corsHeaders,
    );
  }

  const unidadeNome = unit.nome?.trim() || "Unidade";
  const subject = `Convite para acessar ${unidadeNome} no Ordo Domus`;
  const textBody = [
    `Olá, ${nomeConvidado}!`,
    "",
    `Você foi convidado(a) para acessar a unidade "${unidadeNome}" no Ordo Domus.`,
    "",
    `1. Acesse o link abaixo e selecione primeiro a opção "Criar Conta" para cadastrar seu e-mail e criar uma senha (se você já tiver conta, use "Entrar"):`,
    inviteUrl,
    "",
    `2. Na tela seguinte, informe seu nome e clique em "Solicitar Acesso" (o código de convite já será preenchido automaticamente):`,
    codigoConvite,
    "",
    `3. Após enviar a solicitação, aguarde a autorização do Administrador da unidade.`,
  ].join("\n");

  const html = `
    <div style="font-family:Inter,system-ui,-apple-system,sans-serif;max-width:560px;margin:0 auto;padding:24px;color:#0f172a;background:#ffffff;border:1px solid #e2e8f0;border-radius:16px">
      <h2 style="margin:0 0 8px 0;font-size:20px;color:#0f172a">Convite para o Ordo Domus</h2>
      <p style="margin:0 0 16px 0;font-size:14px;color:#475569">
        Olá, <strong>${escapeHtml(nomeConvidado)}</strong>! Você foi convidado(a) para acessar a unidade <strong>${escapeHtml(unidadeNome)}</strong>.
      </p>
      <div style="margin:24px 0">
        <a href="${escapeHtml(inviteUrl)}" style="display:inline-block;background:#0f172a;color:#ffffff;text-decoration:none;font-weight:700;font-size:14px;padding:12px 20px;border-radius:10px">
          Acessar Ordo Domus
        </a>
      </div>
      <div style="background:#f8fafc;border:1px solid #e2e8f0;border-radius:12px;padding:14px;margin:0 0 16px 0">
        <p style="margin:0 0 6px 0;font-size:12px;color:#64748b;font-weight:700;text-transform:uppercase">Código de Convite</p>
        <p style="margin:0;font-family:monospace;font-size:13px;color:#0f172a;word-break:break-all">${escapeHtml(codigoConvite)}</p>
      </div>
      <div style="font-size:13px;color:#334155;line-height:1.6;margin:0 0 14px 0">
        <p style="margin:0 0 6px 0;font-weight:700;color:#0f172a">Como acessar:</p>
        <ol style="margin:0;padding-left:18px">
          <li>Clique em <strong>Acessar Ordo Domus</strong> e, na opção <strong>"Criar Conta"</strong> (já selecionada no link), cadastre seu e-mail e crie uma senha. <em>(Se já tiver cadastro, clique em "Entrar").</em></li>
          <li>Na tela seguinte, informe seu nome e clique em <strong>"Solicitar Acesso"</strong> — o código acima já virá preenchido automaticamente.</li>
          <li>Aguarde a autorização do Administrador da unidade para começar a usar.</li>
        </ol>
      </div>
      <p style="margin:0;font-size:11px;color:#94a3b8;word-break:break-all">
        Link direto: ${escapeHtml(inviteUrl)}
      </p>
    </div>
  `;

  const resendRes = await fetch("https://api.resend.com/emails", {
    method: "POST",
    headers: {
      Authorization: `Bearer ${resendApiKey}`,
      "Content-Type": "application/json",
    },
    body: JSON.stringify({
      from: resendFrom,
      to: [emailConvidado],
      subject,
      html,
      text: textBody,
    }),
  });

  if (!resendRes.ok) {
    const errText = await resendRes.text();
    return jsonResponse(
      { error: "Falha ao enviar e-mail via Resend.", detail: errText.slice(0, 300) },
      502,
      corsHeaders,
    );
  }

  return jsonResponse({ ok: true, inviteUrl }, 200, corsHeaders);
});
