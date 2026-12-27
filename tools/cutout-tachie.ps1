param(
  [string]$RawDir = "c:\Users\holol\Desktop\kskbl zdjd\assets\raw-tachie",
  [string]$OutDir = "c:\Users\holol\Desktop\kskbl zdjd\assets",
  [string]$TmpDir = "C:\Users\holol\.gemini\antigravity\brain\06ce8be7-f4f6-4cba-899c-8f1d975acfc2\scratch\tachie_png",
  [string]$SheetPath = "C:\Users\holol\.gemini\antigravity\brain\06ce8be7-f4f6-4cba-899c-8f1d975acfc2\scratch\tachie_sheet.png",
  [int]$TargetHeight = 640
)

$ErrorActionPreference = 'Stop'
Add-Type -AssemblyName System.Drawing

$csharp = @"
using System;
using System.Collections.Generic;
using System.Drawing;
using System.Drawing.Imaging;
using System.Runtime.InteropServices;

public static class TachieCutout {
    static float Clamp(float v, float lo, float hi) { return v < lo ? lo : (v > hi ? hi : v); }

    static bool IsWhiteBg(byte r, byte g, byte b) {
        int max = Math.Max(r, Math.Max(g, b));
        int min = Math.Min(r, Math.Min(g, b));
        int sat = max - min;
        return (min >= 236 && sat <= 20) || (min >= 245 && sat <= 28);
    }

    static bool IsNearBg(byte r, byte g, byte b) {
        int max = Math.Max(r, Math.Max(g, b));
        int min = Math.Min(r, Math.Min(g, b));
        return min >= 205 && (max - min) <= 26;
    }

