@echo off
setlocal
cd /d "%~dp0"

where node >nul 2>nul
if errorlevel 1 (
  echo [ERROR] Node.js was not found. Install Node.js 22.5 or newer first.
  pause
  exit /b 1
)

where npm >nul 2>nul
if errorlevel 1 (
  echo [ERROR] npm was not found. Reinstall Node.js with npm enabled.
  pause
  exit /b 1
)

node -e "const [major, minor] = process.versions.node.split('.').map(Number); process.exit(major > 22 || (major === 22 && minor >= 5) ? 0 : 1)"
if errorlevel 1 (
  echo [ERROR] Node.js 22.5 or newer is required. Current version:
  node --version
  pause
  exit /b 1
)

if not exist "node_modules\.package-lock.json" (
  echo [SETUP] Installing dependencies...
  call npm install
  if errorlevel 1 (
    echo [ERROR] Dependency installation failed.
    pause
    exit /b 1
  )
)

set "HOST=0.0.0.0"
set "PORT=4173"
set "NODE_ENV=production"

powershell -NoProfile -Command "if (Get-NetTCPConnection -LocalPort %PORT% -State Listen -ErrorAction SilentlyContinue) { exit 1 }"
if errorlevel 1 (
  echo [ERROR] Port %PORT% is already in use. Stop the process below and run this file again:
  netstat -ano | findstr ":%PORT%"
  pause
  exit /b 1
)

echo [BUILD] Preparing the production site...
call npm run build
if errorlevel 1 (
  echo [ERROR] ModelProbe could not be built.
  pause
  exit /b 1
)

set "LAN_IP="
for /f "delims=" %%I in ('powershell -NoProfile -NonInteractive -Command "$configs=@(Get-NetIPConfiguration); $match=$configs.Where({$null -ne $_.IPv4DefaultGateway -and $null -ne $_.IPv4Address}, 'First'); if($match.Count -gt 0){[Console]::Write($match[0].IPv4Address[0].IPAddress)}"') do set "LAN_IP=%%I"

echo.
echo ModelProbe is starting for your trusted local network.
echo Local URL: http://127.0.0.1:%PORT%
if defined LAN_IP echo LAN URL:   http://%LAN_IP%:%PORT%
if not defined LAN_IP echo LAN URL:   Check ipconfig for this computer's IPv4 address.
echo.
echo Keep this window open. If Windows Firewall asks, allow access on Private networks.
echo Press Ctrl+C to stop the server.
echo.

start "" /min powershell -NoProfile -WindowStyle Hidden -Command "$url='http://127.0.0.1:%PORT%'; foreach ($attempt in 1..60) { try { $response=Invoke-WebRequest -UseBasicParsing -Uri $url -TimeoutSec 1; if ($response.StatusCode -eq 200) { Start-Process $url; break } } catch {}; Start-Sleep -Milliseconds 500 }"
call npm start

endlocal
