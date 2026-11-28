import webpush from "npm:web-push@3.6.7";

interface UnitRow {
  id: string;
  nome: string;
}

interface InventoryAlertItem {
  nome: string;
  comodo: string | null;
  quantidade: number;
  validade_date: string | null;
}

interface ManualShoppingRow {
  nome: string;
  quantidade: number;
}

function getTodayIso(): string {
  return new Date().toISOString().slice(0, 10);
}

function addDaysIso(days: number): string {
  const d = new Date();
  d.setUTCDate(d.getUTCDate() + days);
  return d.toISOString().slice(0, 10);
}

Deno.serve(async (req: Request) => {
  if (req.method !== "POST") {
    return new Response(JSON.stringify({ error: "Metodo nao permitido." }), {
      status: 405,
      headers: { "Content-Type": "application/json" },
    });
  }

  const supabaseUrl = Deno.env.get("SUPABASE_URL");
  const serviceRoleKey = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY");
  const cronSecret = Deno.env.get("CRON_SECRET");

  if (!supabaseUrl || !serviceRoleKey) {
    return new Response(JSON.stringify({ error: "Configuracao Supabase incompleta." }), {
      status: 500,
      headers: { "Content-Type": "application/json" },
    });
  }

  const incomingSecret = req.headers.get("x-cron-secret");
  const authHeader = req.headers.get("authorization");
  const isServiceRole = authHeader === `Bearer ${serviceRoleKey}`;
  const isCronAuthorized = Boolean(cronSecret) && incomingSecret === cronSecret;

  if (!isServiceRole && !isCronAuthorized) {
    return new Response(JSON.stringify({ error: "Nao autorizado." }), {
      status: 401,
      headers: { "Content-Type": "application/json" },
    });
  }

  const adminHeaders = {
    apikey: serviceRoleKey,
    Authorization: `Bearer ${serviceRoleKey}`,
    "Content-Type": "application/json",
  };

  const today = getTodayIso();
  const limitDate = addDaysIso(7);

  const unitsRes = await fetch(`${supabaseUrl}/rest/v1/unidades?select=id,nome`, {
    headers: adminHeaders,
  });
  const units = (await unitsRes.json()) as UnitRow[];

  const vapidPublicKey = Deno.env.get("VAPID_PUBLIC_KEY");
  const vapidPrivateKey = Deno.env.get("VAPID_PRIVATE_KEY");
  const vapidSubject = Deno.env.get("VAPID_SUBJECT") || "mailto:contato@ordodomus.app";
  const botToken = Deno.env.get("TELEGRAM_BOT_TOKEN");
  const resendApiKey = Deno.env.get("RESEND_API_KEY");
  const resendFrom = Deno.env.get("RESEND_FROM_EMAIL") || "Ordo Domus <onboarding@resend.dev>";

  if (vapidPublicKey && vapidPrivateKey) {
    webpush.setVapidDetails(vapidSubject, vapidPublicKey, vapidPrivateKey);
  }

  let processedUnits = 0;
  let dispatchedUnits = 0;

  for (const unit of units) {
    processedUnits += 1;

    // Deduplicacao diaria
    const existingLogRes = await fetch(
      `${supabaseUrl}/rest/v1/alert_dispatch_logs?unidade_id=eq.${encodeURIComponent(unit.id)}&tipo=eq.daily_digest&referencia_data=eq.${today}&select=id`,
      { headers: adminHeaders },
    );
    const existingLogs = (await existingLogRes.json()) as Array<{ id: string }>;
    if (existingLogs.length > 0) continue;

    // Itens vencidos/vencendo em 7 dias ou com estoque <= 1
    const [expRes, lowRes, manualRes] = await Promise.all([
      fetch(
        `${supabaseUrl}/rest/v1/itens_inventario?unidade_id=eq.${encodeURIComponent(unit.id)}&deletado_em=is.null&validade_date=not.is.null&validade_date=lte.${limitDate}&select=nome,comodo,quantidade,validade_date&limit=15`,
        { headers: adminHeaders },
      ),
      fetch(
        `${supabaseUrl}/rest/v1/itens_inventario?unidade_id=eq.${encodeURIComponent(unit.id)}&deletado_em=is.null&quantidade=lte.1&select=nome,comodo,quantidade,validade_date&limit=15`,
        { headers: adminHeaders },
      ),
      fetch(
        `${supabaseUrl}/rest/v1/lista_compras?unidade_id=eq.${encodeURIComponent(unit.id)}&status=eq.pendente&select=nome,quantidade&limit=15`,
        { headers: adminHeaders },
      ),
    ]);

    const expItems = (await expRes.json()) as InventoryAlertItem[];
    const lowItems = (await lowRes.json()) as InventoryAlertItem[];
    const manualItems = (await manualRes.json()) as ManualShoppingRow[];

    if (expItems.length === 0 && lowItems.length === 0 && manualItems.length === 0) {
      continue;
    }

    const sections: string[] = [`🏠 *Resumo Diário — ${unit.nome}*`];
    if (expItems.length > 0) {
      sections.push(
        `*Validade (próximos 7 dias / vencidos):*\n` +
          expItems.map((i) => `• ${i.nome} (${i.validade_date})`).join("\n"),
      );
    }
    if (lowItems.length > 0 || manualItems.length > 0) {
      const lines = [
        ...lowItems.map((i) => `• ${i.nome} (estoque: ${i.quantidade})`),
        ...manualItems.map((m) => `• ${m.nome} (${m.quantidade}x)`),
      ];
      sections.push(`*Para comprar / repor:*\n${lines.join("\n")}`);
    }

    const fullMessage = sections.join("\n\n");
    const shortPushBody = [
      expItems.length > 0 ? `${expItems.length} vencendo/vencidos` : null,
      lowItems.length + manualItems.length > 0
        ? `${lowItems.length + manualItems.length} para comprar`
        : null,
    ]
      .filter(Boolean)
      .join(" · ");

    const [prefsRes, membersRes] = await Promise.all([
      fetch(
        `${supabaseUrl}/rest/v1/preferencias_notificacao?unidade_id=eq.${encodeURIComponent(unit.id)}&select=user_id,alertar_validade,alertar_estoque_baixo,canal_email,canal_telegram`,
        { headers: adminHeaders },
      ),
      fetch(
        `${supabaseUrl}/rest/v1/membros_unidades?unidade_id=eq.${encodeURIComponent(unit.id)}&status=eq.aprovado&select=user_id`,
        { headers: adminHeaders },
      ),
    ]);

    const prefs = (await prefsRes.json()) as Array<{
      user_id: string;
      alertar_validade: boolean;
      alertar_estoque_baixo: boolean;
      canal_email: boolean;
      canal_telegram: boolean;
    }>;
    const prefMap = new Map(prefs.map((p) => [p.user_id, p]));
    const memberIds = ((await membersRes.json()) as Array<{ user_id: string }>).map((m) => m.user_id);

    const canaisEnviados: string[] = [];

    // 1. Telegram
    if (botToken) {
      const tgRes = await fetch(
        `${supabaseUrl}/rest/v1/canais_telegram_unidade?unidade_id=eq.${encodeURIComponent(unit.id)}&select=chat_id`,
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
            text: fullMessage.slice(0, 4000),
            parse_mode: "Markdown",
          }),
        });
        if (sendRes.ok) canaisEnviados.push("telegram");
      }
    }

    // 2. Web Push
    if (vapidPublicKey && vapidPrivateKey) {
      const subsRes = await fetch(
        `${supabaseUrl}/rest/v1/push_subscriptions?unidade_id=eq.${encodeURIComponent(unit.id)}&ativo=eq.true&select=id,user_id,endpoint,p256dh,auth`,
        { headers: adminHeaders },
      );
      const subs = (await subsRes.json()) as Array<{
        id: string;
        user_id: string;
        endpoint: string;
        p256dh: string;
        auth: string;
      }>;

      let sentPush = 0;
      for (const sub of subs) {
        const pref = prefMap.get(sub.user_id);
        const wantsExpiry = expItems.length > 0 && (pref ? pref.alertar_validade : true);
        const wantsLow = (lowItems.length + manualItems.length > 0) && (pref ? pref.alertar_estoque_baixo : true);
        if (!wantsExpiry && !wantsLow) continue;

        try {
          await webpush.sendNotification(
            { endpoint: sub.endpoint, keys: { p256dh: sub.p256dh, auth: sub.auth } },
            JSON.stringify({
              title: `Ordo Domus · ${unit.nome}`,
              body: shortPushBody,
              url: "/",
            }),
          );
          sentPush += 1;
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
      if (sentPush > 0) canaisEnviados.push("push");
    }

    // 3. E-mail (Resend)
    if (resendApiKey && memberIds.length > 0) {
      const emails: string[] = [];
      for (const uid of memberIds) {
        const pref = prefMap.get(uid);
        if (pref && !pref.canal_email) continue;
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
          body: JSON.stringify({
            from: resendFrom,
            to: emails,
            subject: `Resumo Diário — ${unit.nome}`,
            text: fullMessage,
          }),
        });
        if (emailRes.ok) canaisEnviados.push("email");
      }
    }

    await fetch(`${supabaseUrl}/rest/v1/alert_dispatch_logs`, {
      method: "POST",
      headers: adminHeaders,
      body: JSON.stringify({
        unidade_id: unit.id,
        tipo: "daily_digest",
        referencia_data: today,
        canais_enviados: canaisEnviados,
        resumo: shortPushBody,
      }),
    });

    dispatchedUnits += 1;
  }

  return new Response(JSON.stringify({ processedUnits, dispatchedUnits, date: today }), {
    status: 200,
    headers: { "Content-Type": "application/json" },
  });
});
