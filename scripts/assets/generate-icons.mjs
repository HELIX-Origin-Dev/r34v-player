import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { IS_WIN, log, ROOT_DIR, runScript } from '../_common.mjs';

const BUILD_ICONS_DIR = path.join(ROOT_DIR, 'build', 'icons');
const PNG_OUT_DIR = path.join(BUILD_ICONS_DIR, 'png');
const PUBLIC_ICONS_DIR = path.join(ROOT_DIR, 'public', 'icons');
const DOCS_THEME_DIR = path.join(ROOT_DIR, 'theme');
const BRAND_LOGO_DIR = path.join(ROOT_DIR, '.github', 'branding', 'logo');
const BRAND_LOGO_PNG_DIR = path.join(BRAND_LOGO_DIR, 'png');
const BRAND_SOCIAL_DIR = path.join(ROOT_DIR, '.github', 'branding', 'social');

const SOURCE_SVG = path.join(BUILD_ICONS_DIR, 'icon.svg');
const MASTER_PNG = path.join(BUILD_ICONS_DIR, 'icon-1024.png');

const ALL_SIZES = [16, 24, 32, 48, 64, 72, 96, 128, 144, 180, 192, 256, 384, 400, 512, 1024];
// Android launcher densities (mdpi..xxxhdpi) synced into android/ mipmaps below.
const ANDROID_MIPMAPS = [
  { density: 'mdpi', size: 48 },
  { density: 'hdpi', size: 72 },
  { density: 'xhdpi', size: 96 },
  { density: 'xxhdpi', size: 144 },
  { density: 'xxxhdpi', size: 192 },
];
const BRAND_PNG_SIZES = [16, 24, 32, 48, 64, 96, 128, 180, 192, 256, 384, 512, 1024];
const ICO_SIZES = [16, 24, 32, 48, 64, 128, 256];

const ICNS_ENTRIES = [
  { type: 'icp4', size: 16 },
  { type: 'ic11', size: 32 },
  { type: 'icp5', size: 32 },
  { type: 'ic12', size: 64 },
  { type: 'icp6', size: 64 },
  { type: 'ic07', size: 128 },
  { type: 'ic13', size: 256 },
  { type: 'ic08', size: 256 },
  { type: 'ic14', size: 512 },
  { type: 'ic09', size: 512 },
  { type: 'ic10', size: 1024 },
];

const BRAND_SVG = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 1024 1024">
  <defs>
    <linearGradient id="bg" x1="0%" y1="0%" x2="100%" y2="100%">
      <stop offset="0%" stop-color="#131627"/>
      <stop offset="100%" stop-color="#090B12"/>
    </linearGradient>
    <linearGradient id="accent" x1="0%" y1="0%" x2="100%" y2="100%">
      <stop offset="0%" stop-color="#38BDF8"/>
      <stop offset="52%" stop-color="#818CF8"/>
      <stop offset="100%" stop-color="#F43F5E"/>
    </linearGradient>
  </defs>
  <rect x="40" y="40" width="944" height="944" rx="220" fill="url(#bg)" stroke="url(#accent)" stroke-width="28"/>
  <circle cx="512" cy="512" r="286" fill="#0D101B" stroke="url(#accent)" stroke-width="20"/>
  <path d="M430 344 L706 512 L430 680 Z" fill="url(#accent)"/>
</svg>
`;

function generateMasterAndSizesWindows(outDir, masterPng, sizes) {
  fs.mkdirSync(outDir, { recursive: true });
  const sizeList = sizes.join(',');
  const psScript = `
Add-Type -AssemblyName System.Drawing
$ErrorActionPreference = 'Stop'
$master = New-Object System.Drawing.Bitmap(1024, 1024, [System.Drawing.Imaging.PixelFormat]::Format32bppArgb)
$g = [System.Drawing.Graphics]::FromImage($master)
$g.SmoothingMode = [System.Drawing.Drawing2D.SmoothingMode]::AntiAlias
$g.PixelOffsetMode = [System.Drawing.Drawing2D.PixelOffsetMode]::HighQuality
$g.Clear([System.Drawing.Color]::Transparent)

