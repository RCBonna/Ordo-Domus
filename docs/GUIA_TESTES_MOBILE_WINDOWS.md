# Guia de Testes Mobile no Windows — Ordo Domus

Este guia reúne as formas mais práticas de testar o **Ordo Domus** simulando dispositivos móveis a partir do Windows, além de indicar o que ainda precisa de validação em um celular físico.

---

## 1. Chrome / Edge DevTools (Mais rápido — Layout, Toque e Rede)

Ideal para validação rápida durante o desenvolvimento.

1. Inicie o app localmente (`npm run dev`) e abra `http://127.0.0.1:3000` (ou acesse `https://www.scientiam.app.br/`).
2. Pressione **`F12`** para abrir o DevTools.
3. Pressione **`Ctrl + Shift + M`** (ou clique no ícone *Toggle Device Toolbar*).
4. Selecione um preset de dispositivo (ex.: **iPhone 14 Pro**, **Pixel 7**) ou configure **Responsive** em `390 × 844` (iPhone padrão) e `360 × 800` (Android compacto).

### Recursos úteis no DevTools
- **Aba `Network` (Rede):** altere *No throttling* para **Slow 4G** ou **Offline** para simular sinal fraco dentro de supermercados.
- **Aba `Application` (PWA):** inspecione **Manifest**, **Service Workers**, **Cache Storage** e `localStorage`.
- **Aba `Performance`:** ative *CPU throttling (4x slowdown)* para identificar travamentos de scroll/animações em celulares intermediários.

---

## 2. Playwright Emulando iPhone e Android (Motor WebKit/Safari no Windows)

O Playwright já está instalado no projeto (`package.json`) e permite abrir janelas interativas com emulação de toque, `deviceScaleFactor`, User-Agent e motor **WebKit** (mesma base do Safari do iOS).

### Comandos (PowerShell)

```powershell
# Emula iPhone 14 usando WebKit (motor do Safari)
npx playwright open --device="iPhone 14" http://127.0.0.1:3000

# Emula Pixel 7 usando Chromium (motor do Chrome Android)
npx playwright open --device="Pixel 7" http://127.0.0.1:3000
```

> **Primeira execução com WebKit:** caso o navegador WebKit ainda não esteja baixado, execute antes:
> ```powershell
> npx playwright install webkit
> ```

---

## 3. Celular Físico na Mesma Rede Wi-Fi (Teste de Toque Real)

O projeto já possui o script `dev:lan` configurado em `package.json` (`vite --port=3000 --host=0.0.0.0`).

1. Inicie o servidor acessível na rede local:
   ```powershell
   npm run dev:lan
   ```
2. Descubra o IPv4 do notebook no Windows:
   ```powershell
   ipconfig
   ```
3. No navegador do celular (conectado ao mesmo Wi-Fi), acesse:
   ```text
   http://<SEU-IP-LOCAL>:3000
   ```
   *(Exemplo: `http://192.168.0.15:3000`)*

### Atenção para Microfone, Câmera e PWA no Celular
Navegadores móveis **bloqueiam `getUserMedia` (microfone), câmera avançada e Service Workers/PWA fora de HTTPS** (apenas `localhost` é exceção).

Para testar esses recursos no celular físico sem fazer deploy:
- **Opção A (Deploy):** testar diretamente em `https://www.scientiam.app.br/`.
- **Opção B (Túnel HTTPS temporário para o servidor local):**
  ```powershell
  npx cloudflared tunnel --url http://127.0.0.1:3000
  ```
  Abra a URL `https://*.trycloudflare.com` gerada no terminal diretamente no celular.

---

## 4. O que Emuladores no Windows NÃO Simulam 100%

Sempre valide no celular real antes de liberar mudanças críticas de mobile:

- **Auto-zoom do iOS Safari:** campos `<input>` com fonte menor que `16px` (`text-base`) causam zoom automático ao abrir o teclado virtual.
- **Gravação de áudio (`MediaRecorder`) no iOS:** o Safari grava em `audio/mp4` (diferente do `audio/webm` do Chrome).
- **Câmera nativa e fotos HEIC/HEIF:** escolha entre câmera vs. galeria e compressão de fotos de 12MP–48MP.
- **PWA instalado (*standalone*):** ícone na tela inicial (`manifest.webmanifest` / `apple-touch-icon`), notch e barra inferior (*safe areas*).
- **Assistente de voz (`SpeechRecognition`):** comportamento de permissão, bipes e desconexão em segundo plano no iOS Safari e Android Chrome.
