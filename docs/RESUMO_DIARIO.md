# Resumo Diario

## 2026-12-16

- Correções de mobile validadas no emulador **iPhone 17 Pro (`402 × 874` + teclado `402 × 440`)** (`docs/RELATORIO_MOBILE_IPHONE17PRO_2026-12-16.md`):
  - Aplicado `createPortal(..., document.body)` + rolagem segura com teclado aberto (`overflow-y-auto overscroll-contain` e `z-[110]+`) em `AuthOverlay.tsx`, `BarcodeScannerModal.tsx`, `TriageModal.tsx`, `UserProfileModal.tsx`, `AdminAccessModal.tsx`, `AiConsentModal.tsx` e `ConfirmModal.tsx`.
  - Melhorado `Auth.tsx` com `autoComplete`, `inputMode`, `enterKeyHint` e área de toque `40×40px` no botão de mostrar senha.
  - Em `TriageModal.tsx`, fixada apenas a barra superior compacta e movidos `LOCAL PADRÃO DO LOTE`, ações e filtros para dentro da área rolável.
  - Removido o FAB flutuante de microfone sobre o conteúdo no mobile (`VoiceAssistantBar.tsx`) e integrado o botão de voz diretamente no `MainHeader.tsx`.
  - Removido `position: absolute` das ações de `InventoryCard.tsx`, eliminando a sobreposição com o badge `QTD`.
- Implementação completa da **Issue #54** (`P0`, `P1` e `P2`), baseada em `docs/ANALISE_PROJETO_2026-12-16.md`:
  - **P0 (Críticos):** corrigido envio de áudio no iOS Safari (`audio/mp4` + `audioBlob.type` em `useExtraction.ts`), unificado CORS em `supabase/functions/_shared/cors.ts` com `scientiam.app.br` e `ALLOWED_ORIGINS`, tornado `telegram-webhook` fail-closed com comparação em tempo constante, movida `GEMINI_API_KEY` para header `x-goog-api-key`, removido `@import` morto de Google Fonts em `src/index.css`, adicionado HSTS no `vercel.json` e liberada escolha de galeria + câmera no mobile (`EntrySection.tsx`).
  - **P1 (Mobile-First & PWA):** compactado `MainHeader.tsx` para 1 linha no mobile (eliminando abas duplicadas no topo), aprimorada `MobileBottomNav.tsx` com `safe-area-inset-bottom`, gerados ícones PWA (`public/icons/*.png` + `icon.svg`), atualizado `manifest.webmanifest` / `index.html` (`viewport-fit=cover`, `apple-touch-icon`), adicionado cache de App Shell em `public/sw.js` e cache offline da lista de compras em `useShoppingList.ts`, ampliados alvos de toque (`>= 44px`), corrigido auto-zoom iOS (`text-base sm:text-sm`), substituído `<datalist>` por chips tocáveis, criada visualização mobile em cards para movimentações no `InventoryDashboard.tsx`, removida animação `layout` de `InventoryCard.tsx` e otimizada compressão de imagem via `createImageBitmap` / `URL.createObjectURL` em `src/lib/utils.ts`.
  - **P2 (IA, Código e Performance):** criado leitor de Código de Barras (EAN) / QR de NFC-e (`BarcodeScannerModal.tsx` + `barcodeLookup.ts` com consulta local em `dicionario_produtos` e Open Food Facts), adicionados `AbortController` real no cliente (`geminiService.ts`), `AbortSignal.timeout(22s)` no servidor (`extract-inventory`), cadeia `gemini-2.5-flash` → `gemini-2.5-flash-lite` e telemetria de tokens/latência + RPC transacional `concluir_carrinho_mercado` (migration `20261216100000_ai_telemetry_and_market_checkout_rpc.sql`), refatorados `ShoppingList.tsx` e `AdminPanel.tsx` (`AdminInviteEmailForm.tsx`), unificado `components/ui` em `src/components/ui`, ativado `strict: true` no `tsconfig.json`, adicionado ESLint (`eslint.config.js` + CI), lazy-load do Sentry, `LazyMotion` (`domAnimation`) e projeto `mobile-chromium` (`Pixel 7`) no `playwright.config.ts`.

## 2026-12-08

- Simplificado o `Onboarding.tsx` quando o usuário entra via link de convite (`?convite=`): exibe um card único focado em **Solicitar acesso à unidade** com o campo **Seu nome** dentro do mesmo formulário, botão primário **Solicitar Acesso** destacado, validação visível caso o nome não seja preenchido (em vez de retorno silencioso) e **Criar minha Unidade** recolhido por padrão.

- Melhorada a mensagem do e-mail de convite (`supabase/functions/send-unit-invite/index.ts` e fallback `mailto:` em `src/components/AdminPanel.tsx`) orientando o novo integrante a usar primeiro a opção **"Criar Conta"** (e-mail + senha) antes de solicitar acesso.
- Ajustado `src/components/Auth.tsx` (e mensagem em `src/components/AuthOverlay.tsx`) para abrir automaticamente na aba **"Criar Conta"** quando o usuário acessa via link com `?convite=`.

## 2026-12-07

- Adicionado envio automático de convite por e-mail no painel da unidade (`src/components/AdminPanel.tsx` + Edge Function `supabase/functions/send-unit-invite/index.ts`), com campo editável para o link do sistema (padrão `https://www.scientiam.app.br/`), nome e e-mail do convidado, geração automática de link `?convite=<codigo>` e fallback `mailto:` caso `RESEND_API_KEY` não esteja configurada.
- Adicionada captura automática do parâmetro `?convite=` no carregamento/login (`src/lib/inviteLink.ts`, `src/components/AuthOverlay.tsx` e `src/components/Onboarding.tsx`), preenchendo o código de convite para o usuário apenas solicitar acesso e aguardar aprovação do administrador.

## 2026-12-04

- Exibida discretamente a versão do aplicativo (`APP_VALIDATION_VERSION`) no rodapé da tela de login em `src/components/AuthOverlay.tsx`.
- Corrigida a RPC `listar_movimentacoes_unidade` (migration `20261204191500_fix_listar_movimentacoes_membros_unidades.sql` corrigindo o nome da tabela para `public.membros_unidades` e migration `20261204191000` com casts explícitos e backfill de `user_id` para Roberto).
- Adicionado log de aviso (`logger.warn`) em `fetchRecentInventoryMovements` (`src/repositories/movementRepository.ts`) quando a RPC falha antes de recorrer ao fallback.
- Reestruturado o `InventoryDashboard.tsx` com a tabela de **Retiradas e Movimentações** em largura total e os cards **Reposição Sugerida** e **Linha do Tempo** recolhidos por padrão.

