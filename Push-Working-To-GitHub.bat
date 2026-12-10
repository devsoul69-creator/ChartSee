@echo off
REM ============================================================
REM ChartSee - Push CURRENT WORKING files to GitHub
REM SAFE MODE: pushes to a WORKING branch, NOT to main.
REM main stays as your working baseline until fixes pass.
REM Repo: https://github.com/devsoul69-creator/ChartSee
REM ============================================================
setlocal EnableDelayedExpansion
cd /d C:\ChartSee
if errorlevel 1 (
  echo [ERROR] C:\ChartSee not found. Edit this .bat if your folder is different.
  pause
  exit /b 1
)
if not exist ".git" (
  echo [ERROR] No .git folder in C:\ChartSee
  echo Run this inside your ChartSee repo folder.
  pause
  exit /b 1
)
echo.
echo === ChartSee - Push WORKING files to GitHub ===
echo Folder: %CD%
echo.
git branch --show-current
git remote -v | findstr /I "origin"
echo.
echo === Files that will be pushed (git status) ===
git status --short
echo.
echo === Safety: .env / DB / build output must be ignored ===
git check-ignore -v .env 2>nul
if exist "%APPDATA%\ChartSee\data\terminal.db" echo [INFO] Local DB is in %APPDATA%, not in repo - good, not pushed.
echo.
REM --- Branch name with date ---
for /f "tokens=2-4 delims=/ " %%a in ('date /t') do set D=%%c-%%a-%%b
set BRANCH=working-%D%
echo Target branch: %BRANCH%
echo Target: origin %BRANCH%  (main is NOT touched)
echo.
set /p GO=Push current working files to branch %BRANCH%? Type YES to continue: 
if /I not "%GO%"=="YES" (
  echo Cancelled. Nothing pushed.
  pause
  exit /b 0
)
echo.
echo === Creating / switching to working branch ===
git checkout -b %BRANCH% 2>nul
if errorlevel 1 git checkout %BRANCH%
echo.
echo === Adding files (respects .gitignore) ===
git add -A
echo.
echo === What changed vs last commit ===
git diff --cached --stat
echo.
set /p MSG=Commit message [Enter = Working files before wDayRefs / Ctrl+K / Workspaces fix]: 
if "%MSG%"=="" set MSG=Working files before wDayRefs / Ctrl+K / Workspaces fix
echo.
git commit -m "%MSG%"
if errorlevel 1 (
  echo [INFO] Nothing to commit - working tree already clean.
) else (
  echo Committed.
)
echo.
echo === Pushing to GitHub branch %BRANCH% ===
git push -u origin %BRANCH%
if errorlevel 1 (
  echo.
  echo [ERROR] Push failed. Check: are you logged in to GitHub? Is origin correct?
  echo Try: git push -u origin %BRANCH%
  pause
  exit /b 1
)
echo.
echo ============================================================
echo DONE. Pushed to branch: %BRANCH%
echo main was NOT overwritten. Your working baseline is safe.
echo.
echo Next: copy the commit hash below and send it to me,
echo then upload the 3 live files: Index.html, 05-Data.js, 03-Tabs.js
echo ============================================================
git log --oneline -3
git branch --show-current
pause
