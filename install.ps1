$ErrorActionPreference='Stop'
if (-not (Get-Command node -ErrorAction SilentlyContinue)) { throw 'Install Node.js 20+ from nodejs.org, then rerun this script.' }
if (-not (Get-Command py -ErrorAction SilentlyContinue)) { throw 'Install Python 3.11+ from python.org and enable the py launcher, then rerun.' }
if (-not (Test-Path '.env')) { Copy-Item '.env.example' '.env' }
npm install
if ($LASTEXITCODE -ne 0) { throw 'Frontend dependency installation failed. Check npm connectivity.' }
if (-not (Test-Path 'backend/.venv-repair/Scripts/python.exe')) { py -3.12 -m venv backend/.venv-repair; if ($LASTEXITCODE -ne 0) { throw 'Python interpreter could not create the backend environment.' } }
& 'backend/.venv-repair/Scripts/python.exe' -m pip install -r backend/requirements.txt
if ($LASTEXITCODE -ne 0) { throw 'Backend dependency installation failed.' }
if (Get-Command docker -ErrorAction SilentlyContinue) { Write-Host 'Docker detected. The start script will start local PostgreSQL.' } else { Write-Warning 'Docker is unavailable. JobPilot uses local SQLite unless DATABASE_URL is configured for native PostgreSQL.' }
$taskName='JobPilot local services'
$action=New-ScheduledTaskAction -Execute 'powershell.exe' -Argument "-NoProfile -ExecutionPolicy Bypass -File `"$PSScriptRoot\start.ps1`""
$trigger=New-ScheduledTaskTrigger -AtLogOn -User "$env:USERDOMAIN\$env:USERNAME"
Register-ScheduledTask -TaskName $taskName -Action $action -Trigger $trigger -Description 'Starts the local JobPilot API monitoring worker and dashboard at user login.' -Force | Out-Null
Write-Host 'Installation complete. Run ./start.ps1.'
