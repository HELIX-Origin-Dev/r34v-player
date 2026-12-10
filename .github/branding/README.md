# R34V Player — Brand Kit

Canonical **HELIX Origin** branding assets for **R34V Player**.

## Palette

| Role | Hex | Preview |
| --- | --- | --- |
| Deep Space (Background) | `#090B12` | App & card background |
| Elevated Card | `#131627` | Cards, panels & borders |
| Helix Sky (Primary Accent) | `#38BDF8` | Primary highlight & badges |
| Helix Indigo | `#818CF8` | Secondary accent & links |
| Helix Crimson | `#F43F5E` | A-B loop & release accents |
| Passing Mint | `#22C55E` | Ratings & status highlights |

## Asset Matrix

### Logos & Icons (`logo/`)
- `logo/r34v-player-logo.svg` — Master vector mark
- `logo/r34v-player-master.png` — `1024x1024` master PNG
- `logo/r34v-player.ico`, `logo/favicon.ico` — Multi-resolution Windows/Web ICO (`16`–`256`)
- `logo/png/r34v-player-{16,24,32,48,64,96,128,180,192,256,384,512,1024}x*.png`

### Banners (`banners/`)
- `banners/readme-banner-1280x320.png` — `1280x320` README header
- `banners/twitter-x-header-1500x500.png` — `1500x500` X/Twitter header
- `banners/banner-1600x400.png` — `1600x400` wide banner
- `banners/banner-1920x480.png` — `1920x480` HD banner
- `banners/banner-2560x640.png` — `2560x640` 2K banner

### Social & Avatars (`social/` + `.github/social-preview.png`)
- `social/github-social-preview-1280x640.png` (synced to `.github/social-preview.png`)
- `social/og-card-1200x630.png`
- `social/twitter-card-1200x675.png`
- `social/avatar-{400,512,1024}x*.png`

## Regeneration

```bash
npm run assets::icons
npm run assets::installer
npm run assets::social
```
