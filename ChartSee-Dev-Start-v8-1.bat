@echo off
title ChartSee - One Click Dev Test (No Installer) - v6.1
setlocal EnableDelayedExpansion

REM ============================================================
REM ChartSee - ONE CLICK DEV TEST - v6.1
REM v6.1: Frontend is SPLIT into 10 files - Index.html + css/Style.css + js/01-Api.js..js/08-Init.js.
REM The backend serves the whole frontend/ folder, so subfolders need NO backend change.
REM This .bat preflights all 10 files so a missing file fails LOUD here instead of a blank app.
REM v5: Backend serves frontend, tabs persist per-tab state (symbol/TF/indicators/drawings/view),
REM infinite scroll left fetches older bars via from_time, default count=2000.
REM This removes the old 5173 static server + CORS mismatch that
REM caused "Backend error" / "Failed to fetch" / blank charts.
REM 5173 is still cleaned up if an old dev server is running, and
REM CORS now allows any localhost port for manual Vite/http tests.
REM ============================================================

set "BASE=%~dp0"
if "%BASE:~-1%"=="\" set "BASE=%BASE:~0,-1%"
echo [ChartSee] Batch folder: %BASE%
if not exist "%BASE%\server\main.py" if not exist "%BASE%\private-terminal-v1\server\main.py" (
  if exist "C:\ChartSee\server\main.py" set "BASE=C:\ChartSee"
  if exist "C:\ChartSee\private-terminal-v1\server\main.py" set "BASE=C:\ChartSee"
)
echo [ChartSee] Project: %BASE%
echo.

set "BACKEND_DIR="
set "REQ_FILE="
if exist "%BASE%\server\main.py" (
  set "BACKEND_DIR=%BASE%"
  echo [OK] Found FLAT layout: %BASE%\server\main.py
)
if not defined BACKEND_DIR if exist "%BASE%\private-terminal-v1\server\main.py" (
  set "BACKEND_DIR=%BASE%\private-terminal-v1"
  echo [OK] Found NESTED layout: %BASE%\private-terminal-v1\server\main.py
)
if not defined BACKEND_DIR (
  echo [ERROR] Cannot find server\main.py in %BASE%\server\main.py or private-terminal-v1\server\main.py
  echo Put this .bat in C:\ChartSee\ and double-click again.
  pause
  exit /b 1
)
set "FRONTEND_DIR="
if exist "%BASE%\frontend\index.html" set "FRONTEND_DIR=%BASE%\frontend"
if not defined FRONTEND_DIR if exist "%BASE%\tauri-packaging\frontend\index.html" set "FRONTEND_DIR=%BASE%\tauri-packaging\frontend"
if not defined FRONTEND_DIR (
  echo [ERROR] Cannot find frontend\index.html
  pause
  exit /b 1
)

