# Guia Passo a Passo — Fase B (Telegram no Grupo da Família + E-mail via Resend)

Este documento detalha a configuração e o fluxo operacional dos dois canais gratuitos da **Fase B** de comunicação do **Ordo Domus**, complementando a **Fase A** (Web Push PWA já implantado).

---

## Parte 1 — Bot do Telegram para o Grupo da Família (Custo R$ 0)

O Telegram permite criar um bot oficial gratuitamente, sem CNPJ, sem aprovação de templates e sem limite de mensagens, enviando alertas e a Lista de Compras direto no grupo da família.

### Passo 1: Criar o Bot no Telegram (`@BotFather`)
1. Abra o Telegram (celular ou computador) e procure por **`@BotFather`** (verifique o selo azul oficial).
2. Envie o comando `/newbot`.
3. Escolha o **nome de exibição** (ex.: `Ordo Domus Casa`).
4. Escolha o **username** terminado em `bot` (ex.: `OrdoDomusCasaBot`).
5. O `@BotFather` devolverá um **Token** parecido com:
   ```text
   1234567890:AAHxxxxxxxxxxxxxxxxxxxxxxxxxxxxx
   ```
   > **Importante:** nunca compartilhe esse token nem suba para o GitHub.
6. *(Opcional)* Personalize o bot no `@BotFather`:
   - `/setdescription`: *"Assistente de despensa, validades e lista de compras da casa."*
   - `/setuserpic`: envie o ícone do Ordo Domus.
   - `/setprivacy`:
     - Deixe **Enabled** se o bot for usado apenas para **enviar** alertas e responder comandos com `/` (ex.: `/compras`).
     - Mude para **Disabled** apenas se quiser que o bot leia texto livre no grupo.

### Passo 2: Configurar o Secret no Supabase
No terminal do projeto, salve o token no Supabase:
```bash
npx supabase secrets set TELEGRAM_BOT_TOKEN="SEU_TOKEN_DO_BOTFATHER"
```

### Passo 3: Colocar o Bot no Grupo da Família e Vincular à Unidade
Existem duas formas simples de vincular o grupo da família à sua unidade no Ordo Domus:

#### Opção A — Automática pelo App (recomendada para clientes do SaaS)
1. No Ordo Domus, o **Admin** abre **Configurações da Unidade > Notificações > Vincular Grupo do Telegram**.
2. O app gera um código temporário de vínculo (ex.: `OD-8F3A9C`) e mostra o botão **"Adicionar bot ao grupo"**, que abre:
   ```text
   https://t.me/OrdoDomusCasaBot?startgroup=OD-8F3A9C
   ```
3. No Telegram, o usuário escolhe o **Grupo da Família** na lista e confirma **Adicionar**.
4. Assim que o bot entra no grupo, o webhook no Supabase recebe o `chat_id` do grupo (número negativo, ex.: `-1001234567890`), valida o código `OD-8F3A9C` e salva na tabela da unidade.
5. O bot envia uma confirmação automática no grupo:
   > *"✅ Grupo vinculado à unidade **Casa Tijucas-SC**! Por aqui enviarei a lista de compras e alertas de validade."*

#### Opção B — Manual (rápida para teste interno)
1. Crie ou abra o **Grupo da Família** no Telegram.
2. Toque no nome do grupo > **Adicionar membros** > procure `@OrdoDomusCasaBot` e adicione.
3. Envie uma mensagem qualquer no grupo (ex.: `/start`).
4. Acesse no navegador (substituindo pelo seu token):
   ```text
   https://api.telegram.org/botSEU_TOKEN/getUpdates
   ```
5. Procure `"chat":{"id":-100...,"title":"Grupo da Família"}` e copie o número negativo do `id` para cadastrar na unidade.

### Passo 4: Como acontece o envio para o Grupo da Família
1. **Envio sob demanda (1 clique na Lista de Compras):**
   - Na aba **Faltas**, o Admin clica em **"Enviar no Telegram"**.
   - O frontend chama a Edge Function `send-telegram-alert` com `unidadeId`.
   - A função valida no banco se o usuário é `admin` aprovado, monta a mensagem (`Faltando`, `Estoque baixo` e `Itens manuais`) e faz:
     ```text
     POST https://api.telegram.org/bot{TELEGRAM_BOT_TOKEN}/sendMessage
     {
       "chat_id": "-1001234567890",
       "parse_mode": "Markdown",
       "text": "🛒 *Lista de Compras — Casa Tijucas-SC*\n\n..."
     }
     ```
2. **Envio automático agendado (`pg_cron`):**
   - Todo dia (ou toda sexta-feira às 08h), uma rotina no Supabase verifica itens vencendo em até 7 dias ou faltando e dispara o resumo no grupo sem ninguém precisar abrir o app.
3. **Aviso de novo pedido de acesso:**
   - Quando alguém usa o código de convite da unidade, o bot pode avisar no grupo (ou no privado do Admin) que há uma solicitação pendente de aprovação.

