param(
  [ValidateSet('', 'Menu', 'Status', 'Start', 'StartNoBrowser', 'OpenBrowser', 'Stop')]
  [string]$Action = 'Menu'
)

$ErrorActionPreference = 'Stop'
[Console]::OutputEncoding = [System.Text.Encoding]::UTF8
[Net.ServicePointManager]::SecurityProtocol = [Net.SecurityProtocolType]::Tls12

$ProjectRoot = $PSScriptRoot
Set-Location -LiteralPath $ProjectRoot

if ($Host.Name -eq 'ConsoleHost') {
  $Host.UI.RawUI.WindowTitle = 'OrdoDomus-Iniciar'
}

$FrontendHost = '127.0.0.1'
$FrontendPort = 3000
$FrontendUrl  = "http://${FrontendHost}:${FrontendPort}"
$OutLogPath   = Join-Path $ProjectRoot 'dev-server-3000.out.log'
$ErrLogPath   = Join-Path $ProjectRoot 'dev-server-3000.err.log'

function Read-DotEnv {
  $map = @{}
  foreach ($fileName in @('.env.local', '.env')) {
    $fullPath = Join-Path $ProjectRoot $fileName
    if (-not (Test-Path -LiteralPath $fullPath)) { continue }
    foreach ($line in (Get-Content -LiteralPath $fullPath -Encoding UTF8)) {
      $trimmed = $line.Trim()
      if (-not $trimmed -or $trimmed.StartsWith('#')) { continue }
      $idx = $trimmed.IndexOf('=')
      if ($idx -le 0) { continue }
      $key = $trimmed.Substring(0, $idx).Trim()
      $val = $trimmed.Substring($idx + 1).Trim().Trim('"').Trim("'")
      if (-not $map.ContainsKey($key)) {
        $map[$key] = $val
      }
    }
  }
  return $map
}

function Get-AppDisplayVersion {
  $versionFile = Join-Path $ProjectRoot 'src\lib\appVersion.ts'
  if (Test-Path -LiteralPath $versionFile) {
    $raw = Get-Content -LiteralPath $versionFile -Raw -Encoding UTF8
    if ($raw -match "V-(\d{4})(\d{2})(\d{2})-(\d{2})[:\-](\d{2})") {
      return "$($Matches[1]).$($Matches[2]).$($Matches[3]) $($Matches[4]):$($Matches[5])"
    }
    if ($raw -match "APP_VALIDATION_VERSION\s*=\s*'([^']+)'") {
      return $Matches[1]
    }
  }
  return (Get-Item -LiteralPath $PSCommandPath).LastWriteTime.ToString('yyyy.MM.dd HH:mm')
}

function Initialize-NodeEnvironment {
  if (Get-Command node -ErrorAction SilentlyContinue) {
    return
  }

  $fnmExe = @(
    (Get-Command fnm -ErrorAction SilentlyContinue | Select-Object -ExpandProperty Source -ErrorAction SilentlyContinue),
    (Join-Path $env:LOCALAPPDATA 'Microsoft\WinGet\Links\fnm.exe'),
    (Join-Path $env:USERPROFILE '.fnm\fnm.exe'),
    (Join-Path $env:ProgramFiles 'fnm\fnm.exe')
  ) | Where-Object { $_ -and (Test-Path -LiteralPath $_) } | Select-Object -First 1

  if ($fnmExe) {
    $fnmInit = & $fnmExe env --use-on-cd --shell power-shell | Out-String
    if ($fnmInit) {
      Invoke-Expression $fnmInit
    }
  }

  if (-not (Get-Command node -ErrorAction SilentlyContinue)) {
    throw 'Node.js nao encontrado no PATH nem via fnm. Instale o Node.js antes de iniciar.'
  }
}

function Get-ListeningPids {
  param([int]$Port)

  $pids = @()
  try {
    $conns = Get-NetTCPConnection -LocalPort $Port -State Listen -ErrorAction SilentlyContinue
    if ($conns) {
      $pids += ($conns | Select-Object -ExpandProperty OwningProcess -Unique)
    }
  } catch {
    $netstatLines = netstat -ano | Select-String -Pattern "LISTENING"
    foreach ($m in $netstatLines) {
      $parts = ($m.Line -replace '^\s+', '') -split '\s+'
      if ($parts.Length -ge 5 -and $parts[1] -match ":${Port}$") {
        $pids += [int]$parts[4]
      }
    }
  }

  return @($pids | Where-Object { $_ -and $_ -gt 4 } | Select-Object -Unique)
}