## 2026-11-26

- Criado o painel interativo `OrdoDomus-Iniciar.ps1` na raiz do projeto no padrao visual solicitado (`Controle do Servico` com opcoes `[1] Iniciar servico e abrir no Chrome`, `[2] Abrir no Chrome`, `[3] Parar servico (baixar)` e `[0] Sair`).
- O script resolve automaticamente o Node.js via `fnm` quando executado fora do perfil interativo, gerencia o Frontend Vite em `http://127.0.0.1:3000` em segundo plano e valida/inicia o Backend Supabase (healthcheck automatico para Supabase Cloud ou `supabase start`/`stop` quando configurado localmente).
- Atualizado `README.md` com as instrucoes atuais de execucao e variaveis `.env.local`, e atualizada a versao de validacao para `V-20261126-19:32:00`.
- Corrigida a selecao do executavel do Chrome (`Select-Object -First 1`) em `OrdoDomus-Iniciar.ps1` para evitar desempacotamento escalar do PowerShell (`$chromeCandidates[0]` retornando `'C'` quando apenas um caminho de Chrome existe).
- Investigada e resolvida a lentidao/travamento de carregamento nas abas `Inventario` e `Consumo` em unidade recem-criada vazia:
  - Removido o `await` direto dentro de `supabase.auth.onAuthStateChange` em `useAuth.ts` (evitando bloqueio interno do `GoTrueClient` e recarregamentos redundantes ao alternar foco da janela/aba) e estabilizada a referencia de `unidadeAtiva`.
  - Corrigido o estado `isInventoryLoading` preso quando uma recarga silenciosa concorria com uma carga ativa em `useInventory.ts`, adicionado reaproveitamento instantaneo da consulta ja carregada na troca entre `Entrada`, `Inventario` e `Consumo`, e adicionado `AbortController` de 8s em `fetchInventoryPage` (`inventoryRepository.ts`).
  - Refinados os estados de carregamento (skeletons) e vazio contextual de `InventoryList.tsx` (diferenciando unidade vazia vs busca sem resultados, com acao direta para `Entrada` e ocultacao do rodape `Mostrando 0-0 de 0` / filtros secundarios quando a unidade ainda nao possui itens).
- Atualizada a versao de validacao para `V-20261126-20:49:00`.
- Implementado o Lote 4 da auditoria de seguranca:
  - Criada migration `20261126204500_lote4_atomic_ai_quota_rpc.sql` (`consumir_cota_ia` com `pg_advisory_xact_lock`) eliminando race condition TOCTOU no rate limit de IA.
  - Removido `// @ts-nocheck` da Edge Function `extract-inventory`, adicionada validacao de origens permitidas (`ALLOWED_ORIGINS` / CORS restrito), delimitadores anti-prompt-injection e sanitizacao de limites nas respostas do Gemini, com novos testes em `limits.test.ts`.
  - Criado `vercel.json` com cabecalhos HTTP de seguranca (`Content-Security-Policy`, `X-Frame-Options`, `X-Content-Type-Options`, `Referrer-Policy`, `Permissions-Policy`).
- Implementado o Lote 3 da auditoria de seguranca e build:
  - Movidos `vite`, `@vitejs/plugin-react` e `@tailwindcss/vite` para `devDependencies` em `package.json`, padronizado `"name": "ordo-domus"`, ajustado `"dev"` padrao para `127.0.0.1` (`"dev:lan"` separado), tornado `"clean"` multiplataforma e corrigidas vulnerabilidades de `npm audit`.
  - Configurado `manualChunks` em `vite.config.ts` (`vendor-react`, `vendor-supabase`, `vendor-sentry`, `vendor-charts`, `vendor-motion`) e definido `<html lang="pt-BR">` em `index.html`.
- Implementado o Lote 2 da auditoria de seguranca e integridade de dados:
  - Criada migration `20261126203000_lote2_soft_delete_unique_and_atomic_audit.sql` substituindo `unique_item_location` por indice unico parcial em itens ativos (`WHERE deletado_em IS NULL`), endurecendo a imutabilidade e autoria (`user_id = auth.uid()`) de `movimentacoes_inventario` e criando as RPCs transacionais `editar_item_inventario`, `excluir_item_inventario` e `concluir_item_compra_manual`.
  - Corrigido o scrubber do Sentry em `src/lib/observability.ts` (`imagebase64`, `audiobase64`, `codigo_convite`, `apikey` em minusculas) com cobertura em `src/lib/observability.test.ts`.
  - Conectadas as mutacoes atomicas em `inventoryMutationRepository.ts`, `inventoryService.ts` e `shoppingService.ts`.
- Atualizada a skill Impeccable para `v4.11.1`.
- Implementado o Lote 1 da auditoria de seguranca:
  - Criada migration `20261126201500_lote1_harden_access_invites_and_rls.sql` adicionando `unidades.codigo_convite` rotacionavel, removendo `public.membros_unidades_view`, removendo policies de insert direto em `unidades`/`membros_unidades`, criando RPCs `criar_unidade_com_admin`, `solicitar_acesso_por_convite` e `obter_ou_regenerar_codigo_convite`, restringindo escrita em `lista_compras` a `admin`, protegendo `rejeitar_membro` contra remocao de admins, aplicando `CHECK` constraints e revogando `EXECUTE` de `public, anon`.
  - Criado `src/repositories/unitGovernanceRepository.ts` (+ testes unitarios) e atualizados `Onboarding.tsx` e `AdminPanel.tsx` com suporte a rotacao de codigo de convite.

## 2026-11-25

