import type { AspectRatioId, CaptionPage, MotionStyleConfig } from '../types/subtitle';
import { clamp, getContrastingInkHex, hexToRgba } from './colorUtils';
import { computeSpring, msToFrame } from './springPhysics';

export interface CaptionBoundsPct {
  leftPct: number;
  topPct: number;
  widthPct: number;
  heightPct: number;
  centerXPct: number;
  centerYPct: number;
}

export function getCanvasDimensions(aspectRatio: AspectRatioId): {
  width: number;
  height: number;
} {
  switch (aspectRatio) {
    case '9:16':
      return { width: 540, height: 960 };
    case '1:1':
      return { width: 720, height: 720 };
    case '16:9':
      return { width: 960, height: 540 };
  }
}

function drawRoundedRect(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  w: number,
  h: number,
  r: number
) {
  const radius = Math.max(0, Math.min(r, w / 2, h / 2));
  ctx.beginPath();
  ctx.moveTo(x + radius, y);
  ctx.lineTo(x + w - radius, y);
  ctx.quadraticCurveTo(x + w, y, x + w, y + radius);
  ctx.lineTo(x + w, y + h - radius);
  ctx.quadraticCurveTo(x + w, y + h, x + w - radius, y + h);
  ctx.lineTo(x + radius, y + h);
  ctx.quadraticCurveTo(x, y + h, x, y + h - radius);
  ctx.lineTo(x, y + radius);
  ctx.quadraticCurveTo(x, y, x + radius, y);
  ctx.closePath();
}

/**
 * Draws a subtle dark editorial studio backdrop when no user video is loaded yet,
 * so the user can accurately judge Persian typography contrast and motion timing.
 */
function drawDemoStudioBackdrop(
  ctx: CanvasRenderingContext2D,
  width: number,
  height: number,
  currentTimeMs: number
) {
  const grad = ctx.createLinearGradient(0, 0, width, height);
  grad.addColorStop(0, '#1C131B');
  grad.addColorStop(0.55, '#140E15');
  grad.addColorStop(1, '#0B070C');
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, width, height);

  // Subtle moving Velvet Rose studio key-light vignette
  const phase = (currentTimeMs / 4000) * Math.PI * 2;
  const cx = width * (0.5 + Math.cos(phase) * 0.08);
  const cy = height * (0.34 + Math.sin(phase) * 0.04);
  const radial = ctx.createRadialGradient(cx, cy, 10, cx, cy, width * 0.72);
  radial.addColorStop(0, 'rgba(244, 63, 142, 0.17)');
  radial.addColorStop(0.55, 'rgba(244, 114, 182, 0.09)');
  radial.addColorStop(1, 'rgba(15, 10, 14, 0)');
  ctx.fillStyle = radial;
  ctx.fillRect(0, 0, width, height);

  // Minimal camera studio framing marks
  ctx.strokeStyle = 'rgba(253, 242, 248, 0.14)';
  ctx.lineWidth = 1;
  const pad = 28;
  const tick = 14;
  ctx.beginPath();
  ctx.moveTo(pad, pad + tick);
  ctx.lineTo(pad, pad);
  ctx.lineTo(pad + tick, pad);
  ctx.moveTo(width - pad - tick, pad);
  ctx.lineTo(width - pad, pad);
  ctx.lineTo(width - pad, pad + tick);
  ctx.moveTo(pad, height - pad - tick);
  ctx.lineTo(pad, height - pad);
  ctx.lineTo(pad + tick, height - pad);
  ctx.moveTo(width - pad - tick, height - pad);
  ctx.lineTo(width - pad, height - pad);
  ctx.lineTo(width - pad, height - pad - tick);
  ctx.stroke();

  // Subtle audio-reactive visualizer bars
  const barCount = 28;
  const totalBarW = Math.min(width * 0.52, 260);
  const startX = (width - totalBarW) / 2;
  const centerY = height * 0.34;
  const step = totalBarW / barCount;

  for (let i = 0; i < barCount; i++) {
    const wave =
      Math.abs(Math.sin(currentTimeMs * 0.006 + i * 0.45)) *
      Math.abs(Math.cos(currentTimeMs * 0.003 + i * 0.2));
    const h = 8 + wave * 42;
    ctx.fillStyle =
      i === Math.floor(barCount / 2)
        ? 'rgba(244, 63, 142, 0.62)'
        : i % 4 === 0
        ? 'rgba(244, 114, 182, 0.46)'
        : 'rgba(253, 242, 248, 0.20)';
    drawRoundedRect(ctx, startX + i * step, centerY - h / 2, Math.max(2, step * 0.48), h, 2);
    ctx.fill();
  }

  // Quiet bottom contrast scrim for realistic caption legibility testing
  const scrim = ctx.createLinearGradient(0, height * 0.58, 0, height);
  scrim.addColorStop(0, 'rgba(0,0,0,0)');
  scrim.addColorStop(1, 'rgba(9,6,9,0.72)');
  ctx.fillStyle = scrim;
  ctx.fillRect(0, height * 0.58, width, height * 0.42);
}

