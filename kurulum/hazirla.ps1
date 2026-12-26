# Kurulum dosyasini uretir: .\kurulum\hazirla.ps1  (cikti: ana klasorde kurulum .exe dosyasi)
$ErrorActionPreference = 'Stop'
Add-Type -AssemblyName System.Drawing, System.IO.Compression, System.IO.Compression.FileSystem
$k = $PSScriptRoot; $kok = Split-Path $k; $c = Join-Path $k 'cikti'; New-Item -ItemType Directory -Force $c | Out-Null

# 1) simge: koyu zeminde pembe simsek, png ve ico
function New-Bolt([int]$n) {
  $b = New-Object Drawing.Bitmap $n, $n; $g = [Drawing.Graphics]::FromImage($b); $g.SmoothingMode = 'AntiAlias'; $s = $n / 256.0
  $r = New-Object Drawing.Drawing2D.GraphicsPath; $d = 96 * $s; $w = 255 * $s
  $r.AddArc(0, 0, $d, $d, 180, 90); $r.AddArc($w - $d, 0, $d, $d, 270, 90); $r.AddArc($w - $d, $w - $d, $d, $d, 0, 90); $r.AddArc(0, $w - $d, $d, $d, 90, 90); $r.CloseFigure()
  $g.FillPath((New-Object Drawing.SolidBrush ([Drawing.Color]::FromArgb(26, 15, 31))), $r)
  $p = @(@(150, 22), @(66, 138), @(118, 138), @(92, 234), @(194, 104), @(138, 104), @(184, 22)) | ForEach-Object { New-Object Drawing.PointF ($_[0] * $s), ($_[1] * $s) }
  $g.FillPolygon((New-Object Drawing.SolidBrush ([Drawing.Color]::FromArgb(255, 143, 163))), [Drawing.PointF[]]$p); $g.Dispose()
  $m = New-Object IO.MemoryStream; $b.Save($m, [Drawing.Imaging.ImageFormat]::Png); $b.Dispose(); , $m.ToArray()
}
$boy = 16, 32, 48, 256; $png = $boy | ForEach-Object { , (New-Bolt $_) }
$ico = New-Object IO.MemoryStream; $w = New-Object IO.BinaryWriter $ico; $w.Write([uint16]0); $w.Write([uint16]1); $w.Write([uint16]$boy.Count); $yer = 6 + 16 * $boy.Count
for ($i = 0; $i -lt $boy.Count; $i++) { $x = [byte]($boy[$i] % 256); $w.Write($x); $w.Write($x); $w.Write([uint16]0); $w.Write([uint16]1); $w.Write([uint16]32); $w.Write([uint32]$png[$i].Length); $w.Write([uint32]$yer); $yer += $png[$i].Length }
$png | ForEach-Object { $w.Write([byte[]]$_) }; [IO.File]::WriteAllBytes("$c\simsek.ico", $ico.ToArray()); [IO.File]::WriteAllBytes("$c\simsek.png", $png[3])

# 2) zip yardimcisi (yollar '/' ile yazilir)
function New-Zip([string]$zip, [Collections.Specialized.OrderedDictionary]$list) {
  if (Test-Path $zip) { [IO.File]::Delete($zip) }; $z = [IO.Compression.ZipFile]::Open($zip, 'Create')
  try { foreach ($e in $list.GetEnumerator()) { [void][IO.Compression.ZipFileExtensions]::CreateEntryFromFile($z, $e.Value, $e.Key) } } finally { $z.Dispose() }
}
$src = Get-ChildItem "$kok\src\*.mjs"

# 3) VS Code eklentisi (.vsix)
$p = [IO.File]::ReadAllText("$k\uzanti\package.json") | ConvertFrom-Json; $enc = New-Object Text.UTF8Encoding $false
[IO.File]::WriteAllText("$c\extension.vsixmanifest", @"
<?xml version="1.0" encoding="utf-8"?>
<PackageManifest Version="2.0.0" xmlns="http://schemas.microsoft.com/developer/vsx-schema/2011">
  <Metadata><Identity Language="tr" Id="$($p.name)" Version="$($p.version)" Publisher="$($p.publisher)"/><DisplayName>$($p.displayName)</DisplayName><Description xml:space="preserve">$($p.description)</Description><Categories>Programming Languages</Categories><License>extension/LICENSE.txt</License><Icon>extension/simsek.png</Icon>
    <Properties><Property Id="Microsoft.VisualStudio.Code.Engine" Value="$($p.engines.vscode)"/></Properties></Metadata>
  <Installation><InstallationTarget Id="Microsoft.VisualStudio.Code"/></Installation><Dependencies/>
  <Assets><Asset Type="Microsoft.VisualStudio.Code.Manifest" Path="extension/package.json" Addressable="true"/><Asset Type="Microsoft.VisualStudio.Services.Content.Details" Path="extension/README.md" Addressable="true"/><Asset Type="Microsoft.VisualStudio.Services.Content.License" Path="extension/LICENSE.txt" Addressable="true"/><Asset Type="Microsoft.VisualStudio.Services.Icons.Default" Path="extension/simsek.png" Addressable="true"/></Assets>
</PackageManifest>
"@, $enc)
[IO.File]::WriteAllText("$c\types.xml", '<?xml version="1.0" encoding="utf-8"?><Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"><Default Extension=".json" ContentType="application/json"/><Default Extension=".js" ContentType="application/javascript"/><Default Extension=".mjs" ContentType="application/javascript"/><Default Extension=".png" ContentType="image/png"/><Default Extension=".md" ContentType="text/markdown"/><Default Extension=".txt" ContentType="text/plain"/><Default Extension=".vsixmanifest" ContentType="text/xml"/></Types>', $enc)
$v = [ordered]@{ 'extension.vsixmanifest' = "$c\extension.vsixmanifest"; '[Content_Types].xml' = "$c\types.xml"; 'extension/simsek.png' = "$c\simsek.png"; 'extension/LICENSE.txt' = "$kok\LICENSE"; 'extension/derleyici/simsek.mjs' = "$kok\simsek.mjs" }
Get-ChildItem "$k\uzanti" -File | ForEach-Object { $v["extension/$($_.Name)"] = $_.FullName }; $src | ForEach-Object { $v["extension/derleyici/src/$($_.Name)"] = $_.FullName }
New-Zip "$c\simsek.vsix" $v

# 4) kurulum paketi ve program
$a = [ordered]@{ 'simsek.mjs' = "$kok\simsek.mjs"; 'simsek.ico' = "$c\simsek.ico"; 'simsek.vsix' = "$c\simsek.vsix" }
Get-ChildItem "$k\dosyalar" -File | ForEach-Object { $a[$_.Name] = $_.FullName }; $src | ForEach-Object { $a["src/$($_.Name)"] = $_.FullName }
New-Zip "$c\paket.zip" $a
& "$env:windir\Microsoft.NET\Framework64\v4.0.30319\csc.exe" /nologo /codepage:65001 /target:winexe /optimize+ "/out:$c\kurulum.exe" "/win32icon:$c\simsek.ico" "/resource:$c\paket.zip,paket.zip" /r:System.IO.Compression.dll /r:System.IO.Compression.FileSystem.dll /r:System.Windows.Forms.dll "$k\Kurulum.cs"
if ($LASTEXITCODE) { throw 'Derlenemedi' }
$son = Join-Path $kok (([char]0x15F) + 'im' + ([char]0x15F) + 'ekkurulum.exe'); Copy-Item "$c\kurulum.exe" $son -Force; Get-Item $son | Select-Object Name, Length