function New-RoundedRectPath([float]$x, [float]$y, [float]$w, [float]$h, [float]$r) {
  $p = New-Object System.Drawing.Drawing2D.GraphicsPath
  $d = $r * 2
  $p.AddArc($x, $y, $d, $d, 180, 90)
  $p.AddArc($x + $w - $d, $y, $d, $d, 270, 90)
  $p.AddArc($x + $w - $d, $y + $h - $d, $d, $d, 0, 90)
  $p.AddArc($x, $y + $h - $d, $d, $d, 90, 90)
  $p.CloseFigure()
  return $p
}

$rectPath = New-RoundedRectPath 40 40 944 944 220
# Org-standard frame brushes (see scripts/assets/standardize-master-border.mjs
# in the other HELIX repos): full-frame Rectangle at 45 degrees. A shorter
# PointF->PointF gradient vector tiles/wraps outside its endpoints, which
# showed up as magenta/cyan discontinuities at the border corners.
$bgBrush = New-Object System.Drawing.Drawing2D.LinearGradientBrush(
  (New-Object System.Drawing.Rectangle(40, 40, 944, 944)),
  [System.Drawing.Color]::FromArgb(19, 22, 39),
  [System.Drawing.Color]::FromArgb(9, 11, 18),
  45
)
$g.FillPath($bgBrush, $rectPath)

$accentBrush = New-Object System.Drawing.Drawing2D.LinearGradientBrush(
  (New-Object System.Drawing.Rectangle(40, 40, 944, 944)),
  [System.Drawing.Color]::FromArgb(56, 189, 248),
  [System.Drawing.Color]::FromArgb(244, 63, 94),
  45
)
$blend = New-Object System.Drawing.Drawing2D.ColorBlend(3)
$blend.Colors = @(
  [System.Drawing.Color]::FromArgb(56, 189, 248),
  [System.Drawing.Color]::FromArgb(129, 140, 248),
  [System.Drawing.Color]::FromArgb(244, 63, 94)
)
$blend.Positions = @(0.0, 0.52, 1.0)
$accentBrush.InterpolationColors = $blend

$borderPen = New-Object System.Drawing.Pen($accentBrush, 28)
$g.DrawPath($borderPen, $rectPath)

$innerBrush = New-Object System.Drawing.SolidBrush([System.Drawing.Color]::FromArgb(255, 13, 16, 27))
$g.FillEllipse($innerBrush, 226, 226, 572, 572)
$ringPen = New-Object System.Drawing.Pen($accentBrush, 20)
$g.DrawEllipse($ringPen, 226, 226, 572, 572)

$playPath = New-Object System.Drawing.Drawing2D.GraphicsPath
$pts = @(
  (New-Object System.Drawing.PointF(430, 344)),
  (New-Object System.Drawing.PointF(706, 512)),
  (New-Object System.Drawing.PointF(430, 680))
)
$playPath.AddPolygon($pts)
$g.FillPath($accentBrush, $playPath)

$master.Save('${masterPng.replace(/'/g, "''")}', [System.Drawing.Imaging.ImageFormat]::Png)

foreach ($s in @(${sizeList})) {
  $bmp = New-Object System.Drawing.Bitmap($s, $s, [System.Drawing.Imaging.PixelFormat]::Format32bppArgb)
  $sg = [System.Drawing.Graphics]::FromImage($bmp)
  $sg.Clear([System.Drawing.Color]::Transparent)
  $sg.InterpolationMode = [System.Drawing.Drawing2D.InterpolationMode]::HighQualityBicubic
  $sg.SmoothingMode = [System.Drawing.Drawing2D.SmoothingMode]::HighQuality
  $sg.PixelOffsetMode = [System.Drawing.Drawing2D.PixelOffsetMode]::HighQuality
  $sg.CompositingQuality = [System.Drawing.Drawing2D.CompositingQuality]::HighQuality
  $sg.DrawImage($master, 0, 0, $s, $s)
  $outFile = Join-Path '${outDir.replace(/'/g, "''")}' ("{0}x{0}.png" -f $s)
  $bmp.Save($outFile, [System.Drawing.Imaging.ImageFormat]::Png)
  $sg.Dispose()
  $bmp.Dispose()
}