/**
 * Draws Reels / Shorts safe-zone margins so captions never collide with mobile platform UI.
 */
function drawSafeZoneOverlay(
  ctx: CanvasRenderingContext2D,
  width: number,
  height: number,
  aspectRatio: AspectRatioId
) {
  ctx.save();
  ctx.strokeStyle = 'rgba(245, 158, 11, 0.45)';
  ctx.setLineDash([6, 6]);
  ctx.lineWidth = 1.2;

  const topMargin = aspectRatio === '9:16' ? height * 0.13 : height * 0.08;
  const bottomMargin = aspectRatio === '9:16' ? height * 0.22 : height * 0.12;
  const sideMargin = aspectRatio === '9:16' ? width * 0.08 : width * 0.06;

  ctx.strokeRect(
    sideMargin,
    topMargin,
    width - sideMargin * 2,
    height - topMargin - bottomMargin
  );

  if (aspectRatio === '9:16') {
    ctx.fillStyle = 'rgba(239, 68, 68, 0.09)';
    ctx.fillRect(width - sideMargin - 42, height * 0.48, 42, height * 0.3);
  }

  ctx.restore();
}

export interface RenderFrameParams {
  ctx: CanvasRenderingContext2D;
  width: number;
  height: number;
  aspectRatio: AspectRatioId;
  videoEl: HTMLVideoElement | null;
  hasVideo: boolean;
  currentTimeMs: number;
  pages: CaptionPage[];
  style: MotionStyleConfig;
  includeSafeZones?: boolean;
  previewFallbackWhenIdle?: boolean;
}

/**
 * Renders one composite frame (video or studio canvas + Persian RTL spring-animated captions).
 * Returns the rendered caption bounding box in stage-percentage coordinates so the interactive
 * on-screen drag & resize overlay stays pixel-locked to the caption block.
 */
