param([string]$Target, [string]$Out)
# آیکونِ باکیفیتِ یک فایل/برنامه: از ImageListِ شِل در اندازهٔ JUMBO (256px)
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
}
"@
if (-not ("ShIco" -as [type])) { Add-Type -TypeDefinition $code }
$fi = New-Object ShIco+SHFILEINFO
$SHGFI_SYSICONINDEX = 0x000004000
[void][ShIco]::SHGetFileInfo($Target, 0, [ref]$fi, [System.Runtime.InteropServices.Marshal]::SizeOf($fi), $SHGFI_SYSICONINDEX)
$iid = [Guid]"46EB5926-582E-4017-9FDF-E8998DAA0950"
$hil = [IntPtr]::Zero
[void][ShIco]::SHGetImageList(4, [ref]$iid, [ref]$hil)      # SHIL_JUMBO = 256px
if ($hil -ne [IntPtr]::Zero) {
  $h = [ShIco]::ImageList_GetIcon($hil, $fi.iIcon, 0)
  if ($h -ne [IntPtr]::Zero) {
    $ico = [System.Drawing.Icon]::FromHandle($h)
    $bmp = $ico.ToBitmap()
    $bmp.Save($Out, [System.Drawing.Imaging.ImageFormat]::Png)
    $ico.Dispose(); $bmp.Dispose()
    Write-Output "ok"
    exit 0
  }
}
# پشتیبان: آیکونِ ۳۲px با بزرگ‌نماییِ نرم
$i2 = [System.Drawing.Icon]::ExtractAssociatedIcon($Target)
if ($i2) {
  $b = $i2.ToBitmap()
  $g2 = New-Object System.Drawing.Bitmap 128,128
  $gr = [System.Drawing.Graphics]::FromImage($g2)
  $gr.InterpolationMode = 'HighQualityBicubic'
  $gr.DrawImage($b, 0, 0, 128, 128); $gr.Dispose()
  $g2.Save($Out, [System.Drawing.Imaging.ImageFormat]::Png)
  Write-Output "fallback32"
  exit 0
}
Write-Output "failed"
exit 1
