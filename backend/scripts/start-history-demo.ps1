param(
  [ValidateSet('SalesBI_Simulation_25M', 'SalesBI_HistoryDemo_2026113002')]
  [string]$Database = 'SalesBI_Simulation_25M'
)
$ErrorActionPreference = 'Stop'
$env:BI_DATABASE_NAME = $Database
Write-Host "BI read-only source: $Database (academic simulation)"
Write-Host 'Authentication and operational APIs continue using DB_NAME from backend/.env.'
node --watch src/index.js
