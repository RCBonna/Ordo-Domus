# Análise Técnica Completa — Ordo Domus

**Data da análise:** 2026-12-16  
**Escopo:** Inteligência Artificial, Segurança, Código & Arquitetura, Tecnologias & Performance e **Experiência Mobile (foco principal)**  
**Modo:** Somente leitura / diagnóstico (nenhum arquivo de código foi alterado)

---

## Sumário Executivo

O **Ordo Domus** evoluiu para uma base surpreendentemente madura em governança de dados e segurança de backend: possui isolamento multi-tenant via RLS, RPCs transacionais no Postgres, cota atômica de IA com lock transacional, observabilidade com Sentry + scrubbing de dados sensíveis e pipeline de CI com testes unitários e E2E.

Por outro lado, a análise revelou **gargalos concretos que afetam diretamente o uso real no celular e em produção (`scientiam.app.br`)**, destacando-se 5 achados prioritários:

| # | Severidade | Pilar | Achado Principal |
|---|---|---|---|
| 1 | **Crítica** | Mobile + IA | **Gravação de áudio falha com HTTP 415 no iOS Safari:** `useExtraction.ts` não detecta `audio/mp4` e envia `mimeType: ""` para `extract-inventory`, mesmo o backend já aceitando `audio/mp4`. |
| 2 | **Crítica** | Segurança + IA | **CORS das Edge Functions não inclui `scientiam.app.br` por padrão:** sem o secret `ALLOWED_ORIGINS`, `extract-inventory` retorna `403` para o domínio próprio, e outras 4 funções só liberam `localhost:5173` e `ordo-domus.vercel.app`. |
| 3 | **Alta** | Mobile / UX | **Header sticky ocupa ~25–30% da tela no smartphone** (3 linhas empilhadas + 5 abas em scroll horizontal), sem Bottom Navigation Bar, com alvos de toque de 24–32px e inputs `< 16px` disparando auto-zoom no iOS. |
| 4 | **Alta** | Mobile / PWA | **PWA não instalável como app completo e sem suporte offline:** `manifest.webmanifest` não possui `icons`, `index.html` não usa `viewport-fit=cover` / `safe-area-inset` e `sw.js` não faz cache de App Shell (crítico no supermercado com sinal fraco). |
| 5 | **Média-Alta** | Código | **TypeScript sem `strict: true`, ausência de ESLint/Biome e componentes monolíticos** (`ShoppingList.tsx` com 826+ linhas executando loops não-atômicos de escrita no banco direto da camada de UI). |

### Visão Geral por Pilar

| Pilar | Maturidade Atual | Diagnóstico Curto |
|---|---|---|
| **Uso Mobile & PWA** | **5.5 / 10** | Funciona de forma responsiva, mas ainda é um layout *desktop-first* adaptado; sofre em ergonomia de polegar, iOS Safari (áudio/zoom/notch), galeria vs. câmera e falta de offline. |
| **Inteligência Artificial** | **7.5 / 10** | Arquitetura server-side sólida (Gemini + schemas JSON + cota atômica), mas precisa de timeout/abort real, telemetria de custo, atualização de modelos e atalho via código de barras. |
| **Segurança** | **8.0 / 10** | Excelente base de RLS, CSP e scrubbing; pontos a fechar em CORS de produção, webhook do Telegram *fail-open*, API key na querystring e CSS violando CSP. |
| **Código & Arquitetura** | **7.0 / 10** | Camadas bem pensadas (`hooks`/`repositories`/`services`), porém com `tsconfig` permissivo, falta de linter, raiz híbrida (`components/` + `src/`) e componentes grandes. |
| **Tecnologias & Performance** | **7.5 / 10** | Stack moderna (React 19, Vite 6, Tailwind v4, Supabase), mas o bundle inicial no mobile (~240+ kB gzip entre chunks críticos) pode ser reduzido com `LazyMotion` e carregamento assíncrono do Sentry. |

---

## 1. Uso para Mobile (Foco Principal)

Como o Ordo Domus é um aplicativo de **inventário doméstico e compras** — usado tipicamente em pé na despensa, tirando fotos de produtos/cupons ou andando pelos corredores do supermercado com uma única mão — a experiência mobile é o eixo mais estratégico do produto.

