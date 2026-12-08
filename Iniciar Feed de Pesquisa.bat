@echo off
chcp 65001 >nul
setlocal EnableExtensions EnableDelayedExpansion
title Feed de Pesquisa - Inicializador

:: Vai automaticamente para a pasta onde este .bat foi extraido
cd /d "%~dp0"

echo ============================================================
echo   FEED DE PESQUISA - ANALISE E INICIALIZACAO AUTOMATICA
echo ============================================================
echo.
echo Pasta do sistema: %CD%
echo.

:: ------------------------------------------------------------
:: 0. Verifica se o usuario extraiu todos os arquivos do .rar/.zip
:: ------------------------------------------------------------
if not exist "package.json" goto :MISSING_FILES
if not exist "server\index.js" goto :MISSING_FILES
goto :CHECK_RUNNING

:MISSING_FILES
echo [ERRO] Os arquivos do sistema nao foram encontrados nesta pasta!
echo.
echo Voce provavelmente clicou no arquivo diretamente dentro do WinRAR/ZIP.
echo Por favor:
echo   1. Clique com o botao direito no arquivo .rar / .zip
echo   2. Escolha "Extrair tudo..." ou "Extrair aqui"
echo   3. Abra a pasta extraida e clique em "Iniciar Feed de Pesquisa.bat"
echo.
pause
exit /b 1

:: ------------------------------------------------------------
:: 1. Verifica se o sistema ja esta rodando na porta 3456
:: ------------------------------------------------------------
:CHECK_RUNNING
powershell -NoProfile -Command "try { $c = New-Object System.Net.Sockets.TcpClient; $ar = $c.BeginConnect('127.0.0.1', 3456, $null, $null); if ($ar.AsyncWaitHandle.WaitOne(500, $false) -and $c.Connected) { $c.Close(); exit 0 } else { $c.Close(); exit 1 } } catch { exit 1 }" >nul 2>&1
if %ERRORLEVEL%==0 (
    echo [OK] O Feed de Pesquisa ja esta rodando em http://localhost:3456
    echo Abrindo no navegador...
    start "" "http://localhost:3456"
    timeout /t 3 /nobreak >nul
    exit /b 0
)

:: ------------------------------------------------------------
:: 2. Verifica Node.js 24+ (instala automaticamente se faltar)
:: ------------------------------------------------------------
echo [1/4] Verificando Node.js (necessario versao 24 ou superior)...
call :DETECT_NODE
if !NODE_OK!==1 goto :NODE_READY

if defined NODE_VER (
    echo [AVISO] Node.js encontrado ^(v!NODE_VER!^), mas o sistema precisa da versao 24 ou superior.
) else (
    echo [AVISO] Node.js nao encontrado neste computador.
)
echo.
echo Instalando Node.js LTS automaticamente. Aguarde...
echo (Se o Windows pedir permissao de Administrador, clique em "Sim".)
echo.

:: Tentativa 1: winget (nativo no Windows 10/11)
where winget >nul 2>&1
if %ERRORLEVEL%==0 (
    echo - Tentando instalar via winget...
    winget install -e --id OpenJS.NodeJS.LTS --accept-source-agreements --accept-package-agreements --silent
    call :REFRESH_NODE_PATH
    call :DETECT_NODE
    if !NODE_OK!==1 goto :NODE_INSTALLED
    echo - Instalacao via winget nao concluiu Node 24+. Tentando instalador oficial...
)

:: Tentativa 2: Baixar e instalar o .msi oficial do Node.js LTS via PowerShell
echo - Baixando instalador oficial do Node.js LTS...
set "NODE_MSI=%TEMP%\nodejs-lts-feed-pesquisa.msi"
powershell -NoProfile -ExecutionPolicy Bypass -Command ^
  "$ErrorActionPreference = 'Stop'; " ^
  "[Net.ServicePointManager]::SecurityProtocol = [Net.SecurityProtocolType]::Tls12; " ^
  "$releases = Invoke-RestMethod 'https://nodejs.org/dist/index.json'; " ^
  "$lts = $releases | Where-Object { $_.lts -ne $false -and ([int]($_.version.TrimStart('v').Split('.')[0]) -ge 24) } | Select-Object -First 1; " ^
  "if (-not $lts) { $lts = $releases | Where-Object { ([int]($_.version.TrimStart('v').Split('.')[0]) -ge 24) } | Select-Object -First 1 }; " ^
  "$arch = if ([Environment]::Is64BitOperatingSystem) { 'x64' } else { 'x86' }; " ^
  "$url = 'https://nodejs.org/dist/' + $lts.version + '/node-' + $lts.version + '-' + $arch + '.msi'; " ^
  "Write-Host ('Baixando ' + $url); " ^
  "Invoke-WebRequest -Uri $url -OutFile $env:NODE_MSI"

if not exist "%NODE_MSI%" goto :NODE_INSTALL_FAILED

echo - Executando instalador do Node.js...
msiexec /i "%NODE_MSI%" /passive /norestart
del /f /q "%NODE_MSI%" >nul 2>&1