- Realizada auditoria tecnica completa do aplicativo (Front-End, Back-End/Banco de Dados e Seguranca).
- Criada a issue GitHub #42 (`Bug - Corrigir sobrescrita no desfazer consumo e preservacao de datas vencidas em formatarData`) e implementadas as correcoes:
  - Ajuste atomico de quantidade por delta (`-1` / `+1`) no consumo e no desfazer consumo via migration `20261125200000_atomic_inventory_quantity_delta.sql` (`ajustar_quantidade_inventario`), com fallback seguro lendo o saldo atual no banco e cobertura em `src/services/inventoryService.test.ts`.
  - Correcao em `formatarData` (`src/lib/utils.ts`) para preservar anos passados explicitos (`DD/MM/YYYY`, `DD/MM/YY`, `MM/YYYY` e `YYYY-MM-DD`), evitando mascarar itens ja vencidos, com cobertura em `src/lib/utils.test.ts`.
- Ajustada a reconciliacao de `unidadeAtiva` em `useAuth.ts` para limpar automaticamente referencias obsoletas do `localStorage` quando nao houver unidades ativas.
- Liberado o acesso ao `SaasAdminDashboard` em `WorkspaceContent.tsx` e `MainHeader.tsx` mesmo quando nao existe nenhuma unidade cadastrada (`unidadeAtiva = null`).
- Executado reset cirurgico dos dados no Supabase (`OrdoDomus-DB`) sob solicitacao do proprietario: zeradas as tabelas operacionais (`unidades`, `membros_unidades`, `itens_inventario`, `movimentacoes_inventario`, `lista_compras`, `dicionario_produtos`, `importacoes_pendentes`, `importacoes_cupons`, `importacoes_fontes`, `ai_extraction_events`) e removidas as 4 contas de teste, preservando integralmente a conta do proprietario e `public.system_admins`.
- Atualizada a versao temporaria de validacao para `V-20261125-20:12:00`.
- Validacoes: `npm run lint` e `npm test` (5 arquivos, 31 testes) passaram sem erros.

## 2026-06-11

- Investigado erro do GitHub Actions no passo `Checkout`: `--use-system-ca is not allowed in NODE_OPTIONS`.
- Corrigido o workflow de CI removendo `NODE_OPTIONS: --use-system-ca` do ambiente global do job, evitando que `actions/checkout@v4` falhe antes do `setup-node`.

## 2026-06-06

- Criada a issue GitHub #40 para refinar o layout da aba Entrada apos avaliacao visual do usuario.
- A box `Nova Entrada` ganhou icone representativo de entrada de itens e passou a ocupar mais largura no desktop, reduzindo abreviacao de botoes e inputs.
- A tabela de `Historico Recente` passou a usar largura fixa, com primeira coluna reduzida e textos longos truncados com tooltip.
- Atualizada a versao temporaria de validacao para `V-20260606-19:11:37`.
- Ajustada a proporcao do `Historico Recente` para dar mais largura a coluna `Item` e reduzir a coluna `Detalhes`; versao de validacao atualizada para `V-20260606-19:24:13`.
- Ajustada novamente a proporcao do `Historico Recente` para `45% / 30% / 15%`; versao de validacao atualizada para `V-20260606-19:28:48`.
- Iniciada a implementacao da issue GitHub #24 para exibir nome e e-mail de membros e solicitantes no painel administrativo da unidade.
- Criada migration `20260606103000_user_profiles_for_unit_members.sql` com tabela `public.perfis`, trigger de sincronizacao com `auth.users`, backfill de usuarios existentes, RLS de perfil proprio e RPCs `listar_membros`/`listar_pendentes` retornando `nome` e `email`.
- `AdminPanel` passou a priorizar nome/e-mail e manter `user_id` truncado apenas como fallback tecnico.
- `Onboarding` passou a solicitar nome de exibicao antes de criar unidade ou solicitar acesso.
- Seed e E2E autenticado foram preparados para validar perfil do usuario seed no painel admin.
- O fixture E2E de salvamento de Inventario por Foto passou a usar imagem unica por execucao para nao bater no historico de fonte ja importada.
- Atualizada a versao temporaria de validacao para `V-20260606-18:51:01`.

## 2026-06-05

- Criada e fechada a issue GitHub #35 para exibir uma versao temporaria de validacao no app.
- Adicionada versao temporaria de validacao no cabecalho, abaixo do e-mail do usuario, no formato `V-AAAAMMDD-HH-MM-SS`; versao atual: `V-20260605-14-09-04`.
- Validacoes da melhoria: `npm run lint` e `npm run build` passaram; app local carregou em `http://localhost:3000/`, com exibicao da versao condicionada ao usuario autenticado.
- Criada a issue GitHub #36 para melhoria futura: incluir hash curto do Git junto da versao de validacao exibida no cabecalho.
- Criada e fechada a issue GitHub #37 para refinar o visual da Triagem de Importacoes, reduzindo excesso de cores nos cards.
- A triagem passou a usar cards neutros com barra lateral discreta para o nivel de match, badges mais suaves, status textual separado do titulo e acao `Salvar` em azul, mantendo `Descartar` como acao secundaria/destrutiva discreta.
- Atualizada a versao temporaria de validacao para `V-20260605-14-19-54`.
- Ajustado o helper E2E autenticado para selecionar a unidade seed quando o login cair na tela intermediaria de selecao de unidade.
- Validacoes do refinamento da triagem: `npm run lint`, `npm run build`, `npm run test:e2e:seed` e `npx playwright test tests/e2e/authenticated-workflows.spec.ts -g "inventario por foto usa IA mockada"` passaram.
- Criada e fechada a issue GitHub #38 para investigar lentidao/travamento na Triagem de Importacoes.
- Verificado o Supabase com `node --use-system-ca`: REST root respondeu `401` em 435ms, login E2E respondeu em 282ms, consulta de unidades em 297ms e consulta de triagem em 71ms, indicando banco respondendo no momento do teste.
- Corrigido risco de processamento indefinido ao salvar triagem: RPCs de gravacao `efetivar_importacao_cupom` e `upsert_inventario` passaram a usar timeout de 20s com `AbortController`, liberando a UI e exibindo mensagem quando exceder o limite.
- O toast de erro ao efetivar item de triagem passou a exibir a mensagem real do erro/timeout.
- Adicionado E2E autenticado para salvar item de Inventario por Foto na triagem e validar que o card sai da tela apos sucesso.
- Atualizada a versao temporaria de validacao para `V-20260605-14-38-12`.
- Validacoes do bug #38: `npm run lint`, `npm run build`, `npm run test:e2e:seed` e `npx playwright test tests/e2e/authenticated-workflows.spec.ts -g "triagem salva item de foto"` passaram.
- Criada e fechada a issue GitHub #39 para corrigir a regra/formato da versao de validacao: sempre que o Codex alterar qualquer codigo do APP, atualizar o carimbo no formato `V-AAAAMMDD-HH:MM:SS`, independente de commit ou envio para Git.
- Atualizada a versao temporaria de validacao para `V-20260605-21:33:14`.
- Tema claro/escuro da issue GitHub #33 foi avaliado e aprovado pelo usuario; issue fechada apos aceite funcional/visual.

