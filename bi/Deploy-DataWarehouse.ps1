param(
  [string]$Server = 'localhost',
  [ValidateSet('QuanLyBanHangBI', 'SalesBI_HistoryDemo_2026113002')]
  [string]$SourceDatabase = 'QuanLyBanHangBI',
  [switch]$SkipEtl
)

$ErrorActionPreference = 'Stop'
$sqlDir = Join-Path $PSScriptRoot 'sql'

function Invoke-SqlFile([string]$Path, [string]$Database = 'master') {
  $text = [System.IO.File]::ReadAllText($Path, [System.Text.Encoding]::UTF8)
  $batches = [regex]::Split($text, '(?im)^\s*GO\s*$') | Where-Object { $_.Trim().Length -gt 0 }
  $conn = New-Object System.Data.SqlClient.SqlConnection "Server=$Server;Database=$Database;Integrated Security=True;TrustServerCertificate=True;"
  $conn.Open()
  try {
    foreach ($batch in $batches) {
      $cmd = $conn.CreateCommand()
      $cmd.CommandTimeout = 120
      $cmd.CommandText = $batch
      $null = $cmd.ExecuteNonQuery()
    }
  } finally {
    $conn.Close()
  }
}

Write-Host "1/3 Deploying Star Schema (01_Create_QuanLyBanHangBI_DW.sql)..."
Invoke-SqlFile (Join-Path $sqlDir '01_Create_QuanLyBanHangBI_DW.sql') 'master'

Write-Host "2/3 Deploying ETL Procedures (02_Create_ETL_Procedures.sql)..."
Invoke-SqlFile (Join-Path $sqlDir '02_Create_ETL_Procedures.sql') 'QuanLyBanHangBI_DW'

Write-Host "3/3 Deploying Power BI Semantic Views (03_Create_PowerBI_Views.sql)..."
Invoke-SqlFile (Join-Path $sqlDir '03_Create_PowerBI_Views.sql') 'QuanLyBanHangBI_DW'

if (-not $SkipEtl) {
  Write-Host "Running initial ETL & Reconciliation from [$SourceDatabase]..."
  $conn = New-Object System.Data.SqlClient.SqlConnection "Server=$Server;Database=QuanLyBanHangBI_DW;Integrated Security=True;TrustServerCertificate=True;"
  $conn.Open()
  try {
    $cmd = $conn.CreateCommand()
    $cmd.CommandTimeout = 120
    $cmd.CommandText = "EXEC etl.usp_RunFullETL @SourceDatabase = @src;"
    $null = $cmd.Parameters.AddWithValue('@src', $SourceDatabase)
    $reader = $cmd.ExecuteReader()
    while ($reader.Read()) {
      $row = [ordered]@{}
      for ($i = 0; $i -lt $reader.FieldCount; $i++) {
        $row[$reader.GetName($i)] = $reader.GetValue($i)
      }
      $row | ConvertTo-Json -Compress | Write-Output
    }
  } finally {
    $conn.Close()
  }
}
Write-Host "DONE: QuanLyBanHangBI_DW deployed and verified."
