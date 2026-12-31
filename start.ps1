$ErrorActionPreference = 'Stop'
if (-not (Get-Command node -ErrorAction SilentlyContinue)) { throw 'Node.js 20 or newer is required.' }
if (-not (Get-Command py -ErrorAction SilentlyContinue)) { throw 'Python 3.11 or newer is required. Install from python.org and enable the py launcher.' }
if (-not (Test-Path 'node_modules')) { npm install }
if (-not (Test-Path 'backend/.venv-repair/Scripts/python.exe')) { py -3.12 -m venv backend/.venv-repair; if ($LASTEXITCODE -ne 0) { throw 'Python 3.12 is required to create the API environment.' } }
$python=(Resolve-Path 'backend/.venv-repair/Scripts/python.exe').Path
try { & $python --version | Out-Null } catch { throw 'The backend Python environment cannot start. Remove backend/.venv-repair and rerun start.ps1.' }
& $python -m pip install -r backend/requirements.txt
if (-not $env:DATABASE_URL -and (Get-Command docker -ErrorAction SilentlyContinue)) { docker compose up -d --wait postgres; if ($LASTEXITCODE -ne 0) { throw 'PostgreSQL did not become ready.' }; $env:DATABASE_URL='postgresql+psycopg://jobpilot:jobpilot-local-only@127.0.0.1:5432/jobpilot' }
if (-not $env:DATABASE_URL) { $env:DATABASE_URL='sqlite:///./jobpilot.db'; Write-Warning 'Docker unavailable; using local SQLite. PostgreSQL can be enabled through DATABASE_URL.' }
$env:NEXT_PUBLIC_API_BASE_URL='http://127.0.0.1:8000/api'
& $python -m alembic -c 'backend/alembic.ini' upgrade head; if ($LASTEXITCODE -ne 0) { throw 'Database migration failed.' }
$api=Start-Process -FilePath $python -ArgumentList '-m','uvicorn','app.main:app','--app-dir','backend','--host','127.0.0.1','--port','8000' -PassThru -WindowStyle Hidden
$webPort=3000
$probe=New-Object System.Net.Sockets.TcpClient
try { $pending=$probe.ConnectAsync('127.0.0.1',$webPort); if ($pending.Wait(300) -and $probe.Connected) { $webPort=3010 } } catch {} finally { $probe.Dispose() }
$web=Start-Process -FilePath 'npm.cmd' -ArgumentList 'run','dev','--','--hostname','127.0.0.1','--port',[string]$webPort -PassThru -WindowStyle Hidden
Set-Content '.jobpilot-processes' "$($api.Id)`n$($web.Id)"
$apiReady=$false
for ($i=0; $i -lt 30; $i++) { try { $h=Invoke-RestMethod 'http://127.0.0.1:8000/api/health' -TimeoutSec 2; if ($h.status -eq 'ok') { $apiReady=$true; break } } catch {}; if ($api.HasExited) { throw "JobPilot API process exited with code $($api.ExitCode)." }; Start-Sleep -Seconds 1 }
if (-not $apiReady) { throw 'Backend did not become ready. Check Python or database setup.' }
try { Invoke-RestMethod 'http://127.0.0.1:8000/api/discovery/health' -TimeoutSec 5 | Out-Null } catch { throw 'The API port is occupied by a process that is not the current JobPilot discovery backend.' }
try { Invoke-WebRequest "http://127.0.0.1:$webPort" -TimeoutSec 20 | Out-Null } catch { if ($web.HasExited) { throw "Frontend process exited with code $($web.ExitCode)." }; throw "API started, but frontend port $webPort did not respond." }
Write-Host 'JobPilot API: http://127.0.0.1:8000/docs'; Write-Host "JobPilot web: http://127.0.0.1:$webPort"
