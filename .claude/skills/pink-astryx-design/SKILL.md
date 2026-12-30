---
name: pink-astryx-design
description: Agent-Ready Pink Astryx Design System (Meta Astryx inspired) — Rose Porcelain Light Mode, Velvet Rose Dark Mode, 3 selectable studio pink palettes (rose-berry, sakura, velvet-magenta), zero hardcoded colors in TSX, GPU-only motion, and custom Persian typography rules.
---

# Pink Astryx Design System Contract

## 1. Zero-Hardcode Rule (Enforced by Automated Tests)
- **NEVER** write raw Hex (`#...`) or `rgb()/rgba()` literals inside any `src/**/*.tsx` component.
- Every color, border, shadow, radius, and transition duration MUST reference a semantic CSS variable from `src/styles/tokens.css`.
- Canvas 2D / Remotion / ASS subtitle output colors live strictly in `src/data/captionPalette.ts` (`canvasHex`).

## 2. Dual Themes & 3 Selectable Pink Palettes
- **Default Light Mode (`[data-theme="light"]` — Rose Porcelain)**:
  - Canvas `#FDF8FA`, Surface `#FFFFFF`, Subtle `#F7EDF2`, Hover `#F1E0E9`, Stage `#161218`
  - Ink: Primary `#1F1219`, Secondary `#6B4D5C`, Muted `#9E7F8F`
- **Dark Mode (`[data-theme="dark"]` — Velvet Rose)**:
  - Canvas `#0F0A0E`, Surface `#181117`, Subtle `#231822`, Hover `#2E202C`, Stage `#090609`
  - Ink: Primary `#FDF2F8`, Secondary `#C9A5B8`, Muted `#8C6A7D`
- **3 Pink Palettes (`[data-pink-palette]`):**
  1. `rose-berry` (default): Light `#E11D74` / Dark `#F43F8E`
  2. `sakura`: Light `#EC4899` / Dark `#F472B6`
  3. `velvet-magenta`: Light `#C026D3` / Dark `#E879F9`
- Theme and palette are initialized synchronously before first paint via `public/theme-init.js` (zero FOUC, `script-src 'self'` CSP compliant) and toggled with `Ctrl+Shift+T` or the header controls.

## 3. Surfaces, Radius & Motion
- Main studio panels use solid `.sonic-surface` (`--bg-surface` + hairline `--border-subtle`) with zero heavy backdrop blur.
- Floating popovers and stage transport overlays cap `backdrop-filter` at `blur(12px)`.
- Concentric radius scale: `--radius-panel` (`16px`), `--radius-card` (`10px`), `--radius-control` (`8px`), `--radius-pill` (`9999px`).
- Motion is GPU-only (`transform`, `opacity`) at `--motion-instant` (`90ms`), `--motion-fast` (`160ms`), `--motion-normal` (`220ms`), honoring `prefers-reduced-motion: reduce`.

## 4. Custom Persian Typography Contract
- Built-in offline fonts (`Vazirmatn`, `Lalezar`, `JetBrains Mono`) are served locally from `public/fonts/*.woff2`.
- User-uploaded custom fonts (`.ttf`, `.otf`, `.woff2`) are validated via Magic Bytes (`src/server/fontRegistry.ts`), loaded live via browser `FontFace` API, served to Remotion over `127.0.0.1`, and passed to FFmpeg `libass` via escaped `:fontsdir=`.
