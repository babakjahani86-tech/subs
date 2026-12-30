---
name: sonic-design-system
description: >
  Agent-Ready Sonic Studio Design System specification (inspired by Meta Astryx).
  Enforces semantic CSS token usage, zero hardcoded colors in TSX, GPU-only
  zero-lag motion (<16ms), acoustic visual identity, and dual Daylight/Midnight themes.
---

# Sonic Studio Design System (Agent Contract)

## 1. Zero-Hardcode Rule (Astryx Discipline)
- **NEVER** write raw Hex (`#...`) or `rgba(...)` literals inside any `src/**/*.tsx` file.
- Every color, border, radius, spacing step, and motion curve MUST reference semantic CSS custom properties defined in `src/styles/tokens.css`.
- Both `[data-theme="light"]` (**Daylight Studio**, default) and `[data-theme="dark"]` (**Midnight Studio**) are first-class themes controlled via `document.documentElement.dataset.theme`.

## 2. Semantic Token Reference

| Token | Daylight Studio (`light`) | Midnight Studio (`dark`) | Role |
|---|---|---|---|
| `--bg-canvas` | `#F7F7F5` | `#0B0D11` | Root application background |
| `--bg-surface` | `#FFFFFF` | `#13161C` | Primary panels, header, cards |
| `--bg-subtle` | `#EFEFED` | `#1B1F28` | Inputs, segmented tracks, inactive fills |
| `--bg-hover` | `#E6E6E2` | `#242A36` | Hover surfaces |
| `--bg-stage` | `#16181E` | `#07080B` | Constant dark acoustic video backdrop |
| `--border-subtle` | `rgba(17,19,24,0.08)` | `rgba(255,255,255,0.08)` | 1px panel dividers |
| `--border-strong` | `rgba(17,19,24,0.16)` | `rgba(255,255,255,0.16)` | Active/focused borders |
| `--text-primary` | `#121417` | `#F3F5F8` | Main Persian prose and captions |
| `--text-secondary` | `#575D69` | `#9BA3B4` | Labels and secondary copy |
| `--text-muted` | `#6C727F` | `#7C8598` | Timecodes and quiet metadata |
| `--accent-primary` | `#2B5BFF` | `#5B82FF` | Primary Export CTA & active state |
| `--accent-soft` | `rgba(43,91,255,0.10)` | `rgba(91,130,255,0.16)` | Active selection background |
| `--sonic-peak` | `#FF4D2E` | `#FF6347` | Waveform playhead & active spoken word |
| `--sonic-mid` | `#00A896` | `#14D3BC` | Played waveform mid-frequency & sync state |
| `--status-ok` / `warn` / `err` | `#15803D` / `#B45309` / `#DC2626` | `#22C55E` / `#F59E0B` / `#F87171` | System/test gates (always paired with text/icon) |

## 3. Spatial Grid, Radii & Typography
- **4px Grid**: `4 / 8 / 12 / 16 / 24px` (`--space-1` to `--space-6`).
- **Concentric Radii**: Panel `16px` (`--radius-panel`), Card `10px` (`--radius-card`), Control `8px` (`--radius-control`), Capsule `9999px` (`--radius-pill`).
- **RTL Typography**: Local offline `Vazirmatn` + `Lalezar` (hooks) + `JetBrains Mono` with `font-variant-numeric: tabular-nums` on every timecode, percentage, and memory figure.

## 4. Zero-Lag GPU-Only Motion Budget (<16ms)
- **No heavy backdrop blurs on primary panels**: Use crisp opaque `--bg-surface` + `1px solid var(--border-subtle)`.
- **Capped Blur**: `backdrop-filter: blur(12px)` is permitted ONLY on floating Popovers (`.sonic-popover`) and the video overlay transport bar (`.sonic-stage-controls`).
- **GPU-Only Properties**: Animate strictly `transform` and `opacity`. Never animate `width`, `height`, `box-shadow`, or `backdrop-filter`.
- **Timing Tokens**:
  - `--motion-instant: 90ms` (word highlight sync & hover)
  - `--motion-fast: 160ms` (theme toggle, tab switch, popover)
  - `--motion-normal: 220ms` (modal / sheet entrance)
  - `--ease-snappy: cubic-bezier(0.2, 0.8, 0.2, 1)`
- **Signature Acoustic Components**:
  - `WaveformScrubber`: Lightweight `scaleY` acoustic bars with `--sonic-mid` progress and `--sonic-peak` playhead (`translateX`).
  - `SonicPulseLoader`: 5-bar equalizer loader animating strictly via `transform: scaleY(...)`.
  - Respects `prefers-reduced-motion: reduce`.

## 5. Theme Initialization & Keyboard Shortcuts
- `public/theme-init.js` executes synchronously in `<head>` before first paint (CSP `script-src 'self'` compliant) to prevent any light/dark flash.
- Shortcuts:
  - `Ctrl+Shift+T`: Cycle theme (`light -> dark -> system`).
  - `Space`: Play / Pause video preview.
  - `Ctrl+Z`: Undo inline transcript word edits.