### 1.1. O que já funciona bem no mobile
- **Base responsiva coerente:** uso consistente de breakpoints Tailwind (`sm:`, `md:`), `pb-24 md:pb-12` no `<main>` (`src/OrdoDomus.tsx:227`) e `max-h-[calc(100dvh-2rem)]` em `src/components/AdminAccessModal.tsx:44`.
- **Input base protegido contra zoom:** `components/ui/input.tsx:12` define `text-base md:text-sm` (16px no mobile), boa prática para iOS Safari.
- **Suporte explícito a HEIC/HEIF:** `src/lib/utils.ts:218-276` prevê fallback para fotos HEIC do iPhone.
- **Modo Mercado com persistência local:** `src/lib/marketChecklist.ts` salva marcações de carrinho em `localStorage` por unidade, evitando perda se o navegador recarregar no meio da compra.
- **Integração nativa com WhatsApp:** `src/lib/whatsappShare.ts` facilita o fluxo real de família/casa no celular.

### 1.2. Problemas críticos e pontos de melhoria no mobile

#### A. Bug funcional no iOS Safari: gravação de áudio com IA falha com HTTP 415
- **Onde:** `src/hooks/useExtraction.ts:75, 108, 116, 160, 453-463` e `supabase/functions/extract-inventory/limits.ts:23, 95-107`.
- **O que acontece:**
  1. `getSupportedAudioMimeType()` testa apenas `'audio/webm;codecs=opus'`, `'audio/ogg;codecs=opus'` e `'audio/webm'`. No **iOS Safari**, nenhum deles é suportado (`MediaRecorder` grava em `audio/mp4`), então a função retorna `""`.
  2. Na linha 108, o `Blob` é criado corretamente usando `mimeType || mediaRecorder.mimeType || 'audio/webm'`, mas **na linha 116 é passado `mimeType` (`""`) em vez de `audioBlob.type`** para `handleAudioExtraction(audioBlob, mimeType)`.
  3. O servidor (`limits.ts:95-107`) normaliza `""`, não encontra em `allowedMimeTypes` (apesar de `'audio/mp4'` **já estar permitido** no servidor!) e rejeita com **HTTP 415** (`Formato de áudio não suportado para extração por IA.`).
- **Impacto:** O botão **Falar** na aba **Entrada** fica quebrado para usuários de iPhone/iPad.

#### B. Navegação e espaço útil: Header sticky ocupa ~25% a 30% da tela
- **Onde:** `src/components/MainHeader.tsx:54-295` e `src/OrdoDomus.tsx:227`.
- **Diagnóstico:**
  - No mobile (`< sm`), o cabeçalho `sticky top-0` empilha **3 blocos verticais**: (1) Logo + seletor de unidade ativa, (2) botões de ação (engrenagem, perfil, admin, sair) e (3) barra horizontal com 5 abas (`ENTRADA`, `INVENTÁRIO`, `FALTAS`, `CONSUMO`, `DASHBOARD`) em `overflow-x-auto`.
  - Isso consome cerca de **170px a 210px fixos** no topo de um celular de 667–844px de altura, além de esconder abas à direita sem dica visual de rolagem.
  - Curiosamente, o `<main>` em `src/OrdoDomus.tsx:227` já reserva `pb-24 md:pb-12`, espaço típico de uma **Bottom Navigation Bar** mobile, que hoje não existe.
- **Recomendação:** Compactar o header mobile para uma única linha fina (~56px: logo + unidade + ações essenciais) e mover as 4–5 abas principais para uma **Bottom Navigation Bar fixa na zona do polegar** (`fixed bottom-0`, respeitando `env(safe-area-inset-bottom)`), onde a operação com uma mão é muito mais confortável.