    public static int[] Process(string srcPath, string dstPngPath, int padPercent) {
        using (Bitmap orig = new Bitmap(srcPath)) {
            int w = orig.Width, h = orig.Height;
            Bitmap bmp = new Bitmap(w, h, PixelFormat.Format32bppArgb);
            using (Graphics gg = Graphics.FromImage(bmp)) {
                gg.DrawImage(orig, 0, 0, w, h);
            }
            Rectangle rect = new Rectangle(0, 0, w, h);
            BitmapData data = bmp.LockBits(rect, ImageLockMode.ReadWrite, PixelFormat.Format32bppArgb);
            int stride = data.Stride;
            byte[] buf = new byte[stride * h];
            Marshal.Copy(data.Scan0, buf, 0, buf.Length);

            int total = w * h;
            byte[] isBg = new byte[total];
            int[] queue = new int[total];
            int qHead = 0, qTail = 0;

            Action<int, int> push = (x, y) => {
                int idx = y * w + x;
                if (isBg[idx] != 0) return;
                int p = y * stride + x * 4;
                byte b = buf[p], g = buf[p + 1], r = buf[p + 2];
                if (IsWhiteBg(r, g, b)) {
                    isBg[idx] = 1;
                    queue[qTail++] = idx;
                }
            };

            for (int x = 0; x < w; x++) { push(x, 0); push(x, h - 1); }
            for (int y = 1; y < h - 1; y++) { push(0, y); push(w - 1, y); }

            // 4-connected BFS flood fill from borders
            while (qHead < qTail) {
                int idx = queue[qHead++];
                int x = idx % w, y = idx / w;
                if (x > 0) push(x - 1, y);
                if (x < w - 1) push(x + 1, y);
                if (y > 0) push(x, y - 1);
                if (y < h - 1) push(x, y + 1);
            }

            // Clear background pixels & track 1-ring boundary candidates
            for (int y = 0; y < h; y++) {
                int rowOff = y * stride;
                int iOff = y * w;
                for (int x = 0; x < w; x++) {
                    if (isBg[iOff + x] == 1) {
                        buf[rowOff + x * 4 + 3] = 0;
                    }
                }
            }

            // 2-pass soft fringe decontamination & feathering on pixels adjacent to bg
            byte[] nextBg = (byte[])isBg.Clone();
            for (int pass = 0; pass < 2; pass++) {
                for (int y = 1; y < h - 1; y++) {
                    int rowOff = y * stride;
                    int iOff = y * w;
                    for (int x = 1; x < w - 1; x++) {
                        int idx = iOff + x;
                        if (isBg[idx] != 0) continue;
                        bool adj = isBg[idx - 1] == 1 || isBg[idx + 1] == 1 || isBg[idx - w] == 1 || isBg[idx + w] == 1;
                        if (!adj) continue;
                        int p = rowOff + x * 4;
                        byte b = buf[p], g = buf[p + 1], r = buf[p + 2];
                        int max = Math.Max(r, Math.Max(g, b));
                        int min = Math.Min(r, Math.Min(g, b));
                        int sat = max - min;
                        if (pass == 0 && min >= 228 && sat <= 24) {
                            nextBg[idx] = 1;
                            buf[p + 3] = 0;
                        } else if (IsNearBg(r, g, b)) {
                            // Remove white halo & soften alpha
                            float whiteness = Clamp((min - 185f) / 68f, 0f, 1f);
                            float a = 1f - whiteness * (pass == 0 ? 0.78f : 0.45f);
                            if (a < 0.08f) {
                                buf[p + 3] = 0;
                                nextBg[idx] = 1;
                            } else {
                                float inv = 1f / a;
                                buf[p]     = (byte)Clamp((b - 255f * (1f - a)) * inv, 0f, 255f);
                                buf[p + 1] = (byte)Clamp((g - 255f * (1f - a)) * inv, 0f, 255f);
                                buf[p + 2] = (byte)Clamp((r - 255f * (1f - a)) * inv, 0f, 255f);
                                buf[p + 3] = (byte)Clamp(buf[p + 3] * a, 0f, 255f);
                            }
                        }
                    }
                }
                isBg = (byte[])nextBg.Clone();
            }

            // Compute tight bounding box (ignoring isolated JPEG noise specks)
            int minX = w, minY = h, maxX = 0, maxY = 0;
            for (int y = 0; y < h; y++) {
                int rowOff = y * stride;
                for (int x = 0; x < w; x++) {
                    if (buf[rowOff + x * 4 + 3] > 28) {
                        if (x < minX) minX = x;
                        if (x > maxX) maxX = x;
                        if (y < minY) minY = y;
                        if (y > maxY) maxY = y;
                    }
                }
            }

            Marshal.Copy(buf, 0, data.Scan0, buf.Length);
            bmp.UnlockBits(data);

            if (maxX <= minX || maxY <= minY) {
                minX = 0; minY = 0; maxX = w - 1; maxY = h - 1;
            }
            int cw = maxX - minX + 1, ch = maxY - minY + 1;
            int padX = Math.Max(8, (int)(cw * padPercent / 100.0));
            int padY = Math.Max(8, (int)(ch * padPercent / 100.0));
            int cx = Math.Max(0, minX - padX);
            int cy = Math.Max(0, minY - padY);
            int rx = Math.Min(w, maxX + 1 + padX);
            int ry = Math.Min(h, maxY + 1 + padY);
            int fw = rx - cx, fh = ry - cy;

            // Detect edge touch (helps verify head-to-toe wasn't cropped in source!)
            int touchesTop = minY <= 2 ? 1 : 0;
            int touchesBot = maxY >= h - 3 ? 1 : 0;

            using (Bitmap cropped = new Bitmap(fw, fh, PixelFormat.Format32bppArgb)) {
                using (Graphics gc = Graphics.FromImage(cropped)) {
                    gc.DrawImage(bmp, new Rectangle(0, 0, fw, fh), new Rectangle(cx, cy, fw, fh), GraphicsUnit.Pixel);
                }
                cropped.Save(dstPngPath, ImageFormat.Png);
            }
            bmp.Dispose();
            return new int[] { w, h, fw, fh, touchesTop, touchesBot };
        }
    }
}
"@

Add-Type -TypeDefinition $csharp -ReferencedAssemblies "System.Drawing"

New-Item -ItemType Directory -Force -Path $TmpDir | Out-Null
New-Item -ItemType Directory -Force -Path (Split-Path $SheetPath) | Out-Null

$ids = @(
  'jiyue', 'misumi_uika', 'bin_toplaner', 'hatsune_miku',
  'nailong', 'kangshen', 'niko', 'faker',
  'slash_fighter', 'donk', 'arcane_mage', 'iron_warrior',
  'melody_support', 'defense_dragon'
)

$ffmpeg = (Get-Command ffmpeg -ErrorAction SilentlyContinue).Source
if (-not $ffmpeg) {
  $cand = Get-ChildItem -Path "C:\Users\holol" -Filter "ffmpeg.exe" -Recurse -ErrorAction SilentlyContinue | Select-Object -First 1
  if ($cand) { $ffmpeg = $cand.FullName }
}
if (-not $ffmpeg) { throw "ffmpeg.exe not found" }
Write-Output "Using ffmpeg: $ffmpeg"

