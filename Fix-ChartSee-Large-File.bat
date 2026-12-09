@echo off
REM Fix-ChartSee-Commit.bat - FIXES "src refspec main does not match any"
REM Cause: No commit was created, so there is no main branch to push.
REM This shows WHY add failed, fixes .gitignore, and commits app-only files explicitly.
cd /d C:\ChartSee
echo === ChartSee - Diagnose + Fix Commit ===
echo Folder: %CD%
echo.

echo --- 1. Are we in a git repo? ---
git status
echo.

echo --- 2. What files are here? ---
dir /b
echo.
if exist frontend dir /b frontend
if exist server dir /b server
echo.

echo --- 3. What does .gitignore say? (bad line will show here) ---
if exist .gitignore type .gitignore
echo.

echo --- 4. Is frontend/index.html being ignored? ---
if exist frontend\index.html (
  git check-ignore -v frontend\index.html
  if errorlevel 1 echo NOT ignored - good, git should add it
) else (
  echo frontend\index.html NOT FOUND - you are in wrong folder or frontend is elsewhere!
  echo Check: is your app in C:\ChartSee\frontend or C:\chartsee\frontend?
)
echo.

echo --- 5. Fix .gitignore if it is bad ---
echo Re-writing clean .gitignore (app-only, does NOT ignore frontend/server)...
(
  echo .env
  echo .env.*
  echo !.env.example
  echo *.env.local
  echo __pycache__/
  echo *.pyc
  echo .venv/
  echo venv/
  echo *.log
  echo *.bak
  echo *.exe
  echo *.msi
  echo *.pdf
  echo *.zip
  echo *.rar
  echo backup-*/
  echo backup/
  echo AGENTS.md
  echo AUDIT_*.md
  echo CHANGELOG.md
  echo DOCUMENTATION.md
  echo DONATE.md
  echo HANDOFF.md
  echo NEXT_TASKS.md
  echo TRADEMARK.md
  echo Creating-own-AI-code.bat
  echo dir_list.txt
  echo .vscode/
  echo Thumbs.db
) > .gitignore
echo .gitignore rewritten.
echo.

echo --- 6. Add APP FOLDERS explicitly (not git add -A) ---
echo This avoids any stray ignored file blocking the add.
if not exist .git (
  echo No .git found - initing...
  git init
)
git add frontend server src-tauri 2>nul
git add ChartSee-README.md README.md VERSION Package.json .gitignore 2>nul
git add *.bat *.ps1 2>nul
echo.
echo --- 7. What is staged now? ---
git status --short
echo.
echo If the list above is EMPTY, STOP and copy the whole window to me.
echo If the list shows frontend/ server/ etc, press Y to commit.
echo.
set /p OK="List looks good? (Y/N): "
if /i not "%OK%"=="Y" (
  echo Stopped. Nothing pushed.
  pause
  exit /b 0
)
git commit -m "ChartSee - app only, fresh history"
echo.
echo --- 8. Push ---
git branch -M main
git remote add origin https://github.com/devsoul69-creator/ChartSee.git 2>nul
if errorlevel 1 git remote set-url origin https://github.com/devsoul69-creator/ChartSee.git
git push -u origin main --force
echo.
echo DONE. Refresh https://github.com/devsoul69-creator/ChartSee
pause