export function renderCompositeFrame({
  ctx,
  width,
  height,
  aspectRatio,
  videoEl,
  hasVideo,
  currentTimeMs,
  pages,
  style,
  includeSafeZones = true,
  previewFallbackWhenIdle = false,
}: RenderFrameParams): CaptionBoundsPct | null {
  ctx.clearRect(0, 0, width, height);

  // 1. Background video (object-cover crop) or studio canvas
  if (hasVideo && videoEl && videoEl.readyState >= 2 && videoEl.videoWidth > 0) {
    const vRatio = videoEl.videoWidth / videoEl.videoHeight;
    const cRatio = width / height;
    let drawW = width;
    let drawH = height;
    let offsetX = 0;
    let offsetY = 0;

    if (vRatio > cRatio) {
      drawH = height;
      drawW = height * vRatio;
      offsetX = (width - drawW) / 2;
    } else {
      drawW = width;
      drawH = width / vRatio;
      offsetY = (height - drawH) / 2;
    }

    ctx.drawImage(videoEl, offsetX, offsetY, drawW, drawH);

    // Subtle legibility scrim at caption area
    const scrim = ctx.createLinearGradient(0, height * 0.55, 0, height);
    scrim.addColorStop(0, 'rgba(0,0,0,0)');
    scrim.addColorStop(1, 'rgba(0,0,0,0.48)');
    ctx.fillStyle = scrim;
    ctx.fillRect(0, height * 0.55, width, height * 0.45);
  } else {
    drawDemoStudioBackdrop(ctx, width, height, currentTimeMs);
  }

  // 2. Optional safe-zone guides (preview only, disabled during video export)
  if (includeSafeZones && style.showSafeZones) {
    drawSafeZoneOverlay(ctx, width, height, aspectRatio);
  }

  // 3. Find active caption page (when paused in a silent gap, preview the nearest/first page)
  let activePage = pages.find(
    (p) => currentTimeMs >= p.startMs && currentTimeMs <= p.endMs + 90
  );
  let effectiveTimeMs = currentTimeMs;
  if (!activePage && previewFallbackWhenIdle && pages.length > 0) {
    activePage = pages.find((p) => p.startMs >= currentTimeMs) ?? pages[0];
    if (activePage) {
      const firstWord = activePage.words[0];
      effectiveTimeMs = firstWord
        ? Math.min(firstWord.endMs - 10, firstWord.startMs + 180)
        : activePage.startMs + 180;
    }
  }
  if (!activePage || activePage.words.length === 0) return null;

  const fps = style.fps;
  const currentFrame = msToFrame(effectiveTimeMs, fps);
  const pageStartFrame = msToFrame(activePage.startMs, fps);

  // Page entrance spring
  const pagePop = computeSpring({
    frame: Math.max(0, currentFrame - pageStartFrame),
    fps,
    damping: 16,
    stiffness: 240,
    mass: 0.8,
  });

  // Safe defaults for legacy stored projects
  const horizontalPosition = clamp(style.horizontalPosition ?? 50, 10, 90);
  const verticalPosition = clamp(style.verticalPosition ?? 74, 10, 90);
  const boxMaxWidthPct = clamp(style.boxMaxWidthPct ?? 84, 40, 96);
  const shadowPreset = style.shadowPreset ?? 'soft';
  const shadowColor = style.shadowColor || '#000000';
  const shadowBlur = clamp(style.shadowBlur ?? 12, 0, 36);
  const shadowOffsetY = clamp(style.shadowOffsetY ?? 4, 0, 20);
  const strokeColor = style.strokeColor || '#070A10';
  const boxRadius = clamp(style.boxRadius ?? 10, 0, 28);
  const boxOpacity = clamp(style.boxOpacity ?? 100, 0, 100) / 100;
  const letterSpacingPx = clamp(style.letterSpacing ?? 0, -2, 10);
  const lineHeightFactor = clamp(style.lineHeight ?? 1.52, 1.1, 2.0);

  // Scale font cleanly relative to 540px mobile preview width (baseline 1080p = 2x)
  const scaleRatio = width / 1080;
  const baseFontPx = Math.max(14, Math.round(style.fontSize * scaleRatio * 1.15));
  const fontWeight = style.fontFamily === 'Lalezar' ? '400' : '800';
  const fontFace = `'${style.fontFamily}', 'Vazirmatn', sans-serif`;

  ctx.save();
  ctx.direction = 'rtl';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.font = `${fontWeight} ${baseFontPx}px ${fontFace}`;
  if ('letterSpacing' in ctx) {
    (ctx as CanvasRenderingContext2D & { letterSpacing: string }).letterSpacing = `${
      letterSpacingPx * scaleRatio
    }px`;
  }

  // Measure each word for clean RTL row wrapping (right-to-left placement)
  const maxRowWidth = width * (boxMaxWidthPct / 100);
  const wordGap = Math.max(6, Math.round(baseFontPx * 0.34));
  const padX =
    style.preset === 'kinetic-box'
      ? Math.round(baseFontPx * 0.32)
      : Math.round(baseFontPx * 0.14);
  const padY = Math.round(baseFontPx * 0.18);

  interface MeasuredWord {
    word: CaptionPage['words'][number];
    textWidth: number;
    boxWidth: number;
    isActive: boolean;
    isSpoken: boolean;
    wordSpring: number;
  }

  const measured: MeasuredWord[] = activePage.words.map((w) => {
    const isActive = effectiveTimeMs >= w.startMs && effectiveTimeMs <= w.endMs + 40;
    const isSpoken = effectiveTimeMs > w.endMs + 40;
    const wStartFrame = msToFrame(w.startMs, fps);
    const wordSpring = computeSpring({
      frame: Math.max(0, currentFrame - wStartFrame),
      fps,
      damping: 13,
      stiffness: 260,
      mass: 0.78,
    });

    const isHookBoost = style.preset === 'hook-impact' && Boolean(w.highlight);
    ctx.font = `${fontWeight} ${Math.round(baseFontPx * (isHookBoost ? 1.18 : 1))}px ${fontFace}`;
    const textWidth = ctx.measureText(w.text).width;
    return {
      word: w,
      textWidth,
      boxWidth: textWidth + padX * 2,
      isActive,
      isSpoken,
      wordSpring,
    };
  });

  // Pack measured words into RTL rows constrained by boxMaxWidthPct
  const rows: MeasuredWord[][] = [];
  let currentRow: MeasuredWord[] = [];
  let currentRowWidth = 0;

  for (const item of measured) {
    const projected =
      currentRow.length === 0 ? item.boxWidth : currentRowWidth + wordGap + item.boxWidth;
    if (currentRow.length > 0 && projected > maxRowWidth) {
      rows.push(currentRow);
      currentRow = [item];
      currentRowWidth = item.boxWidth;
    } else {
      currentRow.push(item);
      currentRowWidth = projected;
    }
  }
  if (currentRow.length > 0) rows.push(currentRow);

  const lineHeight = Math.round(baseFontPx * lineHeightFactor);
  const totalHeight = rows.length * lineHeight;
  const anchorX = (horizontalPosition / 100) * width;
  const anchorY = (verticalPosition / 100) * height;
  const startY = anchorY - totalHeight / 2 + lineHeight / 2;

  const widestRow = Math.max(
    40,
    ...rows.map(
      (r) => r.reduce((s, item) => s + item.boxWidth, 0) + Math.max(0, r.length - 1) * wordGap
    )
  );
  const blockW = Math.min(width * 0.96, widestRow + 28);
  const blockH = totalHeight + 20;

  // Clamp visual center so caption block never gets completely lost off-screen
  const clampedAnchorX = clamp(anchorX, blockW / 2 + 6, width - blockW / 2 - 6);
  const clampedAnchorY = clamp(anchorY, blockH / 2 + 6, height - blockH / 2 - 6);
  const effectiveStartY = clampedAnchorY - totalHeight / 2 + lineHeight / 2;

  // Editorial Clean or Backdrop Shadow draws a sleek container behind the whole caption block
  if (style.preset === 'editorial-clean' || shadowPreset === 'backdrop') {
    const barW = Math.min(width * 0.94, widestRow + 34);
    const barH = totalHeight + 22;
    const backdropAlpha =
      shadowPreset === 'backdrop' ? Math.max(0.2, 0.78 * boxOpacity) : 0.88 * boxOpacity;
    ctx.save();
    ctx.globalAlpha = backdropAlpha * pagePop;
    ctx.fillStyle = shadowPreset === 'backdrop' ? hexToRgba(shadowColor, 0.92) : '#0B0E14';
    if (shadowBlur > 0) {
      ctx.shadowColor = hexToRgba(shadowColor, 0.55);
      ctx.shadowBlur = shadowBlur * scaleRatio * 1.4;
      ctx.shadowOffsetY = shadowOffsetY * scaleRatio;
    }
    drawRoundedRect(
      ctx,
      clampedAnchorX - barW / 2,
      clampedAnchorY - barH / 2,
      barW,
      barH,
      boxRadius * scaleRatio * 1.2 + 2
    );
    ctx.fill();
    ctx.shadowBlur = 0;
    ctx.strokeStyle = 'rgba(255,255,255,0.14)';
    ctx.lineWidth = 1;
    ctx.stroke();
    ctx.restore();
  }

  // Render rows RTL (first word placed on the RIGHT, progressing LEFT)
  rows.forEach((row, rowIdx) => {
    const rowTotalWidth =
      row.reduce((sum, item) => sum + item.boxWidth, 0) + (row.length - 1) * wordGap;
    let cursorRightX = clampedAnchorX + rowTotalWidth / 2;
    const rowY = effectiveStartY + rowIdx * lineHeight + (1 - pagePop) * 14;

    row.forEach((item) => {
      const centerX = cursorRightX - item.boxWidth / 2;
      cursorRightX -= item.boxWidth + wordGap;

      const isHookBoost = style.preset === 'hook-impact' && Boolean(item.word.highlight);
      const tokenFontPx = Math.round(baseFontPx * (isHookBoost ? 1.18 : 1));
      ctx.font = `${fontWeight} ${tokenFontPx}px ${fontFace}`;

      let scale = 1;
      let yOffset = 0;
      let fillColor = style.textColor;
      let drawHighlightBox = false;
      let alpha = Math.min(1, 0.25 + pagePop * 0.75);

      const activeBoxBg =
        item.word.highlight && style.preset === 'hook-impact'
          ? style.emphasisColor
          : style.boxColor;

      if (style.preset === 'kinetic-box') {
        if (item.isActive) {
          drawHighlightBox = true;
          scale = 1 + (style.activeScale - 1) * item.wordSpring;
          fillColor = getContrastingInkHex(activeBoxBg);
        } else if (item.word.highlight) {
          fillColor = style.emphasisColor;
        }
      } else if (style.preset === 'word-pop') {
        if (item.isActive) {
          scale = 1 + (style.activeScale - 1) * 1.15 * item.wordSpring;
          yOffset = -4 * item.wordSpring;
          fillColor = item.word.highlight ? style.emphasisColor : style.activeColor;
        } else if (!item.isSpoken) {
          alpha *= 0.72;
        }
      } else if (style.preset === 'editorial-clean') {
        if (item.isActive) {
          fillColor = style.activeColor;
          scale = 1 + (style.activeScale - 1) * 0.55 * item.wordSpring;
        } else if (item.word.highlight) {
          fillColor = style.emphasisColor;
        } else if (!item.isSpoken) {
          alpha *= 0.65;
        }
      } else if (style.preset === 'fluorescent-sweep') {
        if (item.isActive) {
          fillColor = style.activeColor;
          yOffset = -6 * Math.sin(Math.min(1, item.wordSpring) * Math.PI);
          scale = 1 + (style.activeScale - 1) * 0.8 * item.wordSpring;
        } else if (item.isSpoken) {
          fillColor = style.textColor;
        } else {
          fillColor = hexToRgba(style.textColor, 0.55);
        }
      } else if (style.preset === 'hook-impact') {
        if (item.isActive) {
          scale = 1 + (style.activeScale - 1) * 1.2 * item.wordSpring;
          fillColor = item.word.highlight ? style.emphasisColor : style.activeColor;
          if (item.word.highlight) {
            drawHighlightBox = true;
            fillColor = getContrastingInkHex(activeBoxBg);
          }
        } else if (item.word.highlight) {
          fillColor = style.emphasisColor;
        }
      }

      ctx.save();
      ctx.globalAlpha = alpha;
      ctx.translate(centerX, rowY + yOffset);
      ctx.scale(scale, scale);

      if (drawHighlightBox && boxOpacity > 0) {
        const bx = -item.boxWidth / 2;
        const by = -tokenFontPx * 0.64 - padY * 0.3;
        const bh = tokenFontPx * 1.28 + padY * 0.6;
        ctx.fillStyle = hexToRgba(activeBoxBg, boxOpacity);
        if (shadowPreset !== 'none') {
          ctx.shadowColor =
            shadowPreset === 'glow'
              ? hexToRgba(activeBoxBg, 0.72)
              : hexToRgba(shadowColor, shadowPreset === 'hard' ? 0.92 : 0.45);
          ctx.shadowBlur =
            shadowPreset === 'hard'
              ? 0
              : shadowPreset === 'glow'
              ? Math.max(18, shadowBlur * 1.6) * scaleRatio * 1.4
              : shadowBlur * scaleRatio * 1.4;
          ctx.shadowOffsetX = shadowPreset === 'hard' ? Math.max(2, shadowOffsetY * 0.6) : 0;
          ctx.shadowOffsetY =
            shadowPreset === 'glow' ? 0 : Math.max(2, shadowOffsetY * scaleRatio * 1.3);
        }
        drawRoundedRect(ctx, bx, by, item.boxWidth, bh, boxRadius * scaleRatio * 1.4);
        ctx.fill();
        ctx.shadowBlur = 0;
        ctx.shadowOffsetX = 0;
        ctx.shadowOffsetY = 0;
      }

      // Crisp stroke when not inverted inside a solid opaque box
      if ((!drawHighlightBox || boxOpacity < 0.45) && style.strokeWidth > 0) {
        ctx.lineJoin = 'round';
        ctx.lineWidth = Math.max(1.5, style.strokeWidth * scaleRatio * 2.2);
        ctx.strokeStyle = hexToRgba(strokeColor, 0.95);
        ctx.strokeText(item.word.text, 0, 0);
      }

      // Configurable text shadows (none | soft | hard | glow | backdrop)
      if (!drawHighlightBox || boxOpacity < 0.45) {
        if (shadowPreset === 'soft' || shadowPreset === 'backdrop') {
          ctx.shadowColor = hexToRgba(shadowColor, 0.78);
          ctx.shadowBlur = shadowBlur * scaleRatio * 1.5;
          ctx.shadowOffsetX = 0;
          ctx.shadowOffsetY = shadowOffsetY * scaleRatio * 1.2;
        } else if (shadowPreset === 'hard') {
          ctx.shadowColor = hexToRgba(shadowColor, 0.96);
          ctx.shadowBlur = 0;
          ctx.shadowOffsetX = Math.max(2, shadowOffsetY * scaleRatio * 0.9);
          ctx.shadowOffsetY = Math.max(2, shadowOffsetY * scaleRatio * 1.2);
        } else if (shadowPreset === 'glow') {
          const glowCol = item.isActive ? activeBoxBg : shadowColor;
          ctx.shadowColor = hexToRgba(glowCol, 0.95);
          ctx.shadowBlur = Math.max(14, shadowBlur * 1.8) * scaleRatio * 1.5;
          ctx.shadowOffsetX = 0;
          ctx.shadowOffsetY = 0;
          ctx.fillStyle = fillColor;
          ctx.fillText(item.word.text, 0, 0);
        }
      }

      ctx.fillStyle = fillColor;
      ctx.fillText(item.word.text, 0, 0);

      ctx.restore();
    });
  });

  ctx.restore();

  const boundsW = Math.max(blockW, Math.min(width * 0.94, maxRowWidth * 0.52));
  const boundsH = Math.max(blockH, baseFontPx * 1.6);

  return {
    leftPct: ((clampedAnchorX - boundsW / 2) / width) * 100,
    topPct: ((clampedAnchorY - boundsH / 2) / height) * 100,
    widthPct: (boundsW / width) * 100,
    heightPct: (boundsH / height) * 100,
    centerXPct: (clampedAnchorX / width) * 100,
    centerYPct: (clampedAnchorY / height) * 100,
  };
}
