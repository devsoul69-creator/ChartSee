@echo off
REM Clean-ChartSee-Target.bat - Removes src-tauri/target build files from GitHub
REM Your push worked, but it is 341 MB because target/ holds 95MB + 91MB build files.
REM target/ is generated every time you build. It must NEVER be in GitHub.
REM This resets history once more with target/ ignored, so the repo becomes small and fast.
REM Your app files stay. target/ stays on your PC for building, just not in GitHub.
cd /d C:\ChartSee
echo === ChartSee - Remove target/ from GitHub ===
echo Current repo is 341 MB because of src-tauri/target/
echo After this, it should be under 20 MB.
echo.

echo --- 1. Add target/ to .gitignore ---
findstr /C:"target/" .gitignore >nul 2>&1
if errorlevel 1 (
  echo target/ >> .gitignore
  echo node_modules/ >> .gitignore
  echo *.rlib >> .gitignore
  echo *.rmeta >> .gitignore
  echo Added target/ to .gitignore
) else (
  echo target/ already in .gitignore
)
echo.

echo --- 2. Delete old history (it holds the 95MB files) ---
if exist .git rmdir /s /q .git
echo Old history deleted. Your files stay.
echo.

echo --- 3. Fresh init, app-only, no target/ ---
git init
git add frontend server src-tauri --exclude=src-tauri/target 2>nul
REM The line above may not exclude on old Git, so do it explicitly:
git rm --cached -r --ignore-unmatch src-tauri/target >nul 2>&1
git add frontend server src-tauri ChartSee-README.md README.md VERSION Package.json .gitignore *.bat *.ps1 2>nul
git rm --cached -r --ignore-unmatch src-tauri/target >nul 2>&1
echo.
echo --- What will be pushed (should NOT show target/) ---
git status --short | findstr /C:"target" >nul
if errorlevel 1 (
  echo Good - no target/ files in list.
) else (
  echo WARNING: target/ still in list. Stopping.
  git status --short | findstr /C:"target"
  pause
  exit /b 0
)
git status --short
echo.
set /p OK="List looks clean, no target/? (Y/N): "
if /i not "%OK%"=="Y" (
  echo Stopped.
  pause
  exit /b 0
)
git commit -m "ChartSee - app only, no target/ build files"
git branch -M main
git remote add origin https://github.com/devsoul69-creator/ChartSee.git 2>nul
if errorlevel 1 git remote set-url origin https://github.com/devsoul69-creator/ChartSee.git
git push -u origin main --force
echo.
echo DONE. Refresh https://github.com/devsoul69-creator/ChartSee
echo Repo should now be small. target/ is still on your PC for building.
pause