function Test-FrontendActive {
  $pids = Get-ListeningPids -Port $FrontendPort
  if ($pids.Count -eq 0) { return $false }

  try {
    $resp = Invoke-WebRequest -Uri $FrontendUrl -Method Head -UseBasicParsing -TimeoutSec 2
    return ($resp.StatusCode -ge 200 -and $resp.StatusCode -lt 500)
  } catch {
    return ($pids.Count -gt 0)
  }
}

function Get-BackendInfo {
  $envMap = Read-DotEnv
  $supabaseUrl = $envMap['VITE_SUPABASE_URL']
  $anonKey     = $envMap['VITE_SUPABASE_ANON_KEY']

  if (-not $supabaseUrl) {
    return [PSCustomObject]@{
      Mode    = 'NaoConfigurado'
      Active  = $false
      Label   = 'NAO CONFIGURADO (.env.local ausente)'
      Url     = ''
      Port    = 0
    }
  }

  $uri = $null
  if (-not [System.Uri]::TryCreate($supabaseUrl, [System.UriKind]::Absolute, [ref]$uri)) {
    return [PSCustomObject]@{
      Mode    = 'Invalido'
      Active  = $false
      Label   = 'URL INVALIDA em VITE_SUPABASE_URL'
      Url     = $supabaseUrl
      Port    = 0
    }
  }

  $isLocal = ($uri.Host -eq '127.0.0.1' -or $uri.Host -eq 'localhost')
  if ($isLocal) {
    $port = if ($uri.Port -gt 0) { $uri.Port } else { 54321 }
    $pids = Get-ListeningPids -Port $port
    $active = ($pids.Count -gt 0)
    return [PSCustomObject]@{
      Mode    = 'Local'
      Active  = $active
      Label   = if ($active) { "ATIVO (Supabase Local :$port)" } else { "PARADO (Supabase Local :$port)" }
      Url     = $supabaseUrl.TrimEnd('/')
      Port    = $port
    }
  }

  $headers = @{}
  if ($anonKey) {
    $headers['apikey'] = $anonKey
  }

  $healthUrl = "$($supabaseUrl.TrimEnd('/'))/auth/v1/health"
  $online = $false
  try {
    $resp = Invoke-WebRequest -Uri $healthUrl -Headers $headers -Method Get -UseBasicParsing -TimeoutSec 3
    $online = ($resp.StatusCode -ge 200 -and $resp.StatusCode -lt 500)
  } catch {
    if ($_.Exception.Response) {
      $statusCode = [int]$_.Exception.Response.StatusCode
      $online = ($statusCode -ge 200 -and $statusCode -lt 500)
    }
  }

  $projectRef = ($uri.Host -split '\.')[0]
  return [PSCustomObject]@{
    Mode    = 'Cloud'
    Active  = $online
    Label   = if ($online) { "ATIVO (Supabase Cloud: $projectRef)" } else { "OFFLINE (Supabase Cloud: $projectRef)" }
    Url     = $supabaseUrl.TrimEnd('/')
    Port    = 443
  }
}

function Start-BackendService {
  $backend = Get-BackendInfo
  if ($backend.Mode -eq 'NaoConfigurado' -or $backend.Mode -eq 'Invalido') {
    Write-Host "  [!] Backend: $($backend.Label)" -ForegroundColor Yellow
    return $false
  }

  if ($backend.Mode -eq 'Local') {
    if ($backend.Active) {
      Write-Host "  [OK] Backend local ja esta ativo em $($backend.Url)" -ForegroundColor Green
      return $true
    }

    if (-not (Get-Command docker -ErrorAction SilentlyContinue)) {
      Write-Host '  [ERRO] Supabase Local configurado, mas Docker nao foi encontrado.' -ForegroundColor Red
      return $false
    }

    Initialize-NodeEnvironment
    Write-Host '  -> Subindo Backend Supabase Local (npx supabase start)...' -ForegroundColor Cyan
    & npx.cmd supabase start
    if ($LASTEXITCODE -ne 0) {
      Write-Host '  [ERRO] Falha ao iniciar Supabase Local.' -ForegroundColor Red
      return $false
    }
    Write-Host '  [OK] Backend Supabase Local iniciado.' -ForegroundColor Green
    return $true
  }

  if ($backend.Active) {
    Write-Host "  [OK] Backend conectado -> $($backend.Label)" -ForegroundColor Green
    return $true
  }

  Write-Host "  [!] Aviso: Nao foi possivel confirmar resposta de $($backend.Url)." -ForegroundColor Yellow
  return $false
}