## 2026-06-04

- Criada a issue GitHub #32 para ajustes de UX: orientar organizacao manual de arquivos importados e trocar o icone principal de administracao da unidade para configuracoes.
- Os toasts de sucesso de cupom e Inventario por Foto passaram a orientar o usuario a mover o arquivo original para a pasta de importados apos a leitura.
- O botao admin da tela principal passou de icone de compartilhamento para icone de configuracoes, mantendo o acesso ao mesmo modal da unidade.
- Criada e atualizada a issue GitHub #33 para avaliar tema claro/escuro: auditadas cores fixas por componente, registrado risco por superficie e proposta uma implementacao faseada sem ativar dark mode ainda.
- Iniciada a Fase 0 da issue #33: criado `useThemePreference` com suporte a `light`, `dark` e `system`, persistencia local por usuario, deteccao de `prefers-color-scheme` e aplicacao controlada da classe `.dark`, mantendo `light` como padrao seguro enquanto a UI nao foi convertida.
- Implementada a Fase 1 da issue #33: adicionado seletor de tema `Automatico`, `Claro` e `Escuro` no painel de configuracoes da unidade, reaproveitando a persistencia local da Fase 0 e validando persistencia por reload no E2E.
- Implementada a Fase 2 da issue #33: convertidos shell global, header, login, onboarding, estados iniciais, entrada, historico recente e configuracoes minimas do modal para suporte visual a tema escuro.
- Implementada a Fase 3 da issue #33: convertidos cards/lista de inventario, filtros, paginacao, lista de compras, locais zerados, grupos de reposicao e dashboard operacional para suporte visual a tema escuro.
- Implementada a Fase 4 da issue #33: convertidos triagem de importacoes, modais criticos, consentimento de IA, painel administrativo da unidade e dashboard SaaS para suporte visual a tema escuro.
- Implementada a Fase 5 da issue #33: refinado `aria-label` do fechamento do modal administrativo, ajustado fallback lazy para tema escuro, ampliado E2E para validar `Automatico` com sistema escuro e geradas capturas desktop/mobile de validacao visual em `test-results/theme-phase5`.
- Corrigida a issue #34: o contador de quantidade dos cards de Inventario/Consumo em tema escuro deixou de usar cor inline quase preta e passou a usar combinacao dark-aware com alto contraste.
- Criada a issue GitHub #31 para o bug em que o Inventario por Foto nao avisava quando a mesma imagem ja havia sido lida anteriormente.
- Criada e aplicada a migration `20260604120500_create_import_source_history.sql`, adicionando a tabela `importacoes_fontes` para historico persistente por unidade, origem e hash da fonte.
- O fluxo de Inventario por Foto passou a consultar esse historico antes de chamar a IA, exibindo o aviso `Esta foto ja foi lida em...` com acao `Importar novamente`, espelhando a protecao ja existente no fluxo de cupom.
- Mantida a protecao de duplicata ainda pendente em `importacoes_pendentes`, avisando separadamente quando a mesma foto continua aberta na triagem.
- Atualizado o E2E autenticado de Inventario por Foto para validar imagem unica por execucao, descarte da triagem e reimportacao do mesmo arquivo com alerta historico.
- Validacoes: `npm run supabase:migrations:dry-run`, `npm run supabase:migrations:push`, `npm run lint`, `npm test`, `npm run build` e `npm run test:e2e` passaram; Playwright executou 13 testes com sucesso.

## 2026-06-03

- Corrigido bug reportado nos inputs de local do Inventario por Foto: o autocomplete nativo do navegador foi desativado para `Cômodo da foto`, `Armário/local` e `Prateleira/caixa`, evitando sugestoes antigas/irrelevantes como nomes de produtos.
- Adicionadas sugestoes internas por `datalist` a partir dos locais ja usados no inventario da unidade, com filtro de armarios por comodo e de caixas/prateleiras por comodo + armario.
- A aba Entrada passou a carregar inventario tambem para alimentar as sugestoes de local do Inventario por Foto.
- Criada e fechada a issue GitHub #30 (`Bug - Autocomplete estranho nos locais do Inventario por Foto`) apos validacao.
- Validacoes da correcao dos inputs de local: `npm run lint`, `npm test`, `npm run build` e `npm run test:e2e` passaram; Playwright executou 13 testes com sucesso.
- Revisado o plano inicial `plans/implementation_plan_name.md` da issue GitHub #24 (`Melhoria - Exibir nome e e-mail dos membros da unidade`).
- Atualizado `plans/implementation_plan_name-v1.md` como revisao consolidada, comparando o plano inicial com o estado atual de `AdminPanel`, `Onboarding`, `useAuth`, tipos de dominio e RPCs `listar_membros`/`listar_pendentes`.
- Recomendado fechar a decisao de nomenclatura em `public.perfis`, restringir leitura de perfis por proprio usuario/unidade em comum/RPC autorizada e evitar leitura global autenticada de todos os perfis.
- Mantido o trabalho em modo diagnostico: sem implementacao de frontend, sem migration aplicada e sem atualizacao de issue no GitHub.
- Criado `plans/Implementation_plan_images-v1.md` com plano tecnico para inventario por foto de local, reaproveitando triagem de NFC-e/cupom, adicionando modo `snapshot`, confianca por item, validade oportunista, rate limit, consentimento e alternativas futuras como video, foto+audio e codigo de barras.
- Avaliada a versao inicial `plans/Implementation_plan_images.md`, preservando o brainstorming e recomendando a v1 como plano de execucao por separar MVP de evolucoes e detalhar banco, backend, frontend, triagem e testes.
- Criadas as issues GitHub #25 a #29 para as fases do Inventario por Foto.
- Criado checkpoint Git `6048a3e` antes de iniciar as fases planejadas.
- Implementada a Fase 1 do Inventario por Foto: migration `20260603213000_snapshot_import_metadata.sql` adicionou `snapshot` ao rate limit de IA e metadados de origem/confianca/local sugerido em `importacoes_pendentes`.
- Migration da Fase 1 aplicada no Supabase e validada com `npm run supabase:migrations:dry-run`, retornando `Remote database is up to date`.
- Implementada a Fase 2 do Inventario por Foto: Edge Function `extract-inventory` passou a aceitar `mode=snapshot`, com schema JSON estruturado, prompt especifico para foto de local, limite proprio e testes de payload.
- Validacoes da Fase 2: `npm test -- --run supabase/functions/extract-inventory/limits.test.ts` passou com 7 testes e `npm run lint` passou.
- Edge Function `extract-inventory` redeployada no Supabase para disponibilizar o modo `snapshot`.
- Implementada a Fase 3 do Inventario por Foto: adicionado consentimento `snapshot`, service `extractInventoryDataFromSnapshot`, hook `useSnapshotImport`, compressao de imagem com limite 1400 x 1600 px e botao "Inventario por Foto" na tela de entrada.
- A captura de Inventario por Foto grava candidatos em `importacoes_pendentes` com origem `snapshot`, hash/metadados de origem, confianca, validade sugerida e local sugerido.
- Validacao da Fase 3: `npm run lint` passou.
- Implementada a Fase 4 do Inventario por Foto: a triagem passou a exibir origem do item, confianca, observacao da IA, marca/codigo quando disponiveis, validade sugerida e local sugerido.
- O modal foi renomeado para `Triagem de Importações`, preservando o fluxo de cupom e adicionando leitura visual clara para itens de foto.
- Validacao da Fase 4: `npm run lint` passou.
- Implementada a Fase 5 do Inventario por Foto: E2E autenticado passou a cobrir o fluxo mockado de `snapshot`, com criacao de triagem pendente, origem Foto, confianca e validade sugerida.
- Ajustados testes antigos para o novo titulo `Triagem de Importações` e para evitar ambiguidade entre a aba Inventario e o botao `Inventario por Foto`.
- Validacoes finais da Fase 5: `npm run lint`, `npm test`, `npm run build` e `npm run test:e2e` passaram; Playwright executou 13 testes com sucesso.