call :REFRESH_NODE_PATH
call :DETECT_NODE
if !NODE_OK!==1 goto :NODE_INSTALLED

:NODE_INSTALL_FAILED
echo.
echo [ERRO] Nao foi possivel instalar o Node.js 24+ automaticamente.
echo Verifique sua conexao com a internet ou instale manualmente em:
echo   https://nodejs.org
echo Depois de instalar, feche esta janela e clique novamente neste arquivo.
echo.
pause
exit /b 1

:NODE_INSTALLED
echo [OK] Node.js v!NODE_VER! instalado com sucesso!
goto :AFTER_NODE

:NODE_READY
echo [OK] Node.js v!NODE_VER! detectado.

:AFTER_NODE
echo.

:: ------------------------------------------------------------
:: 3. Verifica e instala dependencias (node_modules)
:: ------------------------------------------------------------
echo [2/4] Verificando dependencias do sistema...
if exist "node_modules\express\package.json" (
    echo [OK] Dependencias ja instaladas.
) else (
    echo [INFO] Instalando dependencias pela primeira vez ^(npm install^)...
    echo Isso pode levar 1 a 2 minutos. Aguarde...
    call npm install --no-audit --no-fund
    if errorlevel 1 (
        echo.
        echo [ERRO] Falha ao instalar dependencias ^(npm install^).
        echo Verifique sua conexao com a internet e tente novamente.
        echo.
        pause
        exit /b 1
    )
    echo [OK] Dependencias instaladas com sucesso.
)
echo.

:: ------------------------------------------------------------
:: 4. Verifica e gera o build do frontend (dist/index.html)
:: ------------------------------------------------------------
echo [3/4] Verificando interface web ^(dist^)...
if exist "dist\index.html" (
    echo [OK] Interface web pronta.
) else (
    echo [INFO] Compilando interface web ^(npm run build^)...
    call npm run build
    if errorlevel 1 (
        echo.
        echo [ERRO] Falha ao compilar a interface web ^(npm run build^).
        echo.
        pause
        exit /b 1
    )
    echo [OK] Interface web compilada com sucesso.
)
echo.

:: ------------------------------------------------------------
:: 5. Inicia o servidor e so abre o navegador quando responder
:: ------------------------------------------------------------
echo [4/4] Iniciando servidor em http://localhost:3456 ...
echo.
echo ============================================================
echo   MANTENHA ESTA JANELA ABERTA ENQUANTO USA O SISTEMA.
echo   O navegador sera aberto automaticamente em instantes.
echo   Para encerrar o sistema, basta fechar esta janela.
echo ============================================================
echo.

:: Abre o navegador em segundo plano somente apos a porta 3456 responder
start "" /b powershell -NoProfile -WindowStyle Hidden -Command ^
  "for ($i = 0; $i -lt 60; $i++) { " ^
  "  Start-Sleep -Milliseconds 500; " ^
  "  try { " ^
  "    $c = New-Object System.Net.Sockets.TcpClient; " ^
  "    $ar = $c.BeginConnect('127.0.0.1', 3456, $null, $null); " ^
  "    if ($ar.AsyncWaitHandle.WaitOne(400, $false) -and $c.Connected) { " ^
  "      $c.Close(); " ^
  "      Start-Process 'http://localhost:3456'; " ^
  "      exit 0 " ^
  "    } " ^
  "    $c.Close() " ^
  "  } catch {} " ^
  "}"

node server/index.js
set "EXIT_CODE=%ERRORLEVEL%"

echo.
echo ============================================================
if not "%EXIT_CODE%"=="0" (
    echo [ERRO] O servidor foi encerrado com erro ^(codigo %EXIT_CODE%^).
) else (
    echo Servidor encerrado.
)
echo ============================================================
pause
exit /b %EXIT_CODE%

:: ============================================================
:: SUB-ROTINAS
:: ============================================================
:REFRESH_NODE_PATH
if exist "C:\Program Files\nodejs\node.exe" set "PATH=C:\Program Files\nodejs;%PATH%"
if exist "%ProgramFiles%\nodejs\node.exe" set "PATH=%ProgramFiles%\nodejs;%PATH%"
if exist "%LocalAppData%\Programs\nodejs\node.exe" set "PATH=%LocalAppData%\Programs\nodejs;%PATH%"
exit /b 0

:DETECT_NODE
set "NODE_OK=0"
set "NODE_VER="
set "NODE_MAJOR=0"
call :REFRESH_NODE_PATH
where node >nul 2>&1
if errorlevel 1 exit /b 0
for /f "delims=" %%v in ('node -p "process.versions.node" 2^>nul') do set "NODE_VER=%%v"
for /f "delims=" %%m in ('node -p "process.versions.node.split('.')[0]" 2^>nul') do set "NODE_MAJOR=%%m"
if !NODE_MAJOR! GEQ 24 set "NODE_OK=1"
exit /b 0
