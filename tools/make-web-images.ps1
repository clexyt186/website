# Makes light web copies of the portfolio photos in images\web\
# (long edge 1800px, JPEG quality 82). Originals are never changed.
# The gallery shows the web copy and opens the original full-screen.
# Run from the site folder after adding photos:
#   powershell -ExecutionPolicy Bypass -File tools\make-web-images.ps1
Add-Type -AssemblyName System.Drawing

$src = Join-Path $PSScriptRoot '..\images'
$dst = Join-Path $src 'web'
New-Item -ItemType Directory -Force $dst | Out-Null

$codec = [System.Drawing.Imaging.ImageCodecInfo]::GetImageEncoders() | Where-Object { $_.MimeType -eq 'image/jpeg' }
$params = New-Object System.Drawing.Imaging.EncoderParameters 1
$params.Param[0] = New-Object System.Drawing.Imaging.EncoderParameter ([System.Drawing.Imaging.Encoder]::Quality), 82L
$maxEdge = 1800

Get-ChildItem $src -File | Where-Object { $_.Extension -match '^\.(jpe?g|png)$' } | ForEach-Object {
  $out = Join-Path $dst ($_.BaseName + '.jpg')
  if ((Test-Path $out) -and ((Get-Item $out).LastWriteTime -gt $_.LastWriteTime)) { return }

  $img = [System.Drawing.Image]::FromFile($_.FullName)
  try {
    # Apply EXIF orientation so phone photos are not sideways
    if ($img.PropertyIdList -contains 0x0112) {
      switch ([int]$img.GetPropertyItem(0x0112).Value[0]) {
        3 { $img.RotateFlip('Rotate180FlipNone') }
        6 { $img.RotateFlip('Rotate90FlipNone') }
        8 { $img.RotateFlip('Rotate270FlipNone') }
      }
    }
    $scale = [Math]::Min(1.0, $maxEdge / [Math]::Max($img.Width, $img.Height))
    $w = [int]($img.Width * $scale); $h = [int]($img.Height * $scale)
    $bmp = New-Object System.Drawing.Bitmap $w, $h
    $g = [System.Drawing.Graphics]::FromImage($bmp)
    $g.InterpolationMode = 'HighQualityBicubic'
    $g.SmoothingMode = 'HighQuality'
    $g.PixelOffsetMode = 'HighQuality'
    $g.DrawImage($img, 0, 0, $w, $h)
    $bmp.Save($out, $codec, $params)
    $g.Dispose(); $bmp.Dispose()
    "{0} -> {1}x{2}, {3:N0} KB" -f $_.Name, $w, $h, ((Get-Item $out).Length / 1KB)
  } finally { $img.Dispose() }
}