function Stop-BackendService {
  $backend = Get-BackendInfo
  if ($backend.Mode -eq 'Local') {
    if (-not $backend.Active) {
      Write-Host '  [i] Backend Supabase Local ja esta parado.' -ForegroundColor Gray
      return
    }
    Initialize-NodeEnvironment
    Write-Host '  -> Parando Backend Supabase Local (npx supabase stop)...' -ForegroundColor Yellow
    & npx.cmd supabase stop
    Write-Host '  [OK] Backend Supabase Local parado.' -ForegroundColor Green
    return
  }

  if ($backend.Mode -eq 'Cloud') {
    Write-Host '  [i] Backend usa Supabase Cloud (permanece online na nuvem).' -ForegroundColor DarkGray
  }
}

function Start-FrontendService {
  if (Test-FrontendActive) {
    Write-Host "  [OK] Frontend ja esta ativo em $FrontendUrl" -ForegroundColor Green
    return $true
  }

  Initialize-NodeEnvironment
  $nodeExe = (Get-Command node -ErrorAction Stop).Source
  $viteScript = Join-Path $ProjectRoot 'node_modules\vite\bin\vite.js'

  if (-not (Test-Path -LiteralPath $viteScript)) {
    Write-Host '  -> Dependencias ausentes. Executando npm install...' -ForegroundColor Cyan
    & npm.cmd install
    if ($LASTEXITCODE -ne 0) {
      throw 'Falha ao instalar dependencias com npm install.'
    }
  }

  if (Test-Path -LiteralPath $OutLogPath) { Remove-Item -LiteralPath $OutLogPath -Force -ErrorAction SilentlyContinue }
  if (Test-Path -LiteralPath $ErrLogPath) { Remove-Item -LiteralPath $ErrLogPath -Force -ErrorAction SilentlyContinue }

  Write-Host "  -> Iniciando Frontend Vite em $FrontendUrl..." -ForegroundColor Cyan
  $proc = Start-Process -FilePath $nodeExe `
    -ArgumentList @($viteScript, '--host', $FrontendHost, '--port', "$FrontendPort", '--strictPort') `
    -WorkingDirectory $ProjectRoot `
    -WindowStyle Hidden `
    -RedirectStandardOutput $OutLogPath `
    -RedirectStandardError $ErrLogPath `
    -PassThru

  $deadline = (Get-Date).AddSeconds(20)
  while ((Get-Date) -lt $deadline) {
    if ($proc.HasExited) {
      $errTail = if (Test-Path -LiteralPath $ErrLogPath) { (Get-Content -LiteralPath $ErrLogPath -Tail 10) -join "`n" } else { '' }
      Write-Host "  [ERRO] Processo Vite encerrou prematuramente. $errTail" -ForegroundColor Red
      return $false
    }
    if (Test-FrontendActive) {
      Write-Host "  [OK] Frontend ativo (PID: $($proc.Id))." -ForegroundColor Green
      return $true
    }
    Start-Sleep -Milliseconds 400
  }

  Write-Host '  [ERRO] Tempo limite aguardando o Frontend responder na porta 3000.' -ForegroundColor Red
  return $false
}

function Stop-FrontendService {
  $pids = Get-ListeningPids -Port $FrontendPort
  if ($pids.Count -eq 0) {
    Write-Host '  [i] Frontend ja esta parado.' -ForegroundColor Gray
    return
  }

  foreach ($procId in $pids) {
    Write-Host "  -> Encerrando Frontend na porta $FrontendPort (PID: $procId)..." -ForegroundColor Yellow
    & taskkill.exe /PID $procId /T /F 2>$null | Out-Null
  }

  $deadline = (Get-Date).AddSeconds(6)
  while ((Get-Date) -lt $deadline) {
    if ((Get-ListeningPids -Port $FrontendPort).Count -eq 0) {
      Write-Host '  [OK] Frontend parado com sucesso.' -ForegroundColor Green
      return
    }
    Start-Sleep -Milliseconds 250
  }

  Write-Host '  [!] Ainda ha processo escutando na porta 3000.' -ForegroundColor Yellow
}

function Open-InChrome {
  if (-not (Test-FrontendActive)) {
    Write-Host '  [!] O Frontend esta PARADO. Use a opcao [1] para iniciar antes de abrir.' -ForegroundColor Yellow
    return
  }

  $chromeExe = @(
    "$env:ProgramFiles\Google\Chrome\Application\chrome.exe",
    "${env:ProgramFiles(x86)}\Google\Chrome\Application\chrome.exe",
    "$env:LOCALAPPDATA\Google\Chrome\Application\chrome.exe",
    (Get-Command chrome -ErrorAction SilentlyContinue | Select-Object -ExpandProperty Source -ErrorAction SilentlyContinue)
  ) | Where-Object { $_ -and (Test-Path -LiteralPath $_) } | Select-Object -First 1

  if ($chromeExe) {
    Start-Process -FilePath $chromeExe -ArgumentList @($FrontendUrl) | Out-Null
    Write-Host "  [OK] Aberto no Google Chrome: $FrontendUrl" -ForegroundColor Green
  } else {
    Start-Process $FrontendUrl | Out-Null
    Write-Host "  [OK] Chrome nao localizado no caminho padrao; aberto no navegador padrao: $FrontendUrl" -ForegroundColor Yellow
  }
}