#### C. PWA incompleto (não instalável plenamente e zero suporte offline)
- **Onde:** `public/manifest.webmanifest`, `public/sw.js`, `index.html`.
- **Achados:**
  1. **Ausência de ícones no manifest:** `public/manifest.webmanifest` não define `"icons"` (`192x192`, `512x512`, `purpose: "any maskable"`). Sem isso, o Android/Chrome não libera o fluxo completo de instalação PWA e o iOS não tem `apple-touch-icon` (`<link rel="apple-touch-icon">` ausente em `index.html`).
  2. **Zero cache offline no Service Worker:** `public/sw.js` implementa apenas `push` e `notificationclick`, sem eventos `install`, `activate` ou `fetch`. Se o usuário abrir a aba **Faltas / Modo Mercado** dentro de um supermercado sem sinal de 4G/5G, a tela não carrega.
  3. **Safe areas e viewport iOS:** `index.html:5` não possui `viewport-fit=cover`, e o CSS não aplica `env(safe-area-inset-top)` / `env(safe-area-inset-bottom)`. Em modo standalone (app salvo na tela inicial do iPhone), elementos fixos (como `VoiceAssistantBar` em `bottom-36` ou modais) podem colidir com o notch ou a barra de gesto inferior.
  4. **Meta tag legada e mojibake:** `index.html:7` usa `apple-mobile-web-app-capable` sem `mobile-web-app-capable` nem `apple-mobile-web-app-status-bar-style`; `manifest.webmanifest` e `sw.js` têm caracteres UTF-8 corrompidos (`GestÃ£o`, `inventÃ¡rio`, `VocÃª`, `atualizaÃ§Ã£o`).

#### D. Fluxo de câmera, galeria e processamento de fotos no celular
- **Onde:** `src/components/EntrySection.tsx:174-189` e `src/lib/utils.ts:228-276`.
- **Achados:**
  1. **`capture="environment"` força abertura direta da câmera:** tanto o input de **Importar Cupom** quanto o de **Inventário por Foto** definem `capture="environment"`. No iOS e Android, isso impede o usuário de escolher uma imagem já salva na galeria (ex.: print de NFC-e, foto tirada no mercado antes de chegar em casa ou imagem recebida no WhatsApp).
  2. **Risco de pico de RAM / OOM em celulares intermediários:** `prepareImageForExtraction` usa `FileReader.readAsDataURL` + `new Image()`, mantendo a foto original inteira (12MP–48MP) decodificada em string Base64 + bitmap antes de desenhar no `<canvas>`. Usar `URL.createObjectURL(file)` ou `createImageBitmap(file)` reduz drasticamente o consumo de memória.
  3. **Bug potencial de MIME no `<canvas>`:** `canvas.toDataURL('image/webp', 0.8)` (`utils.ts:263`) retorna `image/png` em navegadores sem encoder WebP (como versões mais antigas do Safari), mas a linha 264 fixa `mimeType: 'image/webp'` — o ideal é ler o MIME real do prefixo do `dataUrl` ou usar `image/jpeg` como fallback confiável para fotos.
  4. **Fallback HEIC cru:** o limite de 5,5 MB (`MAX_RAW_HEIC_BYTES`) pode ser ultrapassado por câmeras modernas de 48MP e aumenta bastante o tempo de upload em rede móvel.

#### E. Ergonomia de toque, auto-zoom no iOS e componentes densos
- **Onde:** `components/ui/button.tsx`, `src/components/EntrySection.tsx`, `src/components/ShoppingList.tsx`, `src/components/InventoryCard.tsx`, `src/components/InventoryDashboard.tsx`.
- **Achados:**
  1. **Alvos de toque abaixo de 44×44px (Apple HIG / WCAG 2.5.5):**
     - `Button` padrão (`components/ui/button.tsx:26-34`) tem `h-8` (32px), `sm` tem `h-7` (28px), `xs` tem `h-6` (24px) e `icon` tem `size-8` (32px).
     - Checkboxes do Modo Mercado em `ShoppingList.tsx:535, 794` medem `h-7 w-7` (**28×28px**), difíceis de acertar andando no supermercado.
     - Ações de editar/excluir em `InventoryCard.tsx:68-83` medem ~32×32px e ficam em `absolute top-4 right-4`, podendo sobrepor nomes longos de produtos no mobile.
  2. **Auto-zoom indesejado no iOS Safari:** embora `components/ui/input.tsx` defina `text-base md:text-sm`, vários campos sobrescrevem com `text-xs` ou `text-sm` sem prefixo `md:` (ex.: `EntrySection.tsx:142, 155, 278, 351, 357, 363`), fazendo o Safari dar zoom automático ao tocar e desconfigurar o enquadramento.
  3. **`<datalist>` em mobile (`EntrySection.tsx:157-171`):** o autocomplete nativo de `<datalist>` tem comportamento fraco ou pouco intuitivo no iOS Safari e em WebViews Android; chips clicáveis de cômodos/armários recentes funcionam muito melhor com toque.
  4. **Animação pesada em listas longas:** `InventoryCard.tsx:59-63` usa `<motion.div layout whileHover={{ y: -5 }}>` em cada card. O `layout` do Motion recalcula geometria de todos os cards em filtros/edições e gera *jank* em celulares mais simples; `whileHover` também causa efeito "preso" (*sticky hover*) após toque no mobile.
  5. **Assistente de voz contínuo no celular (`VoiceAssistantBar.tsx`):** `SpeechRecognition` contínuo (`continuous = true`) sofre desconexões frequentes no iOS Safari, bipes repetitivos no Android Chrome a cada reinício de sessão e ausência total de suporte no Firefox Mobile. No celular, o modo **segurar/tocar para falar** (*push-to-talk*) é muito mais previsível que "sempre ouvindo".
  6. **Tabelas e modais em telas de 360–390px:**
     - `AdminAccessModal.tsx` e `AuthOverlay.tsx` usam `rounded-[40px]` com paddings generosos (`p-8`), desperdiçando largura útil em telas estreitas (no mobile, *bottom sheets* ou modais `rounded-t-3xl` full-width aproveitam muito melhor a tela).
     - A tabela **Retiradas e Movimentações** (`InventoryDashboard.tsx:540-585`) funciona bem em desktop, mas em 360px força rolagem horizontal; um modo de cartões empilhados no mobile (`sm:hidden` / `hidden sm:table`) facilita a leitura rápida.

