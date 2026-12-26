param(
  [string]$Server = 'localhost',
  [string]$StartDate = '2024-12-01',
  [string]$EndDate = '2026-12-21',
  [double]$ScaleFactor = 1.0,
  [int]$RandomSeed = 20261221
)

$ErrorActionPreference = 'Stop'

function Invoke-SqlFile([string]$Path, [string]$Database = 'master') {
  $text = [System.IO.File]::ReadAllText($Path, [System.Text.Encoding]::UTF8)
  $batches = [regex]::Split($text, '(?im)^\s*GO\s*$') | Where-Object { $_.Trim().Length -gt 0 }
  $conn = New-Object System.Data.SqlClient.SqlConnection "Server=$Server;Database=$Database;Integrated Security=True;TrustServerCertificate=True;"
  $conn.Open()
  try {
    foreach ($batch in $batches) {
      $cmd = $conn.CreateCommand()
      $cmd.CommandTimeout = 180
      $cmd.CommandText = $batch
      $null = $cmd.ExecuteNonQuery()
    }
  } finally {
    $conn.Close()
  }
}

Write-Host "1/4 Provisioning isolated simulation database [SalesBI_Simulation_25M]..."
Invoke-SqlFile (Join-Path $PSScriptRoot 'sql\04_Create_Simulation25M_DB.sql') 'master'

# Grant salesbi_app access ONLY on SalesBI_Simulation_25M for fast bulk load
$conn = New-Object System.Data.SqlClient.SqlConnection "Server=$Server;Database=SalesBI_Simulation_25M;Integrated Security=True;TrustServerCertificate=True;"
$conn.Open()
try {
  $cmd = $conn.CreateCommand()
  $cmd.CommandText = "IF USER_ID('salesbi_app') IS NULL CREATE USER [salesbi_app] FOR LOGIN [salesbi_app]; ALTER ROLE db_owner ADD MEMBER [salesbi_app];"
  $null = $cmd.ExecuteNonQuery()
} finally { $conn.Close() }

Write-Host "2/4 Upgrading [QuanLyBanHangBI_DW] Star Schema, ETL & Power BI Views..."
& (Join-Path $PSScriptRoot 'Deploy-DataWarehouse.ps1') -Server $Server -SkipEtl

Write-Host "3/4 Generating 25-month dataset ($StartDate -> $EndDate, Scale=$ScaleFactor, Seed=$RandomSeed)..."
$env:START_DATE = $StartDate
$env:END_DATE = $EndDate
$env:SCALE_FACTOR = [string]$ScaleFactor
$env:RANDOM_SEED = [string]$RandomSeed
node (Join-Path $PSScriptRoot 'scripts\generate-simulation-25m.mjs')
if ($LASTEXITCODE -ne 0) { throw "Data generation failed with exit code $LASTEXITCODE" }

Write-Host "4/4 Running SSIS ETL Package (DTExec) from [SalesBI_Simulation_25M] -> [QuanLyBanHangBI_DW]..."
& (Join-Path $PSScriptRoot 'Run-SSIS-ETL.ps1') -SourceDatabase SalesBI_Simulation_25M -Server $Server