### Passo 5: Mensagem pronta para mandar no Grupo da Família
Você pode copiar e enviar este texto no grupo quando adicionar o bot:

> *"Pessoal, adicionei o bot do **Ordo Domus** aqui no grupo. A partir de agora, sempre que fecharmos a lista de compras da casa ou algum item estiver perto de vencer, o resumo vai aparecer automaticamente por aqui!"*

---

## Parte 2 — E-mail Transacional via Resend (Custo R$ 0 até 3.000/mês)

Ideal para alcançar 100% dos usuários (mesmo quem não usa Telegram), pois todo usuário já tem e-mail cadastrado no login do Ordo Domus.

### Passo 1: Criar conta e API Key no Resend
1. Acesse [resend.com](https://resend.com) e crie uma conta gratuita (**Free Tier: 3.000 e-mails/mês e até 100 e-mails/dia**).
2. Vá em **API Keys > Create API Key**, dê o nome `ordo-domus-prod` e copie a chave (`re_xxxxxxxxx`).

### Passo 2: Verificar Domínio Próprio (obrigatório para enviar a terceiros)
- No modo inicial (`onboarding@resend.dev`), o Resend só entrega para o **seu próprio e-mail** da conta.
- Para enviar para moradores e admins de qualquer cliente do SaaS:
  1. No painel do Resend, vá em **Domains > Add Domain** (ex.: `ordodomus.com.br` ou subdomínio `mail.ordodomus.com.br`).
  2. Adicione no DNS do seu provedor (Registro.br, Cloudflare, Vercel, etc.) os registros **TXT/CNAME** de **SPF**, **DKIM** e **DMARC** informados pelo Resend.
  3. Aguarde a validação (normalmente leva de 5 a 30 minutos).

### Passo 3: Configurar Secrets no Supabase
```bash
npx supabase secrets set RESEND_API_KEY="re_xxxxxxxxx" RESEND_FROM_EMAIL="Ordo Domus <alertas@mail.ordodomus.com.br>"
```

### Passo 4: Fluxo de Disparo (Edge Function + `pg_cron`)
1. A Edge Function `send-email-digest` recebe os eventos ou roda via `pg_cron` (ex.: toda segunda e sexta às 08h).
2. Consulta no banco apenas membros `aprovados` que mantiveram os alertas ativos em `preferencias_notificacao`.
3. Dispara via API REST do Resend (`POST https://api.resend.com/emails`) com template HTML limpo contendo:
   - Itens vencidos / vencendo nos próximos 7 dias;
   - Lista de compras consolidada (`Faltando`, `Estoque baixo` e `Manuais`);
   - Link direto para abrir o app.

---

## Parte 3 — Estrutura de Banco Prevista para Implementar a Fase B

Quando você autorizar a implementação da Fase B, reaproveitamos a tabela `preferencias_notificacao` (da Fase A) e adicionamos apenas:

1. **Colunas em `preferencias_notificacao`:**
   - `canal_email boolean not null default true`
   - `canal_telegram boolean not null default true`
2. **Tabela `canais_telegram_unidade`:**
   - `unidade_id uuid primary key references public.unidades(id) on delete cascade`
   - `chat_id text` (ID do grupo da família no Telegram)
   - `chat_titulo text` (ex.: `"Família Silva"`)
   - `codigo_vinculo text` (token temporário de pareamento)
   - `vinculado_em timestamptz`
3. **Edge Functions:**
   - `telegram-webhook` (recebe o `/start` quando o bot entra no grupo e salva o `chat_id`)
   - `send-telegram-alert` (envia lista de compras e alertas para o grupo)
   - `send-email-digest` (envia resumo por e-mail via Resend)

---

## Parte 4 — Alertas Automáticos Agendados (Issue #50 / Prioridade 1)

1. **Aviso instantâneo de novo convite (`notify-new-invite`):**
   - Disparado automaticamente quando alguém solicita acesso em `Onboarding.tsx`.
   - Envia **Push**, **Telegram** e **E-mail** para os administradores aprovados da unidade.

2. **Resumo diário automático (`run-scheduled-alerts`):**
   - Varre itens vencendo em até 7 dias / vencidos e itens para comprar (`quantidade <= 1` ou `lista_compras` pendente), com deduplicação diária na tabela `alert_dispatch_logs`.
   - Para agendar todo dia às **08h00 (BRT / 11:00 UTC)** no **SQL Editor do Supabase** (com extensões `pg_cron` e `pg_net` habilitadas):
     ```sql
     select cron.schedule(
       'ordo-domus-daily-alerts',
       '0 11 * * *',
       $$
       select net.http_post(
         url := 'https://qzjvmacptvpmysbezyjb.supabase.co/functions/v1/run-scheduled-alerts',
         headers := jsonb_build_object(
           'Content-Type', 'application/json',
           'x-cron-secret', '<SEU_CRON_SECRET>'
         ),
         body := '{}'::jsonb
       );
       $$
     );
     ```
