# Tum testleri 6 parcada ayni anda calistirir
param([int]$n = 250)
$t = Join-Path $PSScriptRoot 'test.mjs'; $jobs = 0..5 | ForEach-Object { $o = [IO.Path]::GetTempFileName(); @{ o = $o; p = Start-Process node -ArgumentList "`"$t`"", $n, $_ -NoNewWindow -PassThru -RedirectStandardOutput $o } }
foreach ($j in $jobs) { $null = $j.p.Handle; $j.p.WaitForExit(); Get-Content $j.o -Encoding UTF8; Remove-Item $j.o }
