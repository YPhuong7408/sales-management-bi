param(
  [ValidateSet('QuanLyBanHangBI', 'SalesBI_HistoryDemo_2026113002', 'SalesBI_Simulation_25M')]
  [string]$SourceDatabase = 'QuanLyBanHangBI',
  [string]$Server = 'localhost'
)

$ErrorActionPreference = 'Stop'
$dtexec = 'C:\Program Files\Microsoft SQL Server\160\DTS\Binn\DTExec.exe'
$pkg = Join-Path $PSScriptRoot 'ssis\Load_QuanLyBanHangBI_DW.dtsx'

if (-not (Test-Path $dtexec)) {
  throw "Không tìm thấy DTExec.exe tại $dtexec. Kiểm tra cài đặt SQL Server Integration Services."
}

Write-Host "Running SSIS Package [$pkg] with SourceDatabase=[$SourceDatabase]..."
& $dtexec /F $pkg /SET "\Package.Variables[User::SourceDatabase].Properties[Value];$SourceDatabase" /Rep EWP
if ($LASTEXITCODE -ne 0) {
  throw "SSIS DTExec thất bại với exit code $LASTEXITCODE"
}

Write-Host "`nLatest etl.BatchLog record:"
$conn = New-Object System.Data.SqlClient.SqlConnection "Server=$Server;Database=QuanLyBanHangBI_DW;Integrated Security=True;TrustServerCertificate=True;"
$conn.Open()
try {
  $cmd = $conn.CreateCommand()
  $cmd.CommandText = "SELECT TOP(1) * FROM etl.BatchLog ORDER BY BatchId DESC;"
  $reader = $cmd.ExecuteReader()
  while ($reader.Read()) {
    $row = [ordered]@{}
    for ($i = 0; $i -lt $reader.FieldCount; $i++) { $row[$reader.GetName($i)] = $reader.GetValue($i) }
    $row | ConvertTo-Json -Compress | Write-Output
  }
} finally {
  $conn.Close()
}
