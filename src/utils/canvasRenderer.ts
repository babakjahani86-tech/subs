import type { AspectRatioId, CaptionPage, MotionStyleConfig } from '../types/subtitle';
import { computeSpring, msToFrame } from './springPhysics';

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
  const radius = Math.min(r, w / 2, h / 2);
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

  // Subtle audio-reactive visualizer bars (Rose Berry & Sakura)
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
    // Right-side Reels/Shorts interaction buttons zone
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
}

/**
 * Renders one composite frame (video or studio canvas + Persian RTL spring-animated captions).
 * Shared identically between real-time preview and MediaRecorder video export!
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
}: RenderFrameParams): void {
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

  // 3. Find active caption page
  const activePage = pages.find(
    (p) => currentTimeMs >= p.startMs && currentTimeMs <= p.endMs + 90
  );
  if (!activePage || activePage.words.length === 0) return;

  const fps = style.fps;
  const currentFrame = msToFrame(currentTimeMs, fps);
  const pageStartFrame = msToFrame(activePage.startMs, fps);

  // Page entrance spring
  const pagePop = computeSpring({
    frame: Math.max(0, currentFrame - pageStartFrame),
    fps,
    damping: 16,
    stiffness: 240,
    mass: 0.8,
  });

  // Scale font cleanly relative to 540px mobile preview width (baseline 1080p = 2x)
  const scaleRatio = width / 1080;
  const baseFontPx = Math.max(18, Math.round(style.fontSize * scaleRatio * 1.15));
  const fontWeight = style.fontFamily === 'Lalezar' ? '400' : '800';
  const fontFace = `'${style.fontFamily}', 'Vazirmatn', sans-serif`;

  ctx.save();
  ctx.direction = 'rtl';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.font = `${fontWeight} ${baseFontPx}px ${fontFace}`;

  // Measure each word for clean RTL row wrapping (right-to-left placement)
  const maxRowWidth = width * 0.84;
  const wordGap = Math.max(8, Math.round(baseFontPx * 0.34));
  const padX = style.preset === 'kinetic-box' ? Math.round(baseFontPx * 0.32) : Math.round(baseFontPx * 0.14);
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
    const isActive = currentTimeMs >= w.startMs && currentTimeMs <= w.endMs + 40;
    const isSpoken = currentTimeMs > w.endMs + 40;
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

  // Pack measured words into 1-2 RTL rows
  const rows: MeasuredWord[][] = [];
  let currentRow: MeasuredWord[] = [];
  let currentRowWidth = 0;

  for (const item of measured) {
    const projected = currentRow.length === 0 ? item.boxWidth : currentRowWidth + wordGap + item.boxWidth;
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

  const lineHeight = Math.round(baseFontPx * 1.52);
  const totalHeight = rows.length * lineHeight;
  const anchorY = (style.verticalPosition / 100) * height;
  const startY = anchorY - totalHeight / 2 + lineHeight / 2;

  // Editorial Clean preset draws a single sleek dark backdrop bar behind the whole caption block
  if (style.preset === 'editorial-clean') {
    const widest = Math.max(
      ...rows.map((r) => r.reduce((s, item) => s + item.boxWidth, 0) + (r.length - 1) * wordGap)
    );
    const barW = Math.min(width * 0.9, widest + 34);
    const barH = totalHeight + 22;
    ctx.save();
    ctx.globalAlpha = 0.88 * pagePop;
    ctx.fillStyle = '#0B0E14';
    drawRoundedRect(ctx, (width - barW) / 2, anchorY - barH / 2, barW, barH, 12);
    ctx.fill();
    ctx.strokeStyle = 'rgba(255,255,255,0.12)';
    ctx.lineWidth = 1;
    ctx.stroke();
    ctx.restore();
  }

  // Render rows RTL (first word placed on the RIGHT, progressing LEFT)
  rows.forEach((row, rowIdx) => {
    const rowTotalWidth =
      row.reduce((sum, item) => sum + item.boxWidth, 0) + (row.length - 1) * wordGap;
    let cursorRightX = width / 2 + rowTotalWidth / 2;
    const rowY = startY + rowIdx * lineHeight + (1 - pagePop) * 14;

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

      if (style.preset === 'kinetic-box') {
        if (item.isActive) {
          drawHighlightBox = true;
          scale = 1 + (style.activeScale - 1) * item.wordSpring;
          fillColor = '#0B0E14';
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
          fillColor = 'rgba(241, 245, 249, 0.55)';
        }
      } else if (style.preset === 'hook-impact') {
        if (item.isActive) {
          scale = 1 + (style.activeScale - 1) * 1.2 * item.wordSpring;
          fillColor = item.word.highlight ? style.emphasisColor : style.activeColor;
          if (item.word.highlight) drawHighlightBox = true;
          if (drawHighlightBox) fillColor = '#0B0E14';
        } else if (item.word.highlight) {
          fillColor = style.emphasisColor;
        }
      }

      ctx.save();
      ctx.globalAlpha = alpha;
      ctx.translate(centerX, rowY + yOffset);
      ctx.scale(scale, scale);

      if (drawHighlightBox) {
        const bx = -item.boxWidth / 2;
        const by = -tokenFontPx * 0.64 - padY * 0.3;
        const bh = tokenFontPx * 1.28 + padY * 0.6;
        ctx.fillStyle = item.word.highlight && style.preset === 'hook-impact'
          ? style.emphasisColor
          : style.boxColor;
        ctx.shadowColor = 'rgba(0, 0, 0, 0.38)';
        ctx.shadowBlur = 14;
        ctx.shadowOffsetY = 4;
        drawRoundedRect(ctx, bx, by, item.boxWidth, bh, 10);
        ctx.fill();
        ctx.shadowBlur = 0;
      }

      // Crisp stroke + drop shadow when not inverted inside solid box
      if (!drawHighlightBox && style.strokeWidth > 0) {
        ctx.lineJoin = 'round';
        ctx.lineWidth = Math.max(2, style.strokeWidth * scaleRatio * 2.2);
        ctx.strokeStyle = 'rgba(7, 10, 16, 0.92)';
        ctx.strokeText(item.word.text, 0, 0);
      }

      if (!drawHighlightBox) {
        ctx.shadowColor = 'rgba(0, 0, 0, 0.72)';
        ctx.shadowBlur = 12;
        ctx.shadowOffsetY = 3;
      }

      ctx.fillStyle = fillColor;
      ctx.fillText(item.word.text, 0, 0);

      ctx.restore();
    });
  });

  ctx.restore();
}