function Show-ServiceHeader {
  $version       = Get-AppDisplayVersion
  $frontendAlive = Test-FrontendActive
  $backend       = Get-BackendInfo
  $overallAlive  = ($frontendAlive -and $backend.Active)

  try { Clear-Host } catch { Write-Host '' }
  Write-Host '==============================================' -ForegroundColor Cyan
  Write-Host '       Ordo Domus - Controle do Servico       ' -ForegroundColor Cyan
  Write-Host '==============================================' -ForegroundColor Cyan

  if ($overallAlive) {
    Write-Host "  Status:    ATIVO (Versao: $version)" -ForegroundColor Green
  } elseif ($frontendAlive) {
    Write-Host "  Status:    PARCIAL (Versao: $version)" -ForegroundColor Yellow
  } else {
    Write-Host "  Status:    PARADO (Versao: $version)" -ForegroundColor Yellow
  }

  Write-Host -NoNewline '  Frontend:  ' -ForegroundColor Gray
  if ($frontendAlive) {
    Write-Host 'ATIVO' -ForegroundColor Green
  } else {
    Write-Host 'PARADO' -ForegroundColor DarkYellow
  }

  Write-Host -NoNewline '  Backend:   ' -ForegroundColor Gray
  if ($backend.Active) {
    Write-Host $backend.Label -ForegroundColor Green
  } else {
    Write-Host $backend.Label -ForegroundColor Red
  }

  Write-Host "  Endereco:  $FrontendUrl" -ForegroundColor Gray
  Write-Host '----------------------------------------------' -ForegroundColor Gray
  Write-Host '  [1] Iniciar servico e abrir no Chrome' -ForegroundColor Gray
  Write-Host '  [2] Abrir no Chrome' -ForegroundColor Gray
  Write-Host '  [3] Parar servico (baixar)' -ForegroundColor Gray
  Write-Host '  [0] Sair' -ForegroundColor Gray
  Write-Host '==============================================' -ForegroundColor Gray
}

if ($Action -eq 'Status') {
  $fe = Test-FrontendActive
  $be = Get-BackendInfo
  Write-Host ("Status: Frontend={0} | Backend={1} | Endereco={2} | Versao={3}" -f ($(if ($fe) { 'ATIVO' } else { 'PARADO' })), $be.Label, $FrontendUrl, (Get-AppDisplayVersion))
  exit 0
}

if ($Action -eq 'Start') {
  [void](Start-BackendService)
  if (Start-FrontendService) { Open-InChrome }
  exit 0
}

if ($Action -eq 'StartNoBrowser') {
  [void](Start-BackendService)
  if (-not (Start-FrontendService)) { exit 1 }
  exit 0
}

if ($Action -eq 'OpenBrowser') {
  Open-InChrome
  exit 0
}

if ($Action -eq 'Stop') {
  Stop-FrontendService
  Stop-BackendService
  exit 0
}

:MenuLoop while ($true) {
  Show-ServiceHeader
  $choice = Read-Host 'Escolha uma opcao'
  if ($null -eq $choice) {
    break MenuLoop
  }

  try {
    switch ($choice.Trim()) {
      '1' {
        Write-Host ''
        [void](Start-BackendService)
        $started = Start-FrontendService
        if ($started) {
          Open-InChrome
        }
        Start-Sleep -Seconds 2
      }
      '2' {
        Write-Host ''
        Open-InChrome
        Start-Sleep -Seconds 1
      }
      '3' {
        Write-Host ''
        Stop-FrontendService
        Stop-BackendService
        Start-Sleep -Seconds 2
      }
      '0' {
        Write-Host ''
        Write-Host 'Encerrando painel de controle...' -ForegroundColor DarkGray
        break MenuLoop
      }
      default {
        Write-Host ''
        Write-Host '  [!] Opcao invalida. Digite 1, 2, 3 ou 0.' -ForegroundColor Yellow
        Start-Sleep -Seconds 1
      }
    }
  } catch {
    Write-Host ''
    Write-Host "  [ERRO] $($_.Exception.Message)" -ForegroundColor Red
    Start-Sleep -Seconds 2
  }
}