---

## 2. Inteligência Artificial (IA)

### 2.1. Arquitetura atual e pontos fortes
- **Chave isolada no backend:** `GEMINI_API_KEY` fica exclusivamente nos secrets do Supabase e é consumida pela Edge Function `supabase/functions/extract-inventory/index.ts`. Não há chamadas diretas ao Gemini a partir de `src/`.
- **Extração estruturada confiável:** todos os 4 modos (`text`, `audio`, `receipt`, `snapshot`) utilizam `responseMimeType: "application/json"` com `responseSchema` explícito, reduzindo alucinações de formato.
- **Proteção contra abuso e custos:** validação de limites de tamanho/MIME (`limits.ts`), sanitização da resposta e controle de cota atômico via `rpc/consumir_cota_ia` com `pg_advisory_xact_lock` (eliminando *race conditions* TOCTOU).
- **Governança e LGPD:** consentimento explícito antes do envio de dados para IA (`src/hooks/useAiConsent.ts`) e assistente de voz local determinístico (`src/lib/voiceAssistant.ts`) que resolve consultas simples sem gastar tokens.

### 2.2. Pontos de atenção e oportunidades de melhoria
1. **CORS bloqueando IA no domínio próprio (`scientiam.app.br`):**
   - Em `supabase/functions/extract-inventory/limits.ts:169-177`, quando `ALLOWED_ORIGINS` não está configurada nos secrets do Supabase, a função permite apenas `localhost`, `127.0.0.1`, `*.vercel.app`, `*.run.app` e `ai.studio`.
   - Nos secrets atualmente listados no projeto Supabase (`npx supabase secrets list`), `ALLOWED_ORIGINS` **não existe** — portanto requisições vindas de `https://www.scientiam.app.br` ou `https://scientiam.app.br` são rejeitadas com **HTTP 403**.
2. **Timeout sem cancelamento real (cliente e servidor):**
   - No frontend (`src/services/geminiService.ts:50-78`), o timeout de 30s usa `Promise.race`, sem passar um `AbortController` para cancelar a requisição HTTP. Em conexões 4G lentas, o usuário vê erro de timeout mas o backend continua processando e cobrando tokens.
   - No backend (`supabase/functions/extract-inventory/index.ts:239-247`), `fetch` para a API do Gemini não possui `AbortSignal.timeout`. Com fallback sequencial de até 4 modelos (`gemini-2.5-flash` → `gemini-flash-latest` → `gemini-2.0-flash-lite` → `gemini-pro-latest`), uma lentidão em um modelo pode estourar os 30s do cliente antes de tentar o próximo.
3. **Atualização da cadeia de modelos:**
   - `gemini-2.0-flash-lite` pertence à geração anterior; migrar a cadeia de fallback para modelos da família `2.5` (ex.: `gemini-2.5-flash` → `gemini-2.5-flash-lite`) melhora consistência de `responseSchema` e longevidade.