REM --- v6.1 preflight: the UI is 10 files. A missing one = blank/broken app, so fail LOUD here. ---
set "MISSING="
if not exist "%FRONTEND_DIR%\index.html" if not exist "%FRONTEND_DIR%\Index.html" set "MISSING=%MISSING% Index.html"
if not exist "%FRONTEND_DIR%\css\Style.css" set "MISSING=%MISSING% css\Style.css"
if not exist "%FRONTEND_DIR%\js\01-Api.js" set "MISSING=%MISSING% js\01-Api.js"
if not exist "%FRONTEND_DIR%\js\02-Live.js" set "MISSING=%MISSING% js\02-Live.js"
if not exist "%FRONTEND_DIR%\js\03-Tabs.js" set "MISSING=%MISSING% js\03-Tabs.js"
if not exist "%FRONTEND_DIR%\js\04-Core.js" set "MISSING=%MISSING% js\04-Core.js"
if not exist "%FRONTEND_DIR%\js\05-Data.js" set "MISSING=%MISSING% js\05-Data.js"
if not exist "%FRONTEND_DIR%\js\06-Drawings.js" set "MISSING=%MISSING% js\06-Drawings.js"
if not exist "%FRONTEND_DIR%\js\07-Toolbar.js" set "MISSING=%MISSING% js\07-Toolbar.js"
if not exist "%FRONTEND_DIR%\js\08-Init.js" set "MISSING=%MISSING% js\08-Init.js"
if defined MISSING (
  echo [ERROR] Missing frontend files:%MISSING%
  echo Copy all 10 files ^(Index.html, css\Style.css, js\01-Api.js .. js\08-Init.js^) into %FRONTEND_DIR%
  pause
  exit /b 1
)
echo [OK] Frontend split files present ^(Index.html + css\Style.css + js\01-Api.js..08-Init.js^)
if exist "%BACKEND_DIR%\Requirements.txt" set "REQ_FILE=%BACKEND_DIR%\Requirements.txt"
if not defined REQ_FILE if exist "%BACKEND_DIR%\requirements.txt" set "REQ_FILE=%BACKEND_DIR%\requirements.txt"
if not defined REQ_FILE if exist "%BASE%\Requirements.txt" set "REQ_FILE=%BASE%\Requirements.txt"
if not defined REQ_FILE if exist "%BASE%\requirements.txt" set "REQ_FILE=%BASE%\requirements.txt"
echo [OK] Backend:  %BACKEND_DIR%
echo [OK] Frontend: %FRONTEND_DIR%
if defined REQ_FILE ( echo [OK] Requirements: %REQ_FILE% ) else ( echo [WARNING] No Requirements.txt - will install default set )
echo.

REM --- Check Python (runtime check, NOT %errorlevel% in a block) ---
where python >nul 2>nul
if errorlevel 1 (
  echo [ERROR] python not found. Install Python 3.14 and tick "Add to PATH".
  pause
  exit /b 1
)
python --version
echo.

if not exist "%APPDATA%\ChartSee\accounts.json" (
  echo [INFO] No encrypted accounts.json yet - backend will start with no broker logins.
  echo [INFO] If .env has XM/HFM logins, the backend migrates them once on startup. Otherwise add a login in ChartSee.
) else (
  echo [OK] Encrypted accounts.json found.
)
echo.

REM --- Deps: use labels so the outer else can never bind to the nested if ---
echo [1/4] Checking Python deps...
python -c "import fastapi, uvicorn, pydantic, dotenv" >nul 2>nul
if not errorlevel 1 goto :deps_ok
echo Deps missing - installing... (first time only, 1-2 min)
if defined REQ_FILE (
  echo Installing from %REQ_FILE%
  python -m pip install -r "%REQ_FILE%" --no-warn-script-location
) else (
  python -m pip install fastapi==0.115.0 "uvicorn[standard]==0.30.0" MetaTrader5==5.0.6231 pandas numpy pydantic python-dotenv==1.0.1 --no-warn-script-location
)
if errorlevel 1 (
  echo [ERROR] pip install REALLY failed - see errors above.
  echo Try: python -m pip install -r "%REQ_FILE%"
  pause
  exit /b 1
)
echo [OK] pip install finished.
goto :deps_done
:deps_ok
echo [OK] Deps already installed - skipping pip install.
:deps_done
echo.

echo [2/4] Stopping old servers on 8000 / 5173...
for /f "tokens=5" %%a in ('netstat -ano ^| findstr :8000 ^| findstr LISTENING') do taskkill /F /PID %%a >nul 2>nul
for /f "tokens=5" %%a in ('netstat -ano ^| findstr :5173 ^| findstr LISTENING') do taskkill /F /PID %%a >nul 2>nul
ping -n 3 127.0.0.1 >nul
echo.

echo [3/4] Starting BACKEND: cd /d "%BACKEND_DIR%" ^&^& python -m server.main
start "ChartSee Backend" cmd /k "cd /d "%BACKEND_DIR%" && python -m server.main"
echo Backend window opened - look for: Uvicorn running on http://127.0.0.1:8000
echo.

