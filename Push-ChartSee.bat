@echo off
REM Push-ChartSee.bat - FIXED 2026-12-09 - App-only, no git add -A
REM Old version used git add -A, which tried to add .vs/ (locked by Visual Studio) and failed the whole push.
REM This version adds ONLY frontend/, server/, src-tauri/ (no target/), README, .gitignore, .bat/.ps1
REM Junk like .vs/, build/, data/, order_test.json never gets added, so it can never block the push.
cd /d C:\ChartSee
echo === ChartSee - Push to GitHub (App-only) ===
echo Folder: %CD%
echo.

echo --- 1. Make sure junk is ignored ---
for %%I in (.vs/ .github/ build/ data/ Docs/ mq5/ *.vsidx *.vspscc order_test.json server.spec test_min.py test_paths.py) do (
  findstr /C:"%%I" .gitignore >nul 2>&1
  if errorlevel 1 echo %%I>> .gitignore
)
findstr /C:"target/" .gitignore >nul 2>&1
if errorlevel 1 echo target/>> .gitignore
findstr /C:".env" .gitignore >nul 2>&1
if errorlevel 1 echo .env>> .gitignore
echo .gitignore updated.
echo.

echo --- 2. Untrack junk if it was ever added before (keeps files on PC, removes from Git) ---
git rm --cached -r --ignore-unmatch .vs .github build data Docs mq5 >nul 2>&1
git rm --cached --ignore-unmatch order_test.json server.spec test_min.py test_paths.py .env >nul 2>&1
git rm --cached -r --ignore-unmatch src-tauri/target >nul 2>&1
echo.

echo --- 3. Add APP ONLY (not git add -A) ---
git add frontend server src-tauri
git rm --cached -r --ignore-unmatch src-tauri/target >nul 2>&1
git add ChartSee-README.md README.md VERSION Package.json .gitignore 2>nul
git add *.bat *.ps1 2>nul
echo.
echo --- What will be pushed: ---
git status --short
echo.
echo If you see .vs/ or build/ or data/ above, STOP and copy the window to me.
echo If you only see frontend/ server/ src-tauri/ README .bat .ps1, it is good.
echo.
set /p MSG="What did you change? (press Enter for auto message): "
if "%MSG%"=="" set MSG=ChartSee update
git commit -m "%MSG%"
echo.
echo --- 4. Push ---
git branch -M main
git remote add origin https://github.com/devsoul69-creator/ChartSee.git 2>nul
if errorlevel 1 git remote set-url origin https://github.com/devsoul69-creator/ChartSee.git
git push -u origin main
echo.
echo DONE. Check https://github.com/devsoul69-creator/ChartSee - your files are updated.
pause