4. **Cota debitada antes da resposta do Gemini:**
   - `consumeAiQuotaAtomically` roda antes de `tryGeminiModels`. Se o Gemini retornar 503/indisponibilidade temporária, o usuário perde parte da sua cota por hora (especialmente sensível em `audio` e `snapshot`, cujo limite é 8 req/hora).
5. **Telemetria de IA (custo e acurácia):**
   - A resposta da API do Gemini já retorna `usageMetadata` (`promptTokenCount`, `candidatesTokenCount`), mas hoje esses números são descartados. Registrá-los em `ai_extraction_events` (junto com o modelo efetivamente usado e latência) permitiria monitorar custo por unidade/usuário no `SaasAdminDashboard`.
6. **Redução drástica de custo e latência no mobile com leitura de código de barras / QR de NFC-e:**
   - Grande parte das entradas domésticas envolve produtos industrializados com código EAN-13 ou notas fiscais com QR Code da SEFAZ. Integrar leitura local de código de barras (e consultar o próprio `dicionario_produtos` / Open Food Facts antes de acionar o Gemini) transformaria entradas de 4–10 segundos em **< 1 segundo**, com custo zero de IA.

---

## 3. Segurança

### 3.1. Pontos fortes já implementados
- **Multi-tenancy e RBAC no Postgres:** RLS ativo em todas as tabelas operacionais, papéis diferenciados (`admin`, `morador`, `convidado`), aprovação manual de novos membros e RPCs `security definer` com `set search_path`.
- **Trilha de auditoria endurecida:** `movimentacoes_inventario` com `user_id` vinculado ao usuário autenticado e imutabilidade de histórico.
- **Cabeçalhos de segurança no `vercel.json`:** `X-Content-Type-Options: nosniff`, `X-Frame-Options: DENY`, `Referrer-Policy`, `Permissions-Policy` (`geolocation=()`) e `Content-Security-Policy` restritiva.
- **Privacidade na observabilidade:** `src/lib/observability.ts` redige chaves sensíveis (`imageBase64`, `audioBase64`, `codigo_convite`, `apikey`, tokens) antes de enviar eventos ao Sentry, com cobertura em testes unitários.
- **Ausência de vetores clássicos de XSS:** não há uso de `dangerouslySetInnerHTML`, `innerHTML` ou `eval()` em `src/`.

### 3.2. Lacunas e recomendações de segurança

| Severidade | Local | Achado | Recomendação |
|---|---|---|---|
| **Alta** | `supabase/functions/extract-inventory/limits.ts:171-177`<br>`send-email-digest`, `notify-new-invite`, `send-telegram-alert`, `send-push-alerts` | **CORS dessincronizado com `scientiam.app.br` e porta `3000`:** `DEFAULT_ALLOWED_ORIGINS` em 4 funções só inclui `localhost:5173` e `ordo-domus.vercel.app`; `extract-inventory` não inclui `scientiam.app.br` sem o secret `ALLOWED_ORIGINS`. | Configurar o secret `ALLOWED_ORIGINS` no Supabase (ex.: `https://www.scientiam.app.br,https://scientiam.app.br,https://ordo-domus.vercel.app`) e unificar um módulo compartilhado `_shared/cors.ts` entre todas as Edge Functions. |
| **Alta** | `supabase/functions/telegram-webhook/index.ts:28-35` | **Webhook do Telegram *fail-open*:** a validação de `x-telegram-bot-api-secret-token` só ocorre `if (webhookSecret)`. Se o secret não estiver configurado quando o bot for ativado, qualquer agente externo pode enviar webhooks forjados. | Tornar `TELEGRAM_WEBHOOK_SECRET` obrigatório (retornar `500`/`403` se ausente) e comparar com verificação em tempo constante. |
| **Média** | `supabase/functions/extract-inventory/index.ts:241` | **Chave do Gemini na URL (`?key=${apiKey}`):** chaves em querystring correm maior risco de aparecer em logs de proxy/infraestrutura ou mensagens de erro. | Enviar a chave no cabeçalho HTTP `x-goog-api-key`. |
| **Média** | `src/index.css:1` vs `vercel.json:28` | **Violação de CSP no próprio CSS:** `@import url('https://fonts.googleapis.com/...')` pede `SF Pro Text` (inexistente no Google Fonts) e `Inter`, mas a CSP bloqueia `fonts.googleapis.com` e o app já usa `@fontsource-variable/geist` localmente. | Remover a linha 1 de `src/index.css`, eliminando erros de CSP no console e requisições bloqueadas em cada carregamento. |
| **Média** | `vercel.json` | **Ausência de HSTS explícito** (`Strict-Transport-Security`) nos headers customizados. | Adicionar `Strict-Transport-Security: max-age=63072000; includeSubDomains; preload`. |
| **Baixa-Média** | `.env.local` (local) e Git tracked files | `VITE_GEMINI_API_KEY` ainda existe em `.env.local` (embora felizmente não usada em `src/`); arquivos temporários/residuais (`item.quantidade`, `scratch/*.py`) estão rastreados no Git; logs `dev-server*.log` estão soltos na raiz. | Remover `VITE_GEMINI_API_KEY` do `.env.local` (evitando exposição acidental no bundle), limpar `item.quantidade` e `scratch/` do repositório e ignorar arquivos temporários. |
| **Baixa** | `supabase/functions/extract-inventory/index.ts:224` | Mensagem de erro 403 ainda afirma *"somente administradores aprovados"*, embora a migration `20261127193000_role_morador.sql` já permita o papel `morador`. | Atualizar mensagem para refletir administradores e moradores aprovados. |