## 2026-05-23

- Continuada a issue GitHub #15 (`P0 - Consolidar migrations Supabase`).
- Criada a migration inicial idempotente `20260501000000_initial_schema_baseline.sql` para substituir `CriarSQL.sql` como bootstrap manual de ambientes novos.
- A baseline cria tabelas, view, indices, constraint base, RLS e policies minimas sem recriar as policies legadas de escrita ampla que foram endurecidas em `20260519150000_harden_rls_roles.sql`.
- Validadas as migrations Supabase: antes da aplicacao, `migration list` mostrava `20260501000000` apenas em Local e `db push --dry-run` bloqueava por migration local anterior a ultima remota.
- Aplicada a baseline no Supabase com `supabase db push --include-all`; a execucao foi idempotente e reportou objetos existentes como `skipping`.
- Apos aplicacao, `npm run supabase:migrations:list` mostrou `20260501000000` e todas as migrations posteriores alinhadas em Local e Remote.
- Validacao final pos-reconciliacao: `npm run supabase:migrations:dry-run` retornou `Remote database is up to date`.
- Atualizadas as docs operacionais de Supabase e o arquivo unico `docs/supabase/SQL_MUDANCAS.md` com comandos, estado e observacoes da consolidacao.
- Iniciada a issue GitHub #16 (`P1 - Adicionar rate limit na Edge Function de IA`).
- Criada migration `20260523100000_ai_extraction_rate_limits.sql` com tabela `ai_extraction_events`, RLS para admins aprovados, indices de janela e limpeza operacional de eventos antigos.
- Edge Function `extract-inventory` passou a validar tamanho, MIME e limite por usuario/unidade/modo antes de chamar Gemini; limites padrao: texto 20/10min e 4000 caracteres, audio 8/h e 7.5 MB, cupom 12/h e 6 MB.
- Frontend ajustado para preservar mensagens especificas de limite, formato e payload retornadas pela Edge Function.
- Adicionados testes unitarios para caminho feliz de cupom, bloqueio de MIME de audio invalido, bloqueio de texto acima do limite, normalizacao de MIME e tamanho base64.
- Migration de rate limit aplicada no Supabase, Edge Function redeployada e `npm run supabase:migrations:list` confirmou `20260523100000` alinhada em Local e Remote.
- Iniciada a issue GitHub #17 (`P1 - Ativar E2E autenticado com seed no ambiente local/CI`).
- Playwright passou a carregar `.env.local` e `.env.e2e.local`, mantendo testes autenticados skipados explicitamente quando `E2E_USER_EMAIL`/`E2E_USER_PASSWORD` nao existem.
- Seed E2E ampliado para Lista de Compras, incluindo item manual `E2E Pilha AA` alem dos dados de inventario, dicionario e triagem.
- Criado helper de login autenticado e nova spec `authenticated-workflows.spec.ts`, cobrindo Cupom com IA mockada, Triagem criada, Lista de Compras e insercao manual.
- CI passou a instalar Chromium e rodar Playwright quando variaveis publicas Supabase estiverem presentes; seed autenticado roda apenas com `E2E_SUPABASE_SERVICE_ROLE_KEY` e `E2E_USER_PASSWORD`.
- Documentado o fluxo local/CI em `docs/testing/E2E_AUTHENTICATED.md`, com variaveis, comandos, dados seed e comportamento de skip.
- Validacao sem credenciais autenticadas: `npm run test:e2e` passou com 3 testes publicos e 7 skips autenticados explicitos.
- Corrigida a validacao autenticada local da issue #17: `npm run test:e2e:seed` agora usa `node --use-system-ca`, aceita schema sem `unidades.codigo_convite` via fallback por nome/id e remove fisicamente itens seed `E2E %` do inventario para evitar colisao com `unique_item_location`.
- Ajustados testes E2E autenticados para seletores menos frageis, arquivo de cupom com imagem unica por execucao e item manual unico por execucao.
- Validacao autenticada real executada com `.env.e2e.local`: `npm run test:e2e:seed` passou e `npm run test:e2e` passou com 10 testes.
- Iniciada a issue GitHub #20 (`P2 - Implementar consentimento e privacidade para IA`).
- Adicionado consentimento local antes de enviar texto, audio ou imagem de cupom para a Edge Function de IA, com aceite persistido por usuario no `localStorage`.
- Documentada a retencao dos fluxos de IA em `docs/security/AI_PRIVACY_CONSENT.md` e atualizadas as analises de seguranca/requisitos.
- Iniciada a issue GitHub #21 (`No Dashboard SAAS`).
- Criada e aplicada a migration `20260523143000_saas_admin_dashboard_details.sql` com RPCs globais restritas a `system_admins` para snapshot SaaS, ativacao/inativacao de usuarios e aprovacao de convites.
- Dashboard SaaS passou a ter cards clicaveis e modais para unidades/membros, usuarios ativos, usuarios inativos, inventario global com filtros e convites pendentes com acao de aceite.
- Validado estado remoto das migrations: `npm run supabase:migrations:dry-run` retornou `Remote database is up to date` e `migration list` mostrou `20260523143000` em Local/Remote.
- Iniciada a issue GitHub #19 (`P2 - Criar tela de configurações da unidade`).
- Criada e aplicada a migration `20260523150000_unit_settings.sql` com RPC `atualizar_configuracao_unidade`, restrita a admins aprovados da unidade.
- Modal de administracao passou a incluir configuracoes basicas da unidade, edicao de nome, dados de governanca e espaco para preferencias futuras.
- Edicao de nome atualiza `unidadeAtiva`, lista de unidades e persistencia local sem recarregar o app.
- Iniciada a issue GitHub #18 (`P2 - Aplicar lazy load em telas pesadas`).
- Aplicado `React.lazy`/`Suspense` para `InventoryDashboard`, `SaasAdminDashboard`, `TriageModal` e `AdminAccessModal`.
- Build passou a separar chunks para dashboard operacional, dashboard SaaS e modais administrativos, reduzindo o JS inicial carregado.
- Criada a issue GitHub #23 para o bug em que o modal de configuracoes da unidade podia ficar preso em carregamento na area de acessos/membros.
- Corrigidos `AdminPanel` e `UnitSettingsPanel` com timeout, `try/catch/finally` e retorno visual acionavel, evitando spinner infinito e botao `Salvar` preso em processamento.
- Atualizado o E2E autenticado da configuracao da unidade para validar carregamento do painel de acessos e retorno do botao `Salvar` ao estado habilitado.
- Reaberta a issue #23 apos novo relato de spinner persistente; o timeout foi reforcado com `Promise.race` independente da propagacao de abort do Supabase.
- Adicionado E2E autenticado simulando `listar_membros` pendurado, validando que o spinner some e aparece a acao `Tentar novamente`.
- Ajustado o modal de administracao/configuracoes da unidade para ter scroll vertical real limitado a `100dvh`, evitando que o conteudo inferior fique fora da viewport em telas menores.
- Criada a issue GitHub #24 para melhoria funcional: capturar/gerenciar nome de usuario e exibir nome/e-mail dos membros e solicitantes no modal de acesso da unidade.