echo Waiting for backend...
set "READY=0"
for /l %%i in (1,1,30) do (
  powershell -NoProfile -Command "try { (Invoke-WebRequest -UseBasicParsing -TimeoutSec 2 http://127.0.0.1:8000/health).StatusCode } catch { exit 1 }" >nul 2>nul
  if !errorlevel! equ 0 ( set "READY=1" & goto :ready )
  ping -n 2 127.0.0.1 >nul
  echo  ... waiting %%i/30
)
:ready
if "%READY%"=="1" ( echo. & echo [OK] Backend UP: http://127.0.0.1:8000/health ) else ( echo. & echo [WARNING] Backend did not answer in 30s. Check the "ChartSee Backend" window. )
echo.

echo [4/4] Checking UI + candles...
set "UI_URL=http://127.0.0.1:8000/"
if "%READY%"=="1" (
  powershell -NoProfile -Command "try { $r=Invoke-WebRequest -UseBasicParsing -TimeoutSec 5 http://127.0.0.1:8000/; if($r.Content -match 'ChartSee'){ Write-Host '[OK] Backend serves the UI'; exit 0 } else { Write-Host '[WARN] Backend / did not contain ChartSee'; exit 1 } } catch { Write-Host ('[WARN] Backend / failed: ' + $_.Exception.Message); exit 1 }"
  if not errorlevel 1 (
    set "UI_URL=http://127.0.0.1:8000/"
  ) else (
    echo [WARN] Backend is up but does not serve the UI - starting static frontend on 5173...
    start "ChartSee Frontend" cmd /k "cd /d "%FRONTEND_DIR%" && python -m http.server 5173"
    set "UI_URL=http://127.0.0.1:5173/index.html"
  )
  powershell -NoProfile -Command "try { $c=Invoke-RestMethod -TimeoutSec 5 'http://127.0.0.1:8000/candles?symbol=XAUUSD&timeframe=M15&count=5'; if($c.Count -gt 0){ Write-Host ('[OK] Candles OK: ' + $c.Count + ' bars') } else { Write-Host '[WARN] Backend up but /candles returned 0 bars. Click Connect MT5 or check .env.' } } catch { Write-Host ('[WARN] /candles failed: ' + $_.Exception.Message) }"
) else (
  echo [WARN] Not opening the browser because the backend is not ready.
)
echo.

if "%READY%"=="1" (
  echo Opening ChartSee: !UI_URL!
  start "" "!UI_URL!"
)
echo.
echo ============================================================
echo  ChartSee DEV RUNNING (no installer)
echo  UI:      !UI_URL!
echo  Health:  http://127.0.0.1:8000/health
echo  Candles: http://127.0.0.1:8000/candles?symbol=XAUUSD^&timeframe=M15^&count=5
echo  DEMO = Paper only. PIN 1234.
echo ============================================================
echo  If the chart is blank:
echo   1. Click "Connect MT5" in the app.
echo   2. Check the "ChartSee Backend" window for MT5/login errors.
echo   3. Try symbol XAUUSD or GOLD# (broker name may differ).
echo   4. Open F12 - Console/Network shows the real /candles response.
echo ============================================================
echo  TO STOP: press any key here.
echo ============================================================
pause >nul
echo Stopping...
for /f "tokens=5" %%a in ('netstat -ano ^| findstr :8000 ^| findstr LISTENING') do taskkill /F /PID %%a >nul 2>nul
for /f "tokens=5" %%a in ('netstat -ano ^| findstr :5173 ^| findstr LISTENING') do taskkill /F /PID %%a >nul 2>nul
taskkill /FI "WINDOWTITLE eq ChartSee Backend*" /F >nul 2>nul
taskkill /FI "WINDOWTITLE eq ChartSee Frontend*" /F >nul 2>nul
echo Stopped.
ping -n 3 127.0.0.1 >nul
exit /b 0
