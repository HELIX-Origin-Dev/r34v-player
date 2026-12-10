import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { IS_WIN, log, ROOT_DIR, runScript } from '../_common.mjs';

const ICON_PNG = path.join(ROOT_DIR, 'build', 'icons', 'icon.png');
const PREVIEW_JPG = path.join(ROOT_DIR, 'docs', 'images', 'preview-discover-sfw.jpg');
const GH_SOCIAL_PNG = path.join(ROOT_DIR, '.github', 'social-preview.png');
const BRAND_SOCIAL_DIR = path.join(ROOT_DIR, '.github', 'branding', 'social');
const BRAND_BANNERS_DIR = path.join(ROOT_DIR, '.github', 'branding', 'banners');

function generateSocialAndBanners() {
  if (!IS_WIN) {
    throw new Error('Social preview generator requires Windows (.NET System.Drawing).');
  }
  if (!fs.existsSync(ICON_PNG)) {
    throw new Error(`Missing icon at ${ICON_PNG}. Run "npm run assets::icons" first.`);
  }
  if (!fs.existsSync(PREVIEW_JPG)) {
    throw new Error(`Missing preview screenshot at ${PREVIEW_JPG}`);
  }

  fs.mkdirSync(path.dirname(GH_SOCIAL_PNG), { recursive: true });
  fs.mkdirSync(BRAND_SOCIAL_DIR, { recursive: true });
  fs.mkdirSync(BRAND_BANNERS_DIR, { recursive: true });

  const socialTargets = [
    { out: path.join(BRAND_SOCIAL_DIR, 'github-social-preview-1280x640.png'), w: 1280, h: 640 },
    { out: path.join(BRAND_SOCIAL_DIR, 'og-card-1200x630.png'), w: 1200, h: 630 },
    { out: path.join(BRAND_SOCIAL_DIR, 'twitter-card-1200x675.png'), w: 1200, h: 675 },
  ];

  const bannerTargets = [
    { out: path.join(BRAND_BANNERS_DIR, 'readme-banner-1280x320.png'), w: 1280, h: 320 },
    { out: path.join(BRAND_BANNERS_DIR, 'twitter-x-header-1500x500.png'), w: 1500, h: 500 },
    { out: path.join(BRAND_BANNERS_DIR, 'banner-1600x400.png'), w: 1600, h: 400 },
    { out: path.join(BRAND_BANNERS_DIR, 'banner-1920x480.png'), w: 1920, h: 480 },
    { out: path.join(BRAND_BANNERS_DIR, 'banner-2560x640.png'), w: 2560, h: 640 },
  ];

  const renderSocialBlocks = socialTargets
    .map(({ out, w, h }) => `Render-SocialCard $icon $shot '${out.replace(/'/g, "''")}' ${w} ${h}`)
    .join('\n');

  const renderBannerBlocks = bannerTargets
    .map(({ out, w, h }) => `Render-Banner $icon '${out.replace(/'/g, "''")}' ${w} ${h}`)
    .join('\n');

  const psScript = `
Add-Type -AssemblyName System.Drawing
$ErrorActionPreference = 'Stop'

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

function Render-Backdrop($g, [int]$W, [int]$H) {
  $sx = [float]($W / 1280.0)
  $sy = [float]($H / 640.0)
  $s  = [float][Math]::Min($sx, $sy)

  $bgBrush = New-Object System.Drawing.Drawing2D.LinearGradientBrush(
    (New-Object System.Drawing.Rectangle(0, 0, $W, $H)),
    [System.Drawing.Color]::FromArgb(9, 11, 18),
    [System.Drawing.Color]::FromArgb(19, 22, 39),
    25
  )
  $g.FillRectangle($bgBrush, 0, 0, $W, $H)
  $bgBrush.Dispose()

  $glowPath1 = New-Object System.Drawing.Drawing2D.GraphicsPath
  $glowPath1.AddEllipse([float](-120 * $sx), [float](-100 * $sy), [float](680 * $s), [float](680 * $s))
  $pgb1 = New-Object System.Drawing.Drawing2D.PathGradientBrush($glowPath1)
  $pgb1.CenterColor = [System.Drawing.Color]::FromArgb(46, 56, 189, 248)
  $pgb1.SurroundColors = @([System.Drawing.Color]::FromArgb(0, 56, 189, 248))
  $g.FillPath($pgb1, $glowPath1)
  $pgb1.Dispose(); $glowPath1.Dispose()

  $glowPath2 = New-Object System.Drawing.Drawing2D.GraphicsPath
  $glowPath2.AddEllipse([float](720 * $sx), [float](-120 * $sy), [float](680 * $s), [float](640 * $s))
  $pgb2 = New-Object System.Drawing.Drawing2D.PathGradientBrush($glowPath2)
  $pgb2.CenterColor = [System.Drawing.Color]::FromArgb(38, 129, 140, 248)
  $pgb2.SurroundColors = @([System.Drawing.Color]::FromArgb(0, 129, 140, 248))
  $g.FillPath($pgb2, $glowPath2)
  $pgb2.Dispose(); $glowPath2.Dispose()

  $dotBrush = New-Object System.Drawing.SolidBrush([System.Drawing.Color]::FromArgb(18, 255, 255, 255))
  for ($gx = 36; $gx -lt $W; $gx += 32) {
    for ($gy = 36; $gy -lt $H; $gy += 32) {
      $g.FillRectangle($dotBrush, $gx, $gy, 1.5, 1.5)
    }
  }
  $dotBrush.Dispose()

  $topLine = New-Object System.Drawing.Drawing2D.LinearGradientBrush(
    (New-Object System.Drawing.Rectangle(0, 0, $W, 5)),
    [System.Drawing.Color]::FromArgb(56, 189, 248),
    [System.Drawing.Color]::FromArgb(244, 63, 94),
    0
  )
  $g.FillRectangle($topLine, 0, 0, $W, 5)
  $topLine.Dispose()
}

function Render-SocialCard($icon, $shot, [string]$outPath, [int]$W, [int]$H) {
  $sx = [float]($W / 1280.0)
  $sy = [float]($H / 640.0)
  $s  = [float][Math]::Min($sx, $sy)

  $bmp = New-Object System.Drawing.Bitmap($W, $H, [System.Drawing.Imaging.PixelFormat]::Format32bppArgb)
  $g = [System.Drawing.Graphics]::FromImage($bmp)
  $g.SmoothingMode = [System.Drawing.Drawing2D.SmoothingMode]::AntiAlias
  $g.InterpolationMode = [System.Drawing.Drawing2D.InterpolationMode]::HighQualityBicubic
  $g.PixelOffsetMode = [System.Drawing.Drawing2D.PixelOffsetMode]::HighQuality
  $g.TextRenderingHint = [System.Drawing.Text.TextRenderingHint]::AntiAliasGridFit

  try {
    Render-Backdrop $g $W $H

    $leftX = [float](64 * $sx)
    $iconSz = [float](64 * $s)
    $iconY = [float](68 * $sy)
    $g.DrawImage($icon, $leftX, $iconY, $iconSz, $iconSz)

    $pillX = $leftX + $iconSz + [float](16 * $s)
    $pillY = $iconY + [float](15 * $s)
    $pillW = [float](158 * $s)
    $pillH = [float](34 * $s)
    $orgPillPath = New-RoundedRectPath $pillX $pillY $pillW $pillH ([float](17 * $s))
    $orgPillFill = New-Object System.Drawing.SolidBrush([System.Drawing.Color]::FromArgb(32, 56, 189, 248))
    $orgPillPen = New-Object System.Drawing.Pen([System.Drawing.Color]::FromArgb(140, 56, 189, 248), 1.2)
    $g.FillPath($orgPillFill, $orgPillPath)
    $g.DrawPath($orgPillPen, $orgPillPath)
    $orgPillFill.Dispose(); $orgPillPen.Dispose(); $orgPillPath.Dispose()

    $orgFont = New-Object System.Drawing.Font('Segoe UI', [float](11 * $s), [System.Drawing.FontStyle]::Bold)
    $skyBrush = New-Object System.Drawing.SolidBrush([System.Drawing.Color]::FromArgb(56, 189, 248))
    $sfCenter = New-Object System.Drawing.StringFormat
    $sfCenter.Alignment = [System.Drawing.StringAlignment]::Center
    $sfCenter.LineAlignment = [System.Drawing.StringAlignment]::Center
    $g.DrawString('HELIX ORIGIN', $orgFont, $skyBrush, (New-Object System.Drawing.RectangleF($pillX, $pillY, $pillW, $pillH)), $sfCenter)

    $titleFont = New-Object System.Drawing.Font('Segoe UI', [float](44 * $s), [System.Drawing.FontStyle]::Bold)
    $whiteBrush = New-Object System.Drawing.SolidBrush([System.Drawing.Color]::FromArgb(243, 245, 251))
    $indigoBrush = New-Object System.Drawing.SolidBrush([System.Drawing.Color]::FromArgb(129, 140, 248))
    $g.DrawString('R34V', $titleFont, $whiteBrush, [float]($leftX - 4), [float](168 * $sy))
    $g.DrawString('Player', $titleFont, $skyBrush, [float]($leftX + (142 * $s)), [float](168 * $sy))

    $subFont = New-Object System.Drawing.Font('Segoe UI', [float](15.5 * $s), [System.Drawing.FontStyle]::Regular)
    $mutedBrush = New-Object System.Drawing.SolidBrush([System.Drawing.Color]::FromArgb(162, 169, 196))
    $nl = [Environment]::NewLine
    $subText = "Ad-free desktop & Android video client" + $nl + "with progressive streaming, A-B loop," + $nl + "hard-hide filters, account sync & offline library."
    $g.DrawString($subText, $subFont, $mutedBrush, (New-Object System.Drawing.RectangleF($leftX, [float](258 * $sy), [float](450 * $sx), [float](120 * $s))))

    $platforms = @('Windows', 'macOS', 'Linux', 'Android')
    $pillFont = New-Object System.Drawing.Font('Segoe UI', [float](10.5 * $s), [System.Drawing.FontStyle]::Bold)
    $pillBg = New-Object System.Drawing.SolidBrush([System.Drawing.Color]::FromArgb(255, 19, 22, 39))
    $pillBorder = New-Object System.Drawing.Pen([System.Drawing.Color]::FromArgb(95, 129, 140, 248), 1.1)
    $pillText = New-Object System.Drawing.SolidBrush([System.Drawing.Color]::FromArgb(226, 232, 240))

    $px = $leftX
    $py = [float](420 * $sy)
    foreach ($label in $platforms) {
      $pw = [float](94 * $s)
      $ph = [float](34 * $s)
      $pp = New-RoundedRectPath $px $py $pw $ph ([float](10 * $s))
      $g.FillPath($pillBg, $pp)
      $g.DrawPath($pillBorder, $pp)
      $g.DrawString($label, $pillFont, $pillText, (New-Object System.Drawing.RectangleF($px, $py, $pw, $ph)), $sfCenter)
      $pp.Dispose()
      $px += ($pw + [float](10 * $s))
    }

    $footFont = New-Object System.Drawing.Font('Segoe UI', [float](12 * $s), [System.Drawing.FontStyle]::Bold)
    $g.DrawString('r34v-player.helix-origin.club', $footFont, $indigoBrush, $leftX, [float](532 * $sy))

    $cardW = [int][Math]::Round(656 * $sx)
    $cardH = [int][Math]::Round($cardW * ([double]$shot.Height / [double]$shot.Width))
    $cardX = [int][Math]::Round(564 * $sx)
    $cardY = [int][Math]::Round((($H - 120 * $sy) - $cardH) / 2.0) + [int][Math]::Round(36 * $sy)

    for ($step = 3; $step -ge 1; $step--) {
      $sp = New-RoundedRectPath ($cardX - $step * 3) ($cardY + $step * 6) ($cardW + $step * 6) ($cardH + $step * 4) 18
      $sb = New-Object System.Drawing.SolidBrush([System.Drawing.Color]::FromArgb((26 * (4 - $step)), 0, 0, 0))
      $g.FillPath($sb, $sp)
      $sb.Dispose(); $sp.Dispose()
    }

    $cardClip = New-RoundedRectPath $cardX $cardY $cardW $cardH 16
    $state = $g.Save()
    $g.SetClip($cardClip)
    $g.DrawImage($shot, $cardX, $cardY, $cardW, $cardH)
    $g.Restore($state)

    $framePen = New-Object System.Drawing.Pen([System.Drawing.Color]::FromArgb(165, 56, 189, 248), 2.0)
    $g.DrawPath($framePen, $cardClip)
    $framePen.Dispose(); $cardClip.Dispose()

    $featFont = New-Object System.Drawing.Font('Segoe UI', [float](10.5 * $s), [System.Drawing.FontStyle]::Bold)
    $greenBrush = New-Object System.Drawing.SolidBrush([System.Drawing.Color]::FromArgb(34, 197, 94))
    $g.DrawString('AdShield Active   •   Progressive Streamer   •   Hard Filters   •   Offline MP4', $featFont, $greenBrush, (New-Object System.Drawing.RectangleF($cardX, ($cardY + $cardH + [int][Math]::Round(24 * $sy)), $cardW, 30)), $sfCenter)

    $bmp.Save($outPath, [System.Drawing.Imaging.ImageFormat]::Png)

    $orgFont.Dispose(); $titleFont.Dispose(); $subFont.Dispose(); $pillFont.Dispose(); $footFont.Dispose(); $featFont.Dispose()
    $skyBrush.Dispose(); $whiteBrush.Dispose(); $indigoBrush.Dispose(); $mutedBrush.Dispose()
    $pillBg.Dispose(); $pillBorder.Dispose(); $pillText.Dispose(); $greenBrush.Dispose(); $sfCenter.Dispose()
  } finally {
    $g.Dispose()
    $bmp.Dispose()
  }
}

function Render-Banner($icon, [string]$outPath, [int]$W, [int]$H) {
  $s = [float]($H / 320.0)
  $bmp = New-Object System.Drawing.Bitmap($W, $H, [System.Drawing.Imaging.PixelFormat]::Format32bppArgb)
  $g = [System.Drawing.Graphics]::FromImage($bmp)
  $g.SmoothingMode = [System.Drawing.Drawing2D.SmoothingMode]::AntiAlias
  $g.InterpolationMode = [System.Drawing.Drawing2D.InterpolationMode]::HighQualityBicubic
  $g.TextRenderingHint = [System.Drawing.Text.TextRenderingHint]::AntiAliasGridFit

  try {
    Render-Backdrop $g $W $H

    $iconSz = [float](156 * $s)
    $iconX = [float](90 * $W / 1280.0)
    $iconY = [float](($H - $iconSz) / 2.0)
    $g.DrawImage($icon, $iconX, $iconY, $iconSz, $iconSz)

    $textX = $iconX + $iconSz + [float](42 * $s)
    $orgFont = New-Object System.Drawing.Font('Segoe UI', [float](12 * $s), [System.Drawing.FontStyle]::Bold)
    $titleFont = New-Object System.Drawing.Font('Segoe UI', [float](48 * $s), [System.Drawing.FontStyle]::Bold)
    $subFont = New-Object System.Drawing.Font('Segoe UI', [float](17 * $s), [System.Drawing.FontStyle]::Regular)

    $skyBrush = New-Object System.Drawing.SolidBrush([System.Drawing.Color]::FromArgb(56, 189, 248))
    $whiteBrush = New-Object System.Drawing.SolidBrush([System.Drawing.Color]::FromArgb(243, 245, 251))
    $mutedBrush = New-Object System.Drawing.SolidBrush([System.Drawing.Color]::FromArgb(162, 169, 196))

    $g.DrawString('HELIX ORIGIN  •  FLAGSHIP CLIENT', $orgFont, $skyBrush, $textX, [float](62 * $s))
    $g.DrawString('R34V Player', $titleFont, $whiteBrush, $textX - 4, [float](92 * $s))
    $g.DrawString('Ad-free video client, progressive streamer, hard-hide filters & offline library for rule34video.com', $subFont, $mutedBrush, $textX, [float](182 * $s))
    $g.DrawString('Windows  •  macOS  •  Linux  •  Android     |     r34v-player.helix-origin.club', $orgFont, $skyBrush, $textX, [float](228 * $s))

    $bmp.Save($outPath, [System.Drawing.Imaging.ImageFormat]::Png)

    $orgFont.Dispose(); $titleFont.Dispose(); $subFont.Dispose()
    $skyBrush.Dispose(); $whiteBrush.Dispose(); $mutedBrush.Dispose()
  } finally {
    $g.Dispose()
    $bmp.Dispose()
  }
}

$icon = [System.Drawing.Image]::FromFile('${ICON_PNG.replace(/'/g, "''")}')
$shot = [System.Drawing.Image]::FromFile('${PREVIEW_JPG.replace(/'/g, "''")}')
try {
${renderSocialBlocks}
${renderBannerBlocks}
} finally {
  $icon.Dispose()
  $shot.Dispose()
}
`;

  execFileSync('powershell.exe', ['-NoProfile', '-NonInteractive', '-Command', psScript], {
    stdio: 'inherit',
  });

  const ghCard = path.join(BRAND_SOCIAL_DIR, 'github-social-preview-1280x640.png');
  fs.copyFileSync(ghCard, GH_SOCIAL_PNG);

  for (const t of [...socialTargets, ...bannerTargets]) {
    log.ok(`Wrote ${path.relative(ROOT_DIR, t.out)} (${t.w}x${t.h}, ${fs.statSync(t.out).size} bytes)`);
  }
  log.ok(`Synced .github/social-preview.png (${fs.statSync(GH_SOCIAL_PNG).size} bytes)`);
}

runScript('Assets :: Generate Social Cards & Banners', async () => {
  generateSocialAndBanners();
});