$totalBytes = 0
$pngList = @()

foreach ($id in $ids) {
  $src = Join-Path $RawDir "$id.jpeg"
  if (-not (Test-Path $src)) { throw "Missing source: $src" }
  $png = Join-Path $TmpDir "$id.png"
  $webp = Join-Path $OutDir "splash-$id.webp"
  $res = [TachieCutout]::Process($src, $png, 3)
  & $ffmpeg -y -hide_banner -loglevel error -i $png -vf "scale=-1:${TargetHeight}:flags=lanczos" -c:v libwebp -quality 86 -pix_fmt yuva420p $webp
  if ($LASTEXITCODE -ne 0) { throw "ffmpeg failed for $id" }
  $sz = (Get-Item $webp).Length
  $totalBytes += $sz
  $pngList += @{ id = $id; path = $png; w = $res[2]; h = $res[3]; top = $res[4]; bot = $res[5]; kb = [Math]::Round($sz / 1024, 1) }
  Write-Output ("OK {0,-15} src={1}x{2} crop={3}x{4} touchTop={5} touchBot={6} webp={7} KB" -f $id, $res[0], $res[1], $res[2], $res[3], $res[4], $res[5], [Math]::Round($sz / 1024, 1))
}

Write-Output ("TOTAL WebP: {0} MB" -f [Math]::Round($totalBytes / 1048576, 2))

# Build 4x4 dark-bg preview contact sheet
$cellW = 300; $cellH = 400; $cols = 4; $rows = 4
$sheet = New-Object System.Drawing.Bitmap ($cellW * $cols), ($cellH * $rows)
$g = [System.Drawing.Graphics]::FromImage($sheet)
$g.Clear([System.Drawing.Color]::FromArgb(16, 22, 43))
$g.InterpolationMode = [System.Drawing.Drawing2D.InterpolationMode]::HighQualityBicubic
$font = New-Object System.Drawing.Font ("Consolas", 14, [System.Drawing.FontStyle]::Bold)
$brushBg = New-Object System.Drawing.SolidBrush ([System.Drawing.Color]::FromArgb(180, 0, 0, 0))
$brushFg = [System.Drawing.Brushes]::White
$penBorder = New-Object System.Drawing.Pen ([System.Drawing.Color]::FromArgb(60, 255, 255, 255), 1)
$chkBrush = New-Object System.Drawing.SolidBrush ([System.Drawing.Color]::FromArgb(24, 34, 62))

for ($i = 0; $i -lt $pngList.Count; $i++) {
  $item = $pngList[$i]
  $cx = ($i % $cols) * $cellW
  $cy = [Math]::Floor($i / $cols) * $cellH
  # Subtle dark checkerboard to verify transparency clearly
  for ($yy = 0; $yy -lt $cellH; $yy += 20) {
    for ($xx = 0; $xx -lt $cellW; $xx += 20) {
      if ((($xx / 20) + ($yy / 20)) % 2 -eq 0) {
        $g.FillRectangle($chkBrush, $cx + $xx, $cy + $yy, 20, 20)
      }
    }
  }
  $img = [System.Drawing.Image]::FromFile($item.path)
  $pad = 16
  $availW = $cellW - $pad * 2
  $availH = $cellH - $pad * 2 - 28
  $sc = [Math]::Min($availW / $img.Width, $availH / $img.Height)
  $dw = [int]($img.Width * $sc)
  $dh = [int]($img.Height * $sc)
  $dx = $cx + [int](($cellW - $dw) / 2)
  $dy = $cy + $pad + ($availH - $dh)
  $g.DrawImage($img, $dx, $dy, $dw, $dh)
  $img.Dispose()
  $g.DrawRectangle($penBorder, $cx, $cy, $cellW - 1, $cellH - 1)
  $g.FillRectangle($brushBg, $cx, $cy + $cellH - 28, $cellW, 28)
  $label = "$($item.id) ($($item.kb)KB)"
  if ($item.top -eq 1 -or $item.bot -eq 1) { $label += " !EDGE" }
  $g.DrawString($label, $font, $brushFg, $cx + 8, $cy + $cellH - 24)
}

$g.Dispose()
$sheet.Save($SheetPath, [System.Drawing.Imaging.ImageFormat]::Png)
$sheet.Dispose()
Write-Output "SHEET: $SheetPath"