> **Nota sobre `npm audit`:** não foi possível executar `npm audit` diretamente do ambiente local Windows devido ao erro de CA corporativa/local (`UNABLE_TO_VERIFY_LEAF_SIGNATURE` no Node), porém o workflow `.github/workflows/ci.yml:52` já executa `npm audit --audit-level=high` em todo push/PR.

---

## 4. Código e Arquitetura

### 4.1. Pontos fortes
- **Separação de responsabilidades bem encaminhada:** divisão clara em `src/hooks/`, `src/repositories/`, `src/services/`, `src/lib/`, `src/types/` e `src/components/`.
- **Migrations versionadas e auditáveis:** mais de 30 migrations SQL em `supabase/migrations/` cobrindo evolução de schema, RLS, índices e RPCs.
- **Lazy loading de módulos pesados:** `InventoryDashboard`, `TriageModal`, `AdminAccessModal` e `SaasAdminDashboard` já usam `React.lazy` + `Suspense` em `WorkspaceContent.tsx`.
- **Pipeline de testes e CI:** 13 arquivos de testes unitários (Vitest, 53 testes) + 3 suítes E2E (Playwright) rodando em `.github/workflows/ci.yml`.

### 4.2. Dívidas técnicas e oportunidades de refatoração

1. **TypeScript fora do modo estrito (`tsconfig.json`):**
   - `strict`, `strictNullChecks`, `noImplicitAny` e `noUncheckedIndexedAccess` **não estão ativados**, e `allowJs: true` / `experimentalDecorators: true` permanecem de template antigo.
   - Ativar `strict: true` gradualmente previne bugs silenciosos de `undefined`/`null` (como campos opcionais vindos de RPCs).
2. **Ausência de linter estático (`ESLint` ou `Biome`):**
   - Em `package.json:13`, `"lint": "tsc --noEmit"` faz apenas checagem de tipos. Não há verificação automática de regras de React Hooks (`exhaustive-deps`), acessibilidade (`jsx-a11y`), imports não utilizados ou padrões de código.
3. **Componentes monolíticos ("God Components"):**
   - Os 6 maiores componentes concentram mais de **3.700 linhas**:
     - `src/components/ShoppingList.tsx` (**826+ linhas**) — além do tamanho, importa repositórios diretamente (`inventoryRepository`, `movementRepository`, `authRepository`, `notificationRepository`) e executa um loop sequencial de `upsert` + `insert` no checkout do carrinho (`handleCheckoutMarketCart`), violando a camada de serviço e arriscando gravação parcial em rede móvel instável.
     - `src/components/InventoryDashboard.tsx` (**653 linhas**)
     - `src/components/AdminPanel.tsx` (**599 linhas**)
     - `src/components/SaasAdminDashboard.tsx` (**575 linhas**)
     - `src/components/EntrySection.tsx` (**569 linhas**)
     - `src/components/TriageModal.tsx` (**561 linhas**)
   - **Recomendação:** extrair subcomponentes focados (ex.: `MarketCheckoutBar`, `ManualShoppingForm`, `InviteEmailForm`, `WithdrawalsTable`) e mover `handleCheckoutMarketCart` para `shoppingService.ts` (idealmente com uma RPC transacional em lote no Postgres).
