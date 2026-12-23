$ErrorActionPreference='Stop'
$stamp=Get-Date -Format 'yyyyMMdd-HHmmss'
if (Get-Command docker -ErrorAction SilentlyContinue) { docker compose exec -T postgres pg_dump -U jobpilot jobpilot > "jobpilot-$stamp.sql"; if ($LASTEXITCODE -ne 0) { throw 'Database backup failed.' } }
elseif (Test-Path 'jobpilot.db') { Copy-Item 'jobpilot.db' "jobpilot-$stamp.db" }
else { throw 'No database found. Start JobPilot once first.' }
Write-Host "Backup written: jobpilot-$stamp"
