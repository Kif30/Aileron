param([Parameter(Mandatory=$true)][string]$Backup)
$resolved=(Resolve-Path -LiteralPath $Backup).Path
if ($resolved.EndsWith('.sql')) { Get-Content -Raw -LiteralPath $resolved | docker compose exec -T postgres psql -U jobpilot jobpilot; if ($LASTEXITCODE -ne 0) { throw 'Restore failed.' } }
elseif ($resolved.EndsWith('.db')) { Copy-Item -LiteralPath $resolved -Destination 'jobpilot.db' -Force }
else { throw 'Backup must be a .sql or .db file.' }