4. **Estrutura híbrida de diretórios (`components/` e `lib/` na raiz vs. `src/`):**
   - Os primitivos de UI (`components/ui/*`) e `lib/utils.ts` vivem na raiz (padrão default do shadcn), enquanto o restante da aplicação vive em `src/`. Isso gera mistura de caminhos (`@/components/ui/button`, `@/src/lib/utils`, `../lib/utils`). Consolidar em `src/components/ui` e `src/lib/` simplifica aliases e manutenção.
5. **Fallbacks legados acumulados nos repositórios:**
   - Vários repositórios (`movementRepository.ts`, `unitGovernanceRepository.ts`, `inventoryMutationRepository.ts`) mantêm fallbacks para quando RPCs não existem. Embora úteis durante migrações iniciais, hoje aumentam o volume de código morto e já mascararam falhas reais em produção (caso recente de `listar_movimentacoes_unidade`).
6. **Cobertura de testes focada em utilitários:**
   - Os testes unitários atuais validam muito bem funções puras (`utils`, `voiceAssistant`, `limits`, `inviteLink`), mas faltam testes de integração de componentes/hooks (ex.: fluxo de triagem, checkout de mercado, `useExtraction` com áudio/erro) e testes E2E em **viewport mobile** no `playwright.config.ts`.
7. **Fragmentação de documentação em `docs/`:**
   - Existem mais de 20 arquivos `.md` e 14 subpastas em `docs/`, muitos gerados em momentos anteriores (alguns desatualizados em relação às últimas mudanças como `scientiam.app.br`, Resend e papel `morador`). Vale definir um índice canônico (`docs/README.md`) e arquivar relatórios históricos antigos.

---

## 5. Tecnologias Usadas & Performance

### 5.1. Stack atual

| Camada | Tecnologias | Avaliação |
|---|---|---|
| **Frontend Core** | React 19, TypeScript 5.8, Vite 6.2 | Excelente, moderna e rápida em build/HMR. |
| **Estilização & UI** | Tailwind CSS v4 (`@tailwindcss/vite`), `@base-ui/react`, `class-variance-authority`, `lucide-react`, `sonner`, `@fontsource-variable/geist` | Escolha excelente; `@base-ui/react` é leve e acessível; fonte Geist local evita dependência externa. |
| **Animação & Gráficos** | `motion` 12 (Framer Motion), `recharts` 3.8 | Bons recursos, mas são os maiores responsáveis pelo peso de JS. |
| **Backend & Dados** | Supabase (PostgreSQL + RLS + Auth + Edge Functions em Deno) | Ótimo encaixe para SaaS/PWA multi-tenant com time enxuto. |
| **IA & Integrações** | Google Gemini API (`2.5-flash` + fallbacks), Resend (e-mail), Web Push (VAPID), Telegram Bot API | Stack coesa e de baixo custo operacional. |
| **Observabilidade & Qualidade** | Sentry (`@sentry/react` 10), Vitest 4, Playwright 1.60, GitHub Actions, Vercel | Excelente maturidade operacional para o porte do projeto. |

### 5.2. Análise de bundle e carregamento no mobile
Com base no último build de produção (`vite build`):

| Chunk | Tamanho Bruto | Gzip | Carregamento |
|---|---:|---:|---|
| `vendor-charts` (`recharts` + `d3`) | 385.11 kB | 113.59 kB | Lazy (apenas na aba Dashboard — **ótimo**) |
| `index` (app core) | 291.56 kB | 77.42 kB | Inicial |
| `vendor-react` | 223.05 kB | 70.88 kB | Inicial |
| `vendor-supabase` | 210.15 kB | 54.47 kB | Inicial |
| `vendor-motion` | 127.89 kB | 42.02 kB | Inicial |
| `vendor-sentry` | 99.70 kB | 33.67 kB | Inicial |
| `index.css` | 117.06 kB | 17.90 kB | Inicial |
| Fontes Geist (`.woff2`) | 58.40 kB | — | Inicial (local) |