## 2026-05-22

- Corrigida normalizacao de validade antes da persistencia: entradas como `31/12` agora sao gravadas como data brasileira completa com o ano atual nos fluxos de entrada manual, triagem de cupom e RPCs de inventario.
- Adicionado teste unitario cobrindo o caso `31/12` sem ano informado.
- Usuario validou importacao de cupom, edicao inline, soma de itens iguais, aceite em massa de Smart Matches, bloqueio de duplicidade pendente e ajuste de datas.
- Criada migration `importacoes_cupons` para manter historico de hashes ja importados mesmo apos a triagem ser efetivada; frontend passa a avisar quando um cupom ja triado for importado novamente e oferece acao explicita para reimportar.
- Migration `20260522113000_create_receipt_import_history.sql` aplicada no Supabase; `npx supabase migration list` sincronizado e `npx supabase db push --dry-run` retornou `Remote database is up to date`.
- Usuario validou o fluxo de reimportacao de cupom ja triado: o app informa data/hora da importacao anterior e questiona se deve importar novamente.
- Iniciada issue #2 de captura de audio nativa: fluxo `MediaRecorder` ganhou deteccao de suporte do navegador, timer visivel, limite automatico de 60s, limpeza de tracks/timers e tratamento explicito de erro de gravacao/leitura.
- Usuario validou funcionalmente a captura de audio nativa: gravacao, processamento e fluxo de confirmacao funcionaram bem no app.
- Criada base E2E com Playwright: scripts `test:e2e`, `test:e2e:headed` e `test:e2e:ui`, smoke publico de autenticacao e fluxo autenticado opcional por `E2E_USER_EMAIL`/`E2E_USER_PASSWORD`.
- Validacoes locais da base E2E: `npm run lint`, `npm test`, `npm run build` e `npm run test:e2e` passaram; E2E autenticado ficou skipado sem credenciais de teste.
- Criado seed E2E parametrizado por env: `npm run test:e2e:seed` cria/atualiza usuario Auth, unidade admin, itens de inventario, dicionario e pendencias de triagem; credenciais e `service_role` ficam fora do repositorio em `.env.e2e.local`.
- Testes autenticados de Playwright ampliados para usar seed: validam login operacional, Entrada com IA mockada, Inventario e Triagem quando `E2E_USER_EMAIL`/`E2E_USER_PASSWORD` estiverem definidos.
- Iniciada observabilidade real: Sentry opcional via `@sentry/react`, Error Boundary global, scrubber de PII, usuario sem email, logger remoto para `warn`/`error` e spans em extracao por IA, inventario, efetivacao de cupom e dashboard.
- Validacoes da observabilidade: `npm run lint`, `npm test`, `npm run build` e `npm run test:e2e` passaram; app local verificado em `http://127.0.0.1:3001/` sem erros de console; nao havia issue aberta no GitHub para atualizar.
- Refatorado `OrdoDomus.tsx`: estados de auth/unidade, modal administrativo e render das abas foram extraidos para componentes dedicados, mantendo o arquivo principal como composition root dos hooks e handlers globais.
- Consolidado `supabaseClient`: removida a copia legada `src/supabaseClient.ts`, mantendo `src/lib/supabaseClient.ts` como unica origem ativa com configuracao de auth/lock.
- Validacoes da consolidacao do `supabaseClient`: busca de imports legados sem ocorrencias ativas; `npm run lint`, `npm test`, `npm run build` e `npm run test:e2e` passaram.
- Implementada retencao de pendencias expiradas: migration com `pg_cron`, funcao `cleanup_expired_pending_imports`, indice parcial para expiradas nao processadas e filtros frontend para nao exibir nem bloquear duplicidade com linhas vencidas.
- Migration `20260522205000_cleanup_expired_pending_imports.sql` aplicada no Supabase; `npx supabase db push --dry-run` confirmou `Remote database is up to date`.

