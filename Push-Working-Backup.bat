@echo off
REM Push-WORKING-Backup.bat - Push ONLY the working backup to GitHub, clean.
REM Run this in C:\ChartSee AFTER you have restored the working backup files.
REM It removes junk from git (target, .vs, exe, pdf) and commits ONLY ChartSee code.
cd /d C:\ChartSee
echo === 1. Show what GitHub has now (before) ===
git log --oneline -5
git ls-files | findstr /I "target .vs .exe .pdf Joplin" | more
echo.
echo === 2. Make .gitignore block junk ===
if not exist .gitignore echo # ChartSee ignore > .gitignore
findstr /C:"src-tauri/target/" .gitignore >nul || echo src-tauri/target/ >> .gitignore
findstr /C:".vs/" .gitignore >nul || echo .vs/ >> .gitignore
findstr /C:"*.exe" .gitignore >nul || echo *.exe >> .gitignore
findstr /C:"*.pdf" .gitignore >nul || echo *.pdf >> .gitignore
findstr /C:"*.rlib" .gitignore >nul || echo *.rlib >> .gitignore
findstr /C:"*.rmeta" .gitignore >nul || echo *.rmeta >> .gitignore
findstr /C:".venv/" .gitignore >nul || echo .venv/ >> .gitignore
findstr /C:"__pycache__/" .gitignore >nul || echo __pycache__/ >> .gitignore
findstr /C:".env" .gitignore >nul || echo .env >> .gitignore
findstr /C:"data/" .gitignore >nul || echo data/ >> .gitignore
echo.
echo === 3. Untrack junk already in GitHub (keeps local files, removes from repo) ===
git rm -r --cached src-tauri/target .vs 2>nul
git rm --cached *.exe *.pdf 2>nul
git rm --cached Joplin-Setup-*.exe 2>nul
echo.
echo === 4. Add ONLY ChartSee code ===
git add frontend/ server/ src-tauri/tauri.conf.json src-tauri/Cargo.toml src-tauri/src/ README.md ChartSee-README.md VERSION .gitignore ChartSee-Dev-Start-v8-1.bat
echo.
echo === 5. What will be committed ===
git status --short
echo.
echo === 6. Commit + push ===
set /p MSG=Commit message [working backup - revert to working state]: 
if "%MSG%"=="" set MSG=working backup - revert to working state
git commit -m "%MSG%"
git push origin main
echo.
echo === 7. Verify ===
git log --oneline -3
git ls-files | find /c /v "" 
echo DONE - copy the new commit hash above and paste it in chat.
pause