- **Custo inicial no mobile (sem Dashboard):** cerca de **~296 kB gzipados** de JS + CSS (+ fontes) antes da interatividade completa. Em um 4G congestionado ou celular Android de entrada, o parse/execução de `~1,05 MB` de JS descomprimido adiciona latência perceptível.
- **Ganhos rápidos de performance sem trocar de stack:**
  1. **Carregar Sentry de forma assíncrona** (dynamic `import('@sentry/react')` após o primeiro render) → economiza ~34 kB gzip no caminho crítico.
  2. **Usar `<LazyMotion features={domAnimation}>` + `m.div`** no lugar de `motion.div` completo → pode reduzir `vendor-motion` em ~40–50%.
  3. **Remover `@import` morto do Google Fonts** (`src/index.css:1`).
  4. **Manter `AdminPanel` / `UnitSettingsPanel` lazy** (já estão atrás do `AdminAccessModal` lazy) e tornar `VoiceAssistantBar` lazy apenas quando o usuário ativar o assistente.

---

## 6. Plano de Ação Priorizado (Roadmap Sugerido)

### P0 — Correções Imediatas (Alto impacto, baixo esforço)
1. **Corrigir gravação de áudio no iOS Safari (`src/hooks/useExtraction.ts`):** incluir `'audio/mp4'` em `getSupportedAudioMimeType()` e enviar `audioBlob.type` (em vez de `mimeType` vazio) para `handleAudioExtraction`.
2. **Corrigir CORS em produção (`scientiam.app.br`):** definir `ALLOWED_ORIGINS` nos secrets do Supabase e unificar `_shared/cors.ts` em todas as Edge Functions (incluindo `https://www.scientiam.app.br`, `https://scientiam.app.br` e `http://127.0.0.1:3000`).
3. **Endurecer segurança rápida:** tornar `TELEGRAM_WEBHOOK_SECRET` obrigatório (fail-closed), mover `GEMINI_API_KEY` para o header `x-goog-api-key`, remover `@import` do Google Fonts em `src/index.css:1` e adicionar HSTS no `vercel.json`.
4. **Liberar galeria + câmera no mobile (`EntrySection.tsx`):** remover `capture="environment"` (ou oferecer botões separados "Câmera" e "Galeria") para permitir upload de prints e fotos salvas.

### P1 — Transformação Mobile-First & PWA (Principal ganho para o usuário final)
5. **Bottom Navigation Bar + Header compacto no mobile:** liberar ~130px de altura útil no smartphone, eliminando o scroll horizontal das abas no topo.
6. **PWA instalável + Modo Mercado offline:** adicionar ícones `192x192` e `512x512` (maskable) + `apple-touch-icon`, corrigir UTF-8 em `manifest.webmanifest`/`sw.js`, adicionar `viewport-fit=cover` + `safe-area-inset` e implementar cache de App Shell + fila/cache de leitura da lista de compras no Service Worker (ou `vite-plugin-pwa`).
7. **Ergonomia de toque e fim do auto-zoom iOS:** padronizar botões/checkboxes/inputs mobile para altura mínima de `44px` (`min-h-11`) e `text-base` (16px) no mobile; substituir `<datalist>` por chips tocáveis; converter tabela de movimentações em cards no mobile e remover `layout` animation de `InventoryCard`.
8. **Pipeline de foto amigável à RAM mobile:** trocar `FileReader.readAsDataURL` por `createImageBitmap`/`URL.createObjectURL` e ler o MIME real retornado pelo canvas (`image/webp` com fallback `image/jpeg`).

### P2 — Evolução de IA, Código e Performance
9. **Leitor de Código de Barras (EAN) e QR de NFC-e:** cadastro instantâneo consultando `dicionario_produtos` antes de acionar a IA.
10. **Resiliência e telemetria da IA:** adicionar `AbortController` real no cliente (`geminiService.ts`) e `AbortSignal.timeout` no servidor (`extract-inventory`), atualizar fallback para `gemini-2.5-flash-lite` e persistir `usageMetadata` (tokens/latência/modelo).
11. **Qualidade de código e refatoração:** ativar `strict: true` no `tsconfig.json`, adicionar ESLint (ou Biome) no CI, fatiar `ShoppingList.tsx` movendo o checkout do carrinho para uma RPC transacional, unificar `components/ui` em `src/`, e adicionar projeto mobile (ex.: Pixel 7 / iPhone 14) no Playwright E2E.
12. **Otimização de bundle mobile:** lazy-load do Sentry e migração para `LazyMotion` (`domAnimation`).
