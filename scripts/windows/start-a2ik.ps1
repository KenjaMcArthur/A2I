# Start A2IK on Windows with one double-click (via start-a2ik.cmd or the "Start A2IK" desktop shortcut).
# It does what you would otherwise type in PowerShell:
#   1. start Docker Desktop if needed, then the database (docker compose up)
#   2. get the latest version from GitHub, only when on main with no unsaved changes to tracked files
#   3. install packages, give the database its own password (first time only), apply database migrations, refresh the database client
#   4. start the app and open http://localhost:3000 once it answers
# Close this window to stop the app. Nothing here deletes data or changes your code.
# -Prepare does steps 1 to 3 only (used to check the script without starting the app).

param([switch]$Prepare)

# "Continue", not "Stop": Windows PowerShell 5.1 treats any text a program writes to its error stream as a failure
# under "Stop". Each step checks the program's exit code instead.
$ErrorActionPreference = "Continue"
$Url = "http://localhost:3000"
$Repo = Resolve-Path (Join-Path $PSScriptRoot "..\..")
Set-Location $Repo
$Host.UI.RawUI.WindowTitle = "A2IK (close this window to stop the app)"

function Step($text) { Write-Host ""; Write-Host "== $text" -ForegroundColor Cyan }
function Fail($text) {
  Write-Host ""
  Write-Host "A2IK could not start: $text" -ForegroundColor Red
  Read-Host "Press Enter to close this window"
  exit 1
}
function Run($what, [scriptblock]$command) {
  & $command
  if ($LASTEXITCODE -ne 0) { Fail "$what failed (see the messages above)." }
}
function AppAnswers {
  try { Invoke-WebRequest -Uri $Url -UseBasicParsing -TimeoutSec 3 | Out-Null; return $true } catch { return $false }
}

Write-Host "Starting A2IK from $Repo" -ForegroundColor Green

# Already running (for example, started earlier)? Just open the browser.
if (-not $Prepare -and (AppAnswers)) {
  Write-Host "A2IK is already running. Opening $Url"
  Start-Process $Url
  Start-Sleep -Seconds 3
  exit 0
}

# 1. Docker and the database
Step "Checking Docker"
docker info *> $null
if ($LASTEXITCODE -ne 0) {
  $dockerApp = Join-Path $env:ProgramFiles "Docker\Docker\Docker Desktop.exe"
  if (-not (Test-Path $dockerApp)) { Fail "Docker Desktop is not installed at $dockerApp." }
  Write-Host "Starting Docker Desktop (this can take a minute)..."
  Start-Process $dockerApp
  $ready = $false
  for ($i = 0; $i -lt 60; $i++) {
    Start-Sleep -Seconds 3
    docker info *> $null
    if ($LASTEXITCODE -eq 0) { $ready = $true; break }
  }
  if (-not $ready) { Fail "Docker Desktop did not start within 3 minutes. Open it yourself, wait until it says it is running, then try again." }
}
Step "Starting the database"
Run "Starting the database" { docker compose up -d --wait }

# 2. Latest version from GitHub (only on main with no unsaved changes to tracked files)
Step "Checking for updates"
$branch = (git rev-parse --abbrev-ref HEAD).Trim()
$changes = git status --porcelain --untracked-files=no
if ($branch -ne "main") {
  Write-Host "You are on branch '$branch', so no update was downloaded. (To go back: git checkout main)" -ForegroundColor Yellow
} elseif ($changes) {
  Write-Host "There are unsaved changes to project files, so no update was downloaded." -ForegroundColor Yellow
} else {
  git pull --ff-only
  if ($LASTEXITCODE -ne 0) { Write-Host "Could not download updates (offline?). Starting the version you have." -ForegroundColor Yellow }
}

# 3. Packages, database migrations and the database client
Step "Installing packages"
Run "Installing packages" { pnpm install --frozen-lockfile }
Step "Checking the database password"
Run "Setting the database password" { pnpm db:password }
Step "Applying database updates"
Run "Applying database updates" { pnpm exec prisma migrate deploy }
Step "Refreshing the database client"
Run "Refreshing the database client" { pnpm db:generate }
# Adds any new demo users and clears demo sign-in lockouts; it never touches acquisitions.
Step "Updating the demo users"
Run "Updating the demo users" { pnpm db:seed }

if ($Prepare) { Write-Host ""; Write-Host "Prepared: Docker, database, updates, packages and migrations are ready." -ForegroundColor Green; exit 0 }

# 4. Open the browser once the app answers, then run the app in this window
Step "Starting the app"
$opener = "for (`$i = 0; `$i -lt 120; `$i++) { try { Invoke-WebRequest -Uri '$Url' -UseBasicParsing -TimeoutSec 3 | Out-Null; Start-Process '$Url'; break } catch { Start-Sleep -Seconds 2 } }"
Start-Process powershell -WindowStyle Hidden -ArgumentList "-NoProfile", "-Command", $opener
Write-Host "Your browser will open at $Url when the app is ready. Close this window to stop A2IK." -ForegroundColor Green
pnpm dev
Read-Host "The app has stopped. Press Enter to close this window"
