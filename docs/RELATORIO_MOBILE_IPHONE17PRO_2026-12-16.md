# Relatório de Testes Mobile — Emulação iPhone 17 Pro (`402 × 874`)

**Data:** 2026-12-16  
**Dispositivo emulado:** iPhone 17 Pro (`402 × 874` CSS px, `deviceScaleFactor: 3`, `hasTouch: true`, User-Agent Safari iOS) + simulação de **teclado virtual iOS aberto** (`402 × 440`)  
**Ferramenta:** Playwright + inspeção visual de screenshots + *hit-testing* (`elementFromPoint`) e geometria de containers fixos/modais  

> **Observação importante:** O site em produção (`scientiam.app.br`) ainda está no commit `f20ef33` (anterior às alterações locais da Issue #54). Os testes abaixo foram executados sobre a **versão local mais recente (`V. 2026/12/16 - 08:40:00`)** — portanto os problemas listados aqui são os **bugs reais que ainda existem mesmo após a Issue #54** e precisam ser corrigidos antes do próximo `commit + push`.

---

## Resumo dos Problemas Encontrados

| # | Severidade | Tela / Componente | Problema Comprovado no iPhone 17 Pro |
|---|---|---|---|
| 1 | **Crítica** | `AuthOverlay.tsx` + `Auth.tsx` | **Login/Senha travado com teclado aberto:** `fixed inset-0` sem `overflow-y-auto` + card de `643px` com `overflow-hidden` vaza para fora da tela (`top: -101px`, `bottom: 542px` em viewport `440px`), impedindo rolar até o campo **Senha** e cortando o botão **Acessar Sistema / Criar Nova Conta**. |
| 2 | **Crítica** | `BarcodeScannerModal.tsx` dentro de `EntrySection.tsx` | **Modal de Código de Barras invisível e travando a tela:** montado dentro do `<m.div>` da aba Entrada (que cria *containing block* por CSS `transform`), fazendo `position: fixed` ir parar fora da viewport enquanto o backdrop borrado bloqueia toda a página. |
| 3 | **Crítica** | `TriageModal.tsx` | **Triagem inutilizável com teclado aberto:** cabeçalho fixo (`Triagem` + `Descartar` + box `LOCAL PADRÃO DO LOTE` com 3 inputs + filtros) consome `> 440px` fixos; ao abrir o teclado do iPhone, a lista de produtos desaparece 100% da tela. Além disso usa `z-50` (mesmo z-index do `MainHeader`). |
| 4 | **Crítica** | `VoiceAssistantBar.tsx` | **Botão flutuante de Microfone sobrepondo botões/conteúdo em todas as abas:** o FAB `h-14 w-14` fixo no canto inferior direito cobre o botão **Triagem Pendente** (`Entrada`), o badge **Total 1** (`Faltas`) e o ícone de **A Vencer** (`Painel`). |
| 5 | **Alta** | `UserProfileModal.tsx`, `AiConsentModal.tsx`, `ConfirmModal.tsx` | **Modais sem rolagem em viewport reduzida pelo teclado + conflito de `z-index`:** todos usam `fixed inset-0 flex items-center justify-center` sem `overflow-y-auto` nem `max-h-[calc(100dvh-2rem)]`; `UserProfileModal` usa `z-50` (empata com `MainHeader`). |
| 6 | **Média-Alta** | `InventoryCard.tsx` | **Badge `QTD` encostado/sobreposto ao botão Editar (`✏️`):** em telas de `402px`, `pr-20` (`80px`) não comporta os 2 botões absolutos de `40px` + `gap` + margem direita (`~104px`). |
| 7 | **Média** | `Auth.tsx` | **Ergonomia de senha e autofill iOS:** botão do olho (`Mostrar senha`) mede apenas `16×16px` sem área de toque, e os campos de e-mail/senha não têm `autoComplete` (`email`, `current-password`, `new-password`) nem `enterKeyHint` (`next` / `done`) para o teclado do iPhone avançar automaticamente. |

---

## Detalhamento Técnico e O Que Precisa Ser Modificado

### 1. Tela de Login / Cadastro com Teclado Virtual (`src/components/AuthOverlay.tsx` e `src/components/Auth.tsx`)
- **Causa raiz comprovada:**
  - `AuthOverlay.tsx:10` usa `fixed inset-0 z-[200] flex items-center justify-center p-4` sem `overflow-y-auto`, e a caixa interna (`m.div`) tem `overflow-hidden` e mede `643px` de altura (com o banner de convite).
  - No iPhone 17 Pro, ao tocar em **E-mail** ou **Senha**, o teclado virtual reduz a altura útil para ~`440px`. O `items-center` centraliza o card de `643px` deixando `101px` cortados acima e `102px` abaixo — sem rolagem possível, impedindo alcançar/confirmar a senha.
  - Em `Auth.tsx:127-134`, o botão de olho tem apenas `w-4 h-4` (16px) sem padding, fácil de acionar por engano ao tentar tocar no campo de senha.
- **Modificações necessárias:**
  1. Em `AuthOverlay.tsx`: trocar para `fixed inset-0 z-[200] overflow-y-auto bg-slate-900/40 backdrop-blur-md` com wrapper interno `flex min-h-full items-start sm:items-center justify-center p-3 py-6 sm:p-4` e padding mais compacto no mobile (`p-5 sm:p-10`, `rounded-3xl sm:rounded-[40px]`).
  2. Em `Auth.tsx`: adicionar `autoComplete="email"`, `inputMode="email"`, `enterKeyHint="next"` no E-mail; `autoComplete={isLogin ? 'current-password' : 'new-password'}`, `enterKeyHint="done"` na Senha; ampliar o botão do olho para `h-10 w-10 flex items-center justify-center` (`pr-12` no input).

### 2. Modal de Código de Barras Travando a Tela (`src/components/BarcodeScannerModal.tsx`)
- **Causa raiz comprovada:**
  - `BarcodeScannerModal` é renderizado dentro do `<m.div>` da `EntrySection.tsx`. Qualquer ancestral com CSS `transform` altera o *containing block* de `position: fixed`, fazendo o modal ir para o rodapé invisível da página de `~1400px` enquanto o backdrop escuro/borrado cobre toda a tela e trava cliques.
- **Modificação necessária:**
  - Renderizar `BarcodeScannerModal` via **`createPortal(..., document.body)`** (de `react-dom`), com `overflow-y-auto` e `max-h-[calc(100dvh-1.5rem)]`.
  - Boa prática geral: aplicar `createPortal(..., document.body)` em **todos** os modais (`TriageModal`, `AdminAccessModal`, `UserProfileModal`, `ConfirmModal`, `AiConsentModal`, `AuthOverlay`).

### 3. Modal de Triagem de Importações (`src/components/TriageModal.tsx`)
- **Causa raiz comprovada:**
  - O cabeçalho fixo do modal (fora da área rolável) contém título, subtítulo, botão `Descartar triagem`, o box completo `LOCAL PADRÃO DO LOTE` (3 inputs empilhados) e as pílulas de filtro — consumindo `> 55%` da tela normal e **100% da tela com teclado aberto (`440px`)**, escondendo totalmente os produtos.
  - Usa `z-50`, competindo com `MainHeader` (`z-50`).
- **Modificações necessárias:**
  1. Elevar para `z-[110]` com `createPortal(..., document.body)` e `max-h-[calc(100dvh-1rem)]` (`p-2 sm:p-4`, `rounded-3xl`).
  2. Deixar **fixo no topo apenas a barra compacta** (`Triagem` + botão `Fechar`), movendo `Descartar triagem`, `LOCAL PADRÃO DO LOTE` (recolhível no mobile) e filtros **para dentro do container rolável** junto com a lista de produtos.

### 4. Botão Flutuante de Microfone Sobrepondo Conteúdo (`src/components/VoiceAssistantBar.tsx`)
- **Causa raiz comprovada:**
  - O FAB `fixed right-4 bottom-[calc(4.75rem+env(safe-area-inset-bottom))]` (`h-14 w-14`) fica por cima de botões reais no canto inferior direito das telas (`Triagem Pendente`, `Total 1` em Faltas, `A Vencer` no Painel).
- **Modificação necessária:**
  - No mobile (`< md`), remover o botão flutuante solto sobre o conteúdo e **integrar o ícone de Microfone diretamente no `MainHeader`** (ao lado do perfil/engrenagem) **ou como ação dedicada na `MobileBottomNav`**, mantendo o FAB flutuante apenas no desktop (`hidden md:flex`).

### 5. Demais Modais com Teclado Aberto e Conflito de `z-index` (`UserProfileModal.tsx`, `AiConsentModal.tsx`, `ConfirmModal.tsx`)
- **Causa raiz comprovada:**
  - `UserProfileModal.tsx:74` usa `z-50` (empata com `MainHeader`) e `fixed inset-0 flex items-center justify-center` sem `overflow-y-auto`. Com teclado aberto (`440px`), o botão **Salvar** fica abaixo da área visível.
  - `AiConsentModal.tsx` e `ConfirmModal.tsx` também não possuem `overflow-y-auto` nem `max-h-[calc(100dvh-2rem)]`.
- **Modificação necessária:**
  - Padronizar todos os modais com `createPortal(..., document.body)`, `z-[110]` (ou superior), `overflow-y-auto`, `items-start sm:items-center`, e `max-h-[calc(100dvh-2rem)] overflow-y-auto` no card.

### 6. Sobreposição no Card de Estoque (`src/components/InventoryCard.tsx`)
- **Causa raiz comprovada:**
  - No iPhone 17 Pro (`402px`), o badge `QTD` (`3` / `0`) fica colado/quase sobreposto ao botão `✏️` (`Editar`), porque os botões `Editar` e `Excluir` usam `position: absolute top-3.5 right-3.5` (~`104px` totais) enquanto o header do card reserva apenas `pr-20` (`80px`).
- **Modificação necessária:**
  - Remover `position: absolute` das ações no mobile e colocar os botões `Editar` / `Excluir` na **mesma barra flex superior** ao lado do `QTD` (com `gap-2`), garantindo zero sobreposição em qualquer largura.

### 7. Publicação das Correções em Produção (`scientiam.app.br`)
- Além das 6 correções acima, lembrar que `scientiam.app.br` ainda não recebeu o deploy das melhorias da Issue #54 (header compacto em 1 linha, remoção das abas duplicadas no topo no mobile, áudio `audio/mp4` no iOS Safari, PWA e CORS). Assim que aplicarmos esses 6 ajustes cirúrgicos de sobreposição/teclado e fizermos `commit + push`, o site no celular ficará corrigido de ponta a ponta.