## 2026-05-21

- Ajustado fluxo de `Compra realizada` para itens manuais da Lista de Compras: o formulario nao inicia mais com categoria `Geral` por padrao.
- Ao abrir a compra manual, o app busca item existente no inventario pelo nome normalizado e preenche categoria, comodo, armario, caixa e validade quando houver correspondencia, permitindo merge pela RPC `upsert_inventario` quando nome/local/validade coincidirem.
- Adicionada validacao para impedir conclusao da compra manual sem categoria e comodo preenchidos.
- Criado helper testavel para selecao do melhor item de inventario para compra manual, cobrindo caso como `Caixa de cerveja` reaproveitando categoria `Bebidas`.
- Validacoes locais: `npm run lint`, `npm test` e `npm run build` passaram.
- Blindado carregamento da aba Inventario contra requisicoes concorrentes/travadas: somente a requisicao mais recente atualiza estado, ha timeout de 20s e o estado vazio nao aparece enquanto a lista ainda esta carregando.
- Ajustado seletor de unidade no cabecalho: quando o usuario tem mais de uma unidade, clicar em qualquer ponto do bloco da unidade ativa abre uma lista suspensa para troca; com apenas uma unidade, o bloco permanece estatico.
- Executada validacao final da etapa: `npm run lint`, `npm test` e `npm run build` passaram, removendo a pendencia de build final que estava registrada na issue da Lista de Compras.
- Implementada e aplicada manualmente no Supabase a RPC `efetivar_importacao_cupom` para consolidar item triado de cupom fiscal em inventario, movimentacao, dicionario e limpeza da pendencia de forma transacional.
- RPC `efetivar_importacao_cupom` validada funcionalmente no app apos aplicacao manual do SQL; issue GitHub #11 fechada.
- Fluxos de edicao e exclusao no Inventario validados funcionalmente no app pelo usuario; issue GitHub #1 fechada.
- Iniciada issue #10: modal de triagem passou a permitir correcao inline de nome, categoria, comodo, armario, caixa, validade e quantidade; itens podem ser efetivados diretamente pela RPC e Smart Matches prontos podem ser aceitos em massa.
- Ajustes na triagem: modal recebeu scroll vertical real, OCR de cupom passou a retornar categoria sugerida, e campos alfabeticos sao normalizados com primeira letra maiuscula antes da efetivacao. SQL `categoria_sugerida` aplicado manualmente; redeploy da Edge Function ainda pendente.
- Adicionada acao UX de descarte completo da triagem com confirmacao explicita, mantendo tambem descarte individual por item.
- Smart Match da triagem evoluiu para usar normalizacao acento-insensivel, dicionario e inventario existente; itens agora recebem estado visual forte/possivel/fraco em verde/laranja/cinza e o inventario pode sugerir categoria, comodo, armario, caixa e validade.
- Ajustado Smart Match para nao preencher campos com item do inventario quando o estado e fraco; limite de possivel match ficou mais restritivo e categorias iniciais passaram a ter inferencia por tokens seguros, incluindo singular/plural simples.
- Cabecalho do modal de triagem reorganizado com botao explicito `Fechar`; categorias passaram por normalizacao canonica para evitar divergencias como `Bebida` versus `Bebidas` nos fluxos principais.
- Ajustado layout dos botoes de entrada para evitar corte quando ha triagem pendente; triagem ganhou filtros dinamicos por match forte/possivel/fraco; criada e aplicada manualmente a migration de `cupom_hash` e `cupom_importado_em` para detectar reimportacao do mesmo cupom enquanto pendente e informar data/hora anterior ao usuario.
- Reconciliado historico de migrations Supabase via CLI; `npx supabase migration list` passou a mostrar as mesmas versoes em Local e Remote, e `npx supabase db push --dry-run` retornou `Remote database is up to date`. Adicionados scripts npm para listar, simular e aplicar migrations.
- Edge Function `extract-inventory` redeployada no Supabase; triagem passou a carregar pendencias, dicionario e inventario em paralelo com timeout explicito, mantendo dados atuais visiveis durante refresh. Edicao de item no inventario agora bloqueia campos enquanto salva, atualiza o card localmente ao concluir a gravacao e deixa o recarregamento remoto em segundo plano.

## 2026-05-20