$playPath.Dispose()
$ringPen.Dispose()
$innerBrush.Dispose()
$borderPen.Dispose()
$accentBrush.Dispose()
$bgBrush.Dispose()
$rectPath.Dispose()
$g.Dispose()
$master.Dispose()
`;
  execFileSync('powershell.exe', ['-NoProfile', '-NonInteractive', '-Command', psScript], {
    stdio: 'inherit',
  });
}

function buildIcoBuffer(pngEntries) {
  const count = pngEntries.length;
  const headerSize = 6;
  const dirEntrySize = 16;
  let offset = headerSize + count * dirEntrySize;

  const header = Buffer.alloc(headerSize);
  header.writeUInt16LE(0, 0);
  header.writeUInt16LE(1, 2);
  header.writeUInt16LE(count, 4);

  const dirBuffers = [];
  const dataBuffers = [];

  for (const { size, data } of pngEntries) {
    const entry = Buffer.alloc(dirEntrySize);
    entry.writeUInt8(size >= 256 ? 0 : size, 0);
    entry.writeUInt8(size >= 256 ? 0 : size, 1);
    entry.writeUInt8(0, 2);
    entry.writeUInt8(0, 3);
    entry.writeUInt16LE(1, 4);
    entry.writeUInt16LE(32, 6);
    entry.writeUInt32LE(data.length, 8);
    entry.writeUInt32LE(offset, 12);
    offset += data.length;
    dirBuffers.push(entry);
    dataBuffers.push(data);
  }

  return Buffer.concat([header, ...dirBuffers, ...dataBuffers]);
}

function buildIcnsBuffer(entries) {
  const chunks = [];
  let totalSize = 8;

  for (const { type, data } of entries) {
    const chunkHeader = Buffer.alloc(8);
    chunkHeader.write(type, 0, 4, 'ascii');
    chunkHeader.writeUInt32BE(8 + data.length, 4);
    chunks.push(chunkHeader, data);
    totalSize += 8 + data.length;
  }

  const fileHeader = Buffer.alloc(8);
  fileHeader.write('icns', 0, 4, 'ascii');
  fileHeader.writeUInt32BE(totalSize, 4);

  return Buffer.concat([fileHeader, ...chunks]);
}

runScript('Assets :: Generate Multi-OS Brand Icons', async () => {
  for (const d of [
    BUILD_ICONS_DIR,
    PNG_OUT_DIR,
    PUBLIC_ICONS_DIR,
    DOCS_THEME_DIR,
    BRAND_LOGO_DIR,
    BRAND_LOGO_PNG_DIR,
    BRAND_SOCIAL_DIR,
  ]) {
    fs.mkdirSync(d, { recursive: true });
  }

  fs.writeFileSync(SOURCE_SVG, BRAND_SVG, 'utf8');
  fs.writeFileSync(path.join(BRAND_LOGO_DIR, 'r34v-player-logo.svg'), BRAND_SVG, 'utf8');
  log.ok('Wrote SVG logos (build/icons/icon.svg + .github/branding/logo/r34v-player-logo.svg)');

  if (IS_WIN) {
    generateMasterAndSizesWindows(PNG_OUT_DIR, MASTER_PNG, ALL_SIZES);
    log.ok(`Generated build/icons/png/ (${ALL_SIZES.join(', ')} px)`);
  } else {
    throw new Error('Icon generation script currently requires Windows System.Drawing.');
  }

  fs.copyFileSync(path.join(PNG_OUT_DIR, '512x512.png'), path.join(BUILD_ICONS_DIR, 'icon.png'));
  fs.copyFileSync(MASTER_PNG, path.join(BRAND_LOGO_DIR, 'r34v-player-master.png'));

  const icoFrames = ICO_SIZES.map((size) => ({
    size,
    data: fs.readFileSync(path.join(PNG_OUT_DIR, `${size}x${size}.png`)),
  }));
  const icoBuf = buildIcoBuffer(icoFrames);
  fs.writeFileSync(path.join(BUILD_ICONS_DIR, 'icon.ico'), icoBuf);
  fs.writeFileSync(path.join(BRAND_LOGO_DIR, 'r34v-player.ico'), icoBuf);
  fs.writeFileSync(path.join(BRAND_LOGO_DIR, 'favicon.ico'), icoBuf);
  log.ok(`Wrote ICO containers (${(icoBuf.length / 1024).toFixed(1)} KB)`);

  const icnsFrames = ICNS_ENTRIES.map(({ type, size }) => ({
    type,
    data: fs.readFileSync(path.join(PNG_OUT_DIR, `${size}x${size}.png`)),
  }));
  const icnsBuf = buildIcnsBuffer(icnsFrames);
  fs.writeFileSync(path.join(BUILD_ICONS_DIR, 'icon.icns'), icnsBuf);
  log.ok(`Wrote build/icons/icon.icns (${(icnsBuf.length / 1024).toFixed(1)} KB)`);

  for (const s of BRAND_PNG_SIZES) {
    fs.copyFileSync(
      path.join(PNG_OUT_DIR, `${s}x${s}.png`),
      path.join(BRAND_LOGO_PNG_DIR, `r34v-player-${s}x${s}.png`)
    );
  }
  fs.copyFileSync(path.join(PNG_OUT_DIR, '400x400.png'), path.join(BRAND_SOCIAL_DIR, 'avatar-400x400.png'));
  fs.copyFileSync(path.join(PNG_OUT_DIR, '512x512.png'), path.join(BRAND_SOCIAL_DIR, 'avatar-512x512.png'));
  fs.copyFileSync(path.join(PNG_OUT_DIR, '1024x1024.png'), path.join(BRAND_SOCIAL_DIR, 'avatar-1024x1024.png'));
  log.ok('Synced .github/branding/logo/png/ and .github/branding/social/ avatars');

  const publicCopies = [
    ['16x16.png', 'favicon-16x16.png'],
    ['32x32.png', 'favicon-32x32.png'],
    ['48x48.png', 'icon-48x48.png'],
    ['64x64.png', 'icon-64x64.png'],
    ['128x128.png', 'icon-128x128.png'],
    ['180x180.png', 'apple-touch-icon.png'],
    ['192x192.png', 'icon-192x192.png'],
    ['256x256.png', 'icon-256x256.png'],
    ['512x512.png', 'icon-512x512.png'],
  ];
  for (const [srcName, dstName] of publicCopies) {
    fs.copyFileSync(path.join(PNG_OUT_DIR, srcName), path.join(PUBLIC_ICONS_DIR, dstName));
  }
  fs.writeFileSync(path.join(PUBLIC_ICONS_DIR, 'favicon.ico'), icoBuf);
  fs.copyFileSync(SOURCE_SVG, path.join(PUBLIC_ICONS_DIR, 'icon.svg'));
  log.ok('Wrote public/icons/ web & UI icon set');

  fs.copyFileSync(path.join(PNG_OUT_DIR, '32x32.png'), path.join(DOCS_THEME_DIR, 'favicon.png'));
  fs.copyFileSync(SOURCE_SVG, path.join(DOCS_THEME_DIR, 'favicon.svg'));
  log.ok('Wrote mdBook docs favicons to theme/');

  // Android launcher mipmaps (all three variants use the full master icon)
  const androidResDir = path.join(ROOT_DIR, 'android', 'app', 'src', 'main', 'res');
  if (fs.existsSync(androidResDir)) {
    for (const { density, size } of ANDROID_MIPMAPS) {
      const mipmapDir = path.join(androidResDir, `mipmap-${density}`);
      if (!fs.existsSync(mipmapDir)) continue;
      const srcPng = path.join(PNG_OUT_DIR, `${size}x${size}.png`);
      for (const name of ['ic_launcher.png', 'ic_launcher_round.png', 'ic_launcher_foreground.png']) {
        fs.copyFileSync(srcPng, path.join(mipmapDir, name));
      }
    }
    log.ok('Synced Android launcher mipmaps (mdpi..xxxhdpi)');
  }
});
