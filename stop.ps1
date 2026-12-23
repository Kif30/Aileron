$ErrorActionPreference='SilentlyContinue'
if (Test-Path '.jobpilot-processes') { Get-Content '.jobpilot-processes' | ForEach-Object { taskkill /PID ([string]$_) /T /F | Out-Null }; Remove-Item '.jobpilot-processes' }