- Validacao local parcial dos ajustes de inventario/P2.2 executada.
- Comandos verificados com sucesso: `npm run lint`, `npm test` e `npm run build`.
- App Vite iniciado em `http://127.0.0.1:3000/` e carregado ate a tela de login sem erros de console no navegador integrado.
- Validacao funcional completa de filtros, paginacao, edicao e exclusao ainda depende de sessao autenticada com dados no Supabase remoto.
- Issue GitHub #1 atualizada com o status da validacao parcial.
- Implementada correcao para busca acento-insensivel no inventario: frontend passa a usar RPC `get_inventory_page`, e a migration `20260520200000_inventory_unaccent_search_rpc.sql` cria `unaccent`, normalizacao de texto, indices trigram e filtros paginados server-side.
- Ajustada a migration de busca acento-insensivel para usar delimitadores nomeados (`$normalize_search_text$` e `$get_inventory_page$`), evitando erro de string dollar-quoted nao finalizada no SQL Editor.
- Simplificado o corpo da RPC `get_inventory_page`, removendo bloco `declare` e escapes manuais para evitar truncamento/erro no SQL Editor do Supabase.
- SQL da busca acento-insensivel aplicado manualmente no Supabase. Validacoes locais apos aplicacao informada: `npm run lint`, `npm test` e `npm run build` passaram.
- Ajustado fallback no frontend para carregar inventario pela consulta direta se a RPC `get_inventory_page` retornar erro 400.
- Ajustada a RPC para paginar com `row_number()` em vez de `limit/offset` com valores de CTE, e adicionado `notify pgrst, 'reload schema'`.
- SQL corrigido aplicado manualmente no Supabase. Validacao funcional confirmada no app: inventario voltou a listar dados e busca passou a funcionar independentemente de acentos.
- Iniciado MVP da Lista de Compras/Faltas: nova aba `FALTAS`, sugestoes automaticas para itens com `quantidade <= 1`, separacao visual entre `Faltando` e `Estoque baixo`, e navegacao direta para o item no inventario.
- Corrigida regra da Lista de Compras: sugestoes agora agregam registros pelo nome normalizado do produto, somam a quantidade total antes de marcar falta e consideram apenas categorias reponiveis, evitando falsos positivos como ferramentas/furadeira.
- Adicionada secao `Locais zerados` na aba Faltas para mostrar posicoes especificas com quantidade 0 sem transformar isso em compra falsa; badge de quantidade zero no card do inventario passou a usar cor de alerta.
- Ajustado alerta visual de validade no card do inventario: itens vencidos mostram `Ja venceu` em vermelho, vencimento em ate 7 dias usa alerta laranja e vencimento em ate 30 dias usa alerta amarelo.
- Revisada regra de classificacao de validade: calculo saiu do card para helper testavel `getValidityStatus`, usando data sem horario, aceitando `validade_date` ISO do banco e tratando `MM/AAAA` como ultimo dia do mes.
- Iniciada insercao manual na Lista de Compras: criada migration `lista_compras`, repository dedicado, formulario na aba Faltas, listagem de itens manuais pendentes e acao de remover/cancelar item manual.
- Insercao manual da Lista de Compras validada no app e SQL `20260520211500_create_shopping_list.sql` aplicado manualmente no Supabase.
- Implementado fluxo inicial de `Compra realizada` para itens manuais: formulario por item, upsert no inventario, registro em movimentacoes, status `comprado` na lista e remocao da lista ativa.

## 2026-11-27 - Lotes 4 e 5
- Lote 4: cota de IA atomica (consumir_cota_ia), Edge Function tipada com CORS restrito, sanitizacao de prompt e clamp de resposta, headers de seguranca em vercel.json. Migration e funcao publicadas.
- Lote 5: get_saas_admin_snapshot(p_limite=500) com limites; fetchShoppingSuggestions paginado (1000/pagina); GuestView filtra deletados, limita a 500, aviso de truncamento e cores compativeis com modo escuro. Migration 20261127183000 aplicada.
- Pendente: aprovacao para remover arquivos legados (CriarSQL.sql, sql/, zip/).

- Papel intermediario 'morador' (Apenas Adicionar): migration 20261127193000_role_morador.sql (membros_unidades_papel_check, INSERT/upsert_inventario/consumir_cota_ia para admin e morador, RPC alterar_papel_membro), UI atualizada (AdminPanel seletor Convidado/Morador, InventoryCard/MainHeader/ShoppingList/UnitSettingsPanel).

- Issue #47: app mais comunicativo com compartilhamento da Lista de Compras via WhatsApp/Copiar (whatsappShare.ts + ShoppingList.tsx) e UnitCommunicationBar (banner resumo inteligente + feed expansivel de atividades recentes).

- Issue #48 (Fase A): Web Push PWA (manifest.webmanifest, sw.js, webPush.ts, notificationRepository.ts, UnitSettingsPanel), tabelas preferencias_notificacao e push_subscriptions com RLS, Edge Function send-push-alerts e secrets VAPID.

- Issue #49 (Fase B): canal Telegram (canais_telegram_unidade, gerar_codigo_vinculo_telegram, telegram-webhook, send-telegram-alert) e E-mail via Resend (send-email-digest), preferencias canal_email/canal_telegram, UI em UnitSettingsPanel e botoes na ShoppingList.

- Issue #50 (Prioridade 1): tabela alert_dispatch_logs (deduplicacao diaria), Edge Functions notify-new-invite (disparo automatico em Onboarding.tsx) e run-scheduled-alerts (resumo diario Push/Telegram/E-mail via CRON_SECRET).

- Issues #51 (Prioridade 3 registrada) e #52 (Prioridade 2 - Modo Mercado): checklist offline no localStorage por unidade (marketChecklist.ts + testes), barra de progresso do carrinho, stepper de quantidade e entrada em lote no estoque via ShoppingList.tsx.

- Tema padrao alterado para 'system' (useThemePreference.ts) para detectar automaticamente a cor do sistema operacional ja na tela de login.

- Issue #53: Assistente de Voz Global (voiceAssistant.ts + testes, VoiceAssistantBar.tsx com Wake Word configuravel e resposta falada), MobileBottomNav.tsx, configuracao em UnitSettingsPanel.tsx e chips sem teclado em EntrySection.tsx.

- Cadastro do usuario: nome exibido no header (MainHeader.tsx) no lugar do e-mail, modal Meu Cadastro (UserProfileModal.tsx) para editar nome e telefone com e-mail/perfil bloqueados, migration 20261130201000_user_profile_phone_and_update.sql (perfis.telefone + RPC atualizar_meu_perfil).

- Ajustes voz/entrada: versao no formato V. aaaa/mm/dd - hh:mm:ss, pausa de voz 2s, campo Validade visivel em EntrySection, voz masculina/feminina e saudacao com o nome do usuario.

- Suporte a fotos HEIC/HEIF do iPhone em qualquer navegador (prepareImageForExtraction em utils.ts, useReceiptImport.ts, useSnapshotImport.ts e EntrySection.tsx).

- Triagem: campos padrao no cabecalho (Comodo, Armario/Prateleira, Caixa/Gaveta) com fallback apenas para campos vazios do produto (resolveTriageDraftWithHeader + testes).

- Triagem por foto: prompt inclui gramatura no nome do item e buildTriageDraft acrescenta ' - <Marca>' quando houver marca (formatTriageItemNameWithBrand + testes).

- Retiradas do estoque: RPC listar_movimentacoes_unidade (migration 20261204184500) retornando usuario_nome, tabela 'Retiradas e Movimentacoes' no InventoryDashboard (Data, Quem, O que, Quanto) e exibicao de quem agiu na Linha do Tempo e UnitCommunicationBar.
