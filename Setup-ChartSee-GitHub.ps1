# Setup-ChartSee-GitHub.ps1
# ONE-TIME SETUP: Turn C:\ChartSee into a Git repo and connect it to GitHub.
# Run: Right-click this file -> Run with PowerShell (or: powershell -ExecutionPolicy Bypass -File "C:\ChartSee\Setup-ChartSee-GitHub.ps1")
# It NEVER uploads .env / passwords / secrets. See .gitignore below.
$ErrorActionPreference = "Stop"
$ChartSee = "C:\ChartSee"

Write-Host "=== ChartSee - GitHub Setup ===" -ForegroundColor Cyan
Write-Host "Folder: $ChartSee" -ForegroundColor Gray

# 1. Check folder exists
if (-not (Test-Path $ChartSee)) { Write-Host "ERROR: $ChartSee not found. Create the folder first." -ForegroundColor Red; Read-Host "Press Enter to close"; exit 1 }
Set-Location $ChartSee

# 2. Check git
$git = Get-Command git -ErrorAction SilentlyContinue
if (-not $git) {
  Write-Host "Git is not installed." -ForegroundColor Yellow
  Write-Host "Installing with winget... (if this fails, install from https://git-scm.com/download/win)"
  try { winget install --id Git.Git -e --accept-source-agreements --accept-package-agreements } catch { Write-Host "winget failed. Install Git manually, restart PowerShell, run this script again." -ForegroundColor Red; Read-Host "Press Enter"; exit 1 }
  Write-Host "Git installed. CLOSE this window, reopen PowerShell, run this script again." -ForegroundColor Green; Read-Host "Press Enter"; exit 0
}
Write-Host "Git found: $(git --version)" -ForegroundColor Green

# 3. Git identity (only if not set yet)
$curName = git config --global user.name 2>$null
$curEmail = git config --global user.email 2>$null
if (-not $curName) { $n = Read-Host "Your Git name (e.g. Kuganathan)"; if ($n) { git config --global user.name $n } }
if (-not $curEmail) { $e = Read-Host "Your Git email (e.g. your email for GitHub)"; if ($e) { git config --global user.email $e } }

# 4. Create .gitignore - PROTECTS SECRETS. Never commit .env / passwords.
$gitignore = @"
# ChartSee - never upload secrets
.env
.env.*
!.env.example
*.env.local

# Python
__pycache__/
*.pyc
*.pyo
.venv/
venv/
*.log

# Backups / local only
backup-*/
backup/
*.bak
*.zip

# Windows / editor
Thumbs.db
Desktop.ini
.vscode/
.idea/
"@
if (-not (Test-Path ".gitignore")) { Set-Content -Path ".gitignore" -Value $gitignore -Encoding UTF8; Write-Host "Created .gitignore (protects .env)" -ForegroundColor Green }
else { Write-Host ".gitignore already exists - kept your version" -ForegroundColor Gray }

# 5. Init repo if needed
if (-not (Test-Path ".git")) { git init; Write-Host "git init done" -ForegroundColor Green }
else { Write-Host "Git repo already exists" -ForegroundColor Gray }

# 6. First commit (safe - .gitignore already in place, so .env is NOT added)
Write-Host ""
Write-Host "Checking what will be committed (should NOT show .env)..." -ForegroundColor Yellow
git status --short | Select-Object -First 30
$ok = Read-Host "Look OK? .env must NOT be listed above. Continue? (Y/N)"
if ($ok -ne "Y" -and $ok -ne "y") { Write-Host "Stopped. Nothing committed." -ForegroundColor Yellow; exit 0 }
git add -A
# If nothing to commit, git commit will fail - handle it
try { git commit -m "Initial ChartSee commit" } catch { Write-Host "Nothing new to commit (already committed)." -ForegroundColor Gray }

# 7. GitHub remote
$gh = Get-Command gh -ErrorAction SilentlyContinue
$ghUser = Read-Host "Your GitHub username"
if (-not $ghUser) { Write-Host "Username needed. Stopped." -ForegroundColor Red; exit 1 }
$repoName = Read-Host "Repo name [press Enter for ChartSee]"
if (-not $repoName) { $repoName = "ChartSee" }
$remoteUrl = "https://github.com/$ghUser/$repoName.git"

# Ask public vs private - this decides if Meta AI can open links
Write-Host ""
Write-Host "Private = only you can see it. I CANNOT open private links - you still upload files here." -ForegroundColor Yellow
Write-Host "Public = anyone can see it. I CAN open public links - you just paste a link." -ForegroundColor Yellow
$vis = Read-Host "Make repo Public so I can open links? (Y = Public, N = Private) [N]"
$isPublic = ($vis -eq "Y" -or $vis -eq "y")

if ($gh) {
  Write-Host "gh CLI found. Trying to create repo on GitHub automatically..." -ForegroundColor Cyan
  $visFlag = if ($isPublic) { "--public" } else { "--private" }
  try {
    gh repo create "$ghUser/$repoName" $visFlag --source . --remote origin --push
    Write-Host ""
    Write-Host "DONE! Repo created and pushed: https://github.com/$ghUser/$repoName" -ForegroundColor Green
    Write-Host "Next: after every fix, double-click Push-ChartSee.bat to upload updates." -ForegroundColor Cyan
    Read-Host "Press Enter to close"; exit 0
  } catch {
    Write-Host "gh create failed (maybe repo already exists or not logged in). Falling back to manual steps below." -ForegroundColor Yellow
    Write-Host "If not logged in, run: gh auth login" -ForegroundColor Gray
  }
}

# Manual path (no gh, or gh failed)
Write-Host ""
Write-Host "=== MANUAL STEP (2 minutes) ===" -ForegroundColor Cyan
Write-Host "1. Go to https://github.com/new"
Write-Host "2. Repository name: $repoName"
if ($isPublic) { Write-Host "3. Choose Public" } else { Write-Host "3. Choose Private" }
Write-Host "4. Do NOT tick 'Add a README' / .gitignore / license (we already have them)"
Write-Host "5. Click Create repository"
Write-Host ""
Read-Host "Press Enter AFTER you created the repo on GitHub"

$hasRemote = git remote 2>$null
if ($hasRemote -contains "origin") { git remote set-url origin $remoteUrl } else { git remote add origin $remoteUrl }
Write-Host "Remote set to: $remoteUrl" -ForegroundColor Green
git branch -M main
git push -u origin main
Write-Host ""
Write-Host "DONE! Pushed to https://github.com/$ghUser/$repoName" -ForegroundColor Green
Write-Host "Next: after every fix, double-click Push-ChartSee.bat" -ForegroundColor Cyan
Read-Host "Press Enter to close"
