param([string]$Target, [string]$Out)
# آیکونِ داک: بهترین منبع ⇒ برشِ محتوا ⇒ کشیدن دقیق به ۲۵۶×۲۵۶ (پرشدنِ تایل)
Add-Type -AssemblyName System.Drawing
$code = @"
using System;
using System.Runtime.InteropServices;
public class ShIco {
  [StructLayout(LayoutKind.Sequential, CharSet=CharSet.Auto)]
  public struct SHFILEINFO { public IntPtr hIcon; public int iIcon; public uint dwAttributes;
    [MarshalAs(UnmanagedType.ByValTStr, SizeConst=260)] public string szDisplayName;
    [MarshalAs(UnmanagedType.ByValTStr, SizeConst=80)] public string szTypeName; }
  [DllImport("shell32.dll", CharSet=CharSet.Auto)] public static extern IntPtr SHGetFileInfo(string pszPath, uint dwFileAttributes, ref SHFILEINFO psfi, uint cbFileInfo, uint uFlags);
  [DllImport("shell32.dll")] public static extern int SHGetImageList(int iImageList, ref Guid riid, out IntPtr ppv);
  [DllImport("comctl32.dll")] public static extern IntPtr ImageList_GetIcon(IntPtr himl, int i, uint flags);
  [DllImport("shell32.dll", CharSet=CharSet.Auto)] public static extern uint ExtractIconEx(string f, int i, IntPtr[] lg, IntPtr[] sm, uint n);
  [DllImport("user32.dll")] public static extern bool DestroyIcon(IntPtr h);
}
"@
if (-not ("ShIco" -as [type])) { Add-Type -TypeDefinition $code }

function Normalize($src, $out) {
  $w = $src.Width; $h = $src.Height
  $minX = $w; $minY = $h; $maxX = -1; $maxY = -1
  for ($y = 0; $y -lt $h; $y++) {
    for ($x = 0; $x -lt $w; $x++) {
      $a = $src.GetPixel($x, $y).A
      if ($a -gt 12) {
        if ($x -lt $minX) { $minX = $x }; if ($x -gt $maxX) { $maxX = $x }
        if ($y -lt $minY) { $minY = $y }; if ($y -gt $maxY) { $maxY = $y }
      }
    }
  }
  if ($maxX -lt 0) { Write-Host "   [normalize] empty"; return $false }
  $cw = $maxX - $minX + 1; $chh = $maxY - $minY + 1
  $side = [Math]::Max($cw, $chh)
  $rect = New-Object System.Drawing.Rectangle $minX, $minY, $cw, $chh
  $crop = $src.Clone($rect, $src.PixelFormat)
  $dst = New-Object System.Drawing.Bitmap 256, 256
  $g = [System.Drawing.Graphics]::FromImage($dst)
  $g.InterpolationMode = [System.Drawing.Drawing2D.InterpolationMode]::HighQualityBicubic
  $g.Clear([System.Drawing.Color]::Transparent)
  $scale = 256.0 / $side
  $dw = [int][Math]::Round($cw * $scale); $dh = [int][Math]::Round($chh * $scale)
  $g.DrawImage($crop, [int]((256 - $dw) / 2), [int]((256 - $dh) / 2), $dw, $dh)
  $g.Dispose()
  $dst.Save($out, [System.Drawing.Imaging.ImageFormat]::Png)
  Write-Host ("   [normalize] crop=({0},{1}) {2}x{3} -> scaled {4}x{5}" -f $minX, $minY, $cw, $chh, $dw, $dh)
  $dst.Dispose(); $crop.Dispose()
  return $true
}

function Coverage($path) {
  $b = [System.Drawing.Bitmap]::FromFile($path)
  $n = 0; $tot = 0
  for ($y = 0; $y -lt $b.Height; $y += 8) { for ($x = 0; $x -lt $b.Width; $x += 8) { $tot++; if ($b.GetPixel($x, $y).A -gt 12) { $n++ } } }
  $b.Dispose()
  if ($tot -eq 0) { return 0 }
  return ($n / $tot)
}

function Try-One($hIcon, $out, $tag) {
  if ($hIcon -eq [IntPtr]::Zero) { return $false }
  try {
    $ico = [System.Drawing.Icon]::FromHandle($hIcon)
    $bmp = $ico.ToBitmap()
    Write-Host ("   [$tag] source " + $bmp.Width + "x" + $bmp.Height)
    $ok = Normalize $bmp $out
    $bmp.Dispose(); $ico.Dispose()
    if (-not $ok) { return $false }
    $cv = Coverage $out
    Write-Host ("   [$tag] out coverage = " + [Math]::Round($cv * 100, 1) + "%")
    if ($cv -lt 0.25) { return $false }     # محتوا هنوز ریز است ⇒ منبع بعدی
    return $true
  } catch { Write-Host ("   [" + $tag + "] ERR: " + $_.Exception.Message); return $false }
}

$fi = New-Object ShIco+SHFILEINFO
[void][ShIco]::SHGetFileInfo($Target, 0, [ref]$fi, [System.Runtime.InteropServices.Marshal]::SizeOf($fi), 0x000004000)
foreach ($idx in @(4, 3)) {
  $iid = [Guid]"46EB5926-582E-4017-9FDF-E8998DAA0950"; $hil = [IntPtr]::Zero
  [void][ShIco]::SHGetImageList($idx, [ref]$iid, [ref]$hil)
  if ($hil -ne [IntPtr]::Zero) {
    $h = [ShIco]::ImageList_GetIcon($hil, $fi.iIcon, 0)
    if (Try-One $h $Out ("iml" + $idx)) { [void][ShIco]::DestroyIcon($h); Write-Output "ok$idx"; exit 0 }
    if ($h -ne [IntPtr]::Zero) { [void][ShIco]::DestroyIcon($h) }
  }
}
$lg = New-Object IntPtr[] 1; $sm = New-Object IntPtr[] 1
if ([ShIco]::ExtractIconEx($Target, 0, $lg, $sm, 1) -gt 0) {
  if (Try-One $lg[0] $Out "exe") { Write-Output "exe"; exit 0 }
}
try { $i2 = [System.Drawing.Icon]::ExtractAssociatedIcon($Target); if ($i2 -and (Try-One $i2.Handle $Out "assoc")) { Write-Output "assoc"; exit 0 } } catch { }
Write-Output "failed"
exit 1
