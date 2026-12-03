# Guia do Usuário — Assistente de Voz e Navegação sem Teclado (Ordo Domus)

Com o **Assistente de Voz do Ordo Domus**, você pode consultar onde os itens estão guardados, cadastrar compras, dar baixa no estoque e navegar pelo aplicativo **sem precisar digitar** — inclusive no modo **Mãos Livres**, apenas chamando a assistente pelo nome.

---

## 1. Configurar o Nome, a Voz e seu Cadastro

1. **Seu nome na resposta:** clique no seu nome/usuário no canto superior direito para abrir **Meu Cadastro** e informe seu **Nome** e **Telefone/WhatsApp**. A assistente passa a iniciar as respostas falando seu primeiro nome (ex.: *"Roberto, vamos fazer uma entrada no estoque."*).
2. Abra o ícone de **Configurações (engrenagem)** no topo (disponível para administradores da unidade) e role até **Assistente de Voz (Wake Word)**:
   - **Nome da assistente:** digite como quer chamá-la (ex.: `OrdoDomus`, `Jarvis`, `Judite`, `Casa`). O sistema possui tolerância fonética automática (ex.: se o microfone transcrever `Judith`, ele entende `Judite`).
   - **Voz da resposta:** escolha entre **Voz Feminina** ou **Voz Masculina** (`pt-BR`).
   - **Responder em voz alta:** mantenha marcado para ouvir as respostas faladas.

> A configuração de voz é salva automaticamente no seu aparelho para a sua conta.

---

## 2. Como Falar com o App (2 modos)

### Modo A — Comando rápido (1 toque)
1. Em qualquer tela do aplicativo, toque no **botão redondo de Microfone** no canto inferior direito.
2. Fale diretamente o que deseja (não precisa dizer o nome da assistente).
3. O app exibe uma **legenda ao vivo** do que está ouvindo e envia após **2 segundos de pausa** (ou na hora, se tocar em **Enviar**).

### Modo B — Mãos Livres (sem apertar botão para cada comando)
Ideal para deixar o celular apoiado na cozinha ou na despensa enquanto organiza as compras:
1. Toque uma vez no botão **Mãos Livres** (ao lado do microfone, no canto inferior direito).
2. Se o navegador pedir permissão de microfone, toque em **Permitir**.
3. O botão ficará verde com o texto **Ouvindo (...)**.
4. Basta falar chamando pelo nome configurado (mesmo que haja ruído antes):
   > *"Judite, onde está o azeite?"*
5. Enquanto você fala, a **legenda ao vivo** aparece acima do botão e envia automaticamente após **2 segundos de silêncio** quando você terminar a frase.
6. Para desligar a escuta contínua, toque novamente no botão verde.

> **Observações importantes:**
> - O **Modo Mãos Livres** contínuo funciona no **Google Chrome** (Android, Windows, Mac) e **Microsoft Edge**, enquanto o aplicativo estiver aberto na tela.
> - Por segurança dos celulares (Android e iPhone), nenhum site/PWA pode manter o microfone ativo com a tela apagada/bloqueada.
> - No **iPhone (Safari)**, utilize o **botão de Microfone** na aba **Entrada** para gravar sua fala normalmente.

---

## 3. O que você pode falar (Exemplos prontos)

### Consultar onde um item está guardado e quantidades (Resposta falada)
Você pode perguntar no singular ou no plural — o app entende plurais (ex.: *leites* -> *leite*) e responde até **3 variações** encontradas (ex.: *Leite Parmalat* e *Leite Condensado*):
- *"Judite, quantos leites nós temos?"*
- *"Judite, temos gelatina no inventário?"*
- *"Judite, quanto leite tem em casa?"*
- *"Judite, onde está o azeite?"*
- *"Judite, tem leite condensado?"*

**O que acontece:** o app responde falando em voz alta o nome, cômodo, armário e quantidade disponível de cada item encontrado, além de mostrar um cartão com o botão **Ver no estoque**.

### Dar baixa / Registrar consumo *(para Administradores)*
Verbos reconhecidos: **usei**, **consumi**, **tirei**, **retirei**, **removi**, **gastei**, **peguei**, **acabou**, **baixei**, **dar baixa em**:
- *"Judite, retirei um leite condensado"*
- *"Judite, usei um pacote de café"*
- *"Judite, tirei 2 leites"*
- *"Judite, acabou o açúcar"*

**O que acontece:** o app localiza o produto no estoque (também entendendo plurais) e exibe um cartão com o botão **Confirmar baixa** para você validar com apenas 1 toque.

### Cadastrar novos itens (Entrada)
- *"Judite, comprei 4 caixas de leite Parmalat com validade 12/2026 e coloquei na geladeira, prateleira 1"*
- *"Judite, guardei minha chave reserva do carro na suíte master"*

**O que acontece:** o app muda automaticamente para a aba **Entrada**, transcreve o que você disse e preenche o cartão **Item Identificado** (incluindo o campo **Validade**) para você revisar e confirmar.

### Navegar entre telas por voz
Comandos com **abrir**, **ir para**, **mostrar** ou **ver**:
- *"Judite, abrir faltas"* ou *"Judite, modo mercado"*
- *"Judite, abrir estoque"* (ou *"abrir inventário"*)
- *"Judite, abrir consumo"*
- *"Judite, abrir dashboard"*
- *"Judite, abrir entrada"*

---

## 4. Navegação e Preenchimento sem Teclado (Celular)

- **Barra Inferior Fixa:** no celular, todas as abas principais (**Entrada**, **Estoque**, **Faltas**, **Consumo** e **Painel**) ficam na barra inferior para você navegar com o polegar usando apenas uma mão.
- **Botões rápidos (Chips) na Entrada:** ao confirmar um item, você pode ajustar **Quantidade** (`1x`, `2x`, `3x`, `6x`, `12x`), **Cômodo** (com os locais mais usados da sua casa) e **Validade** (`Val. +1m`, `Val. +3m`, `Val. +6m`) com **1 toque**, sem abrir o teclado.
