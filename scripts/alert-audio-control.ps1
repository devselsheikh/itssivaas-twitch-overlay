param([ValidateSet('start','stop','restart')][string]$Action = 'start')
$ErrorActionPreference = 'Stop'
$daemon = Join-Path $PSScriptRoot 'alert-audio.ps1'

function Get-AudioService {
  Get-CimInstance Win32_Process -Filter "Name='powershell.exe'" |
    Where-Object { $_.CommandLine -match '-File.+alert-audio\.ps1' }
}
function Stop-AudioService {
  foreach ($process in @(Get-AudioService)) { Stop-Process -Id $process.ProcessId -ErrorAction Stop }
}
function Start-AudioService {
  if (Get-AudioService) { return }
  Start-Process -FilePath 'powershell.exe' -ArgumentList "-NoProfile -ExecutionPolicy Bypass -File `"$daemon`"" -WindowStyle Hidden
}

if ($Action -eq 'stop') { Stop-AudioService; exit }
if ($Action -eq 'restart') { Stop-AudioService; Start-Sleep -Milliseconds 250 }
Start-AudioService
