import React, { useEffect, useMemo, useState } from 'react';
import {
  AbsoluteFill,
  OffthreadVideo,
  continueRender,
  delayRender,
  spring,
  staticFile,
  useCurrentFrame,
  useVideoConfig,
} from 'remotion';
import { createTikTokStyleCaptions, type Caption } from '@remotion/captions';

export interface PersianCaptionToken extends Caption {
  highlight?: boolean;
}

export interface PersianCaptionCompositionProps {
  videoSrc?: string;
  captions: PersianCaptionToken[];
  preset:
    | 'kinetic-box'
    | 'word-pop'
    | 'editorial-clean'
    | 'fluorescent-sweep'
    | 'hook-impact';
  fontFamily: string;
  customFontUrl?: string;
  customFontFormat?: 'ttf' | 'otf' | 'woff2';
  fontSize: number;
  horizontalPosition?: number;
  verticalPosition: number;
  boxMaxWidthPct?: number;
  textColor: string;
  activeColor: string;
  emphasisColor: string;
  boxColor: string;
  strokeWidth?: number;
  strokeColor?: string;
  shadowPreset?: 'none' | 'soft' | 'hard' | 'glow' | 'backdrop';
  shadowColor?: string;
  shadowBlur?: number;
  shadowOffsetY?: number;
  boxRadius?: number;
  boxOpacity?: number;
  letterSpacing?: number;
  lineHeight?: number;
  activeScale: number;
  combineWithinMs: number;
  durationInFrames?: number;
  fps?: number;
}

const FONT_CSS = `
@font-face {
  font-family: 'Vazirmatn';
  src: url('${staticFile('fonts/Vazirmatn-Medium.woff2')}') format('woff2');
  font-weight: 500;
  font-style: normal;
}
@font-face {
  font-family: 'Vazirmatn';
  src: url('${staticFile('fonts/Vazirmatn-Bold.woff2')}') format('woff2');
  font-weight: 700;
  font-style: normal;
}
@font-face {
  font-family: 'Vazirmatn';
  src: url('${staticFile('fonts/Vazirmatn-ExtraBold.woff2')}') format('woff2');
  font-weight: 800;
  font-style: normal;
}
@font-face {
  font-family: 'Lalezar';
  src: url('${staticFile('fonts/Lalezar-Regular.woff2')}') format('woff2');
  font-weight: 400;
  font-style: normal;
}
`;

export const PersianCaptionComposition: React.FC<PersianCaptionCompositionProps> = ({
  videoSrc,
  captions,
  preset,
  fontFamily,
  customFontUrl,
  customFontFormat,
  fontSize,
  horizontalPosition = 50,
  verticalPosition,
  boxMaxWidthPct = 84,
  textColor,
  activeColor,
  emphasisColor,
  boxColor,
  strokeWidth = 3,
  strokeColor = '#070A10',
  shadowPreset = 'soft',
  shadowColor = '#000000',
  shadowBlur = 12,
  shadowOffsetY = 4,
  boxRadius = 10,
  boxOpacity = 100,
  letterSpacing = 0,
  lineHeight = 1.52,
  activeScale,
  combineWithinMs,
}) => {
  const frame = useCurrentFrame();
  const { fps } = useVideoConfig();
  const currentTimeMs = (frame / fps) * 1000;
  const [fontHandle] = useState<number | null>(() =>
    customFontUrl ? delayRender(`Loading custom font ${fontFamily}`) : null
  );

  useEffect(() => {
    if (!customFontUrl || fontHandle === null) return;
    let cancelled = false;
    const cssFormat =
      customFontFormat === 'otf'
        ? 'opentype'
        : customFontFormat === 'woff2'
        ? 'woff2'
        : 'truetype';

    const face = new FontFace(fontFamily, `url('${customFontUrl}') format('${cssFormat}')`);
    face
      .load()
      .then((loaded) => {
        if (!cancelled) {
          document.fonts.add(loaded);
          continueRender(fontHandle);
        }
      })
      .catch(() => {
        if (!cancelled) {
          continueRender(fontHandle);
        }
      });

    return () => {
      cancelled = true;
    };
  }, [customFontFormat, customFontUrl, fontFamily, fontHandle]);

  const highlightLookup = useMemo(() => {
    const map = new Map<number, boolean>();
    captions.forEach((c) => {
      if (c.highlight) map.set(c.startMs, true);
    });
    return map;
  }, [captions]);

  const { pages } = useMemo(
    () =>
      createTikTokStyleCaptions({
        captions,
        combineTokensWithinMilliseconds: combineWithinMs || 950,
      }),
    [captions, combineWithinMs]
  );

  const activePage = pages.find(
    (p) => currentTimeMs >= p.startMs && currentTimeMs <= p.startMs + p.durationMs
  );

  const resolvedVideo = videoSrc
    ? videoSrc.startsWith('http') || videoSrc.startsWith('file://')
      ? videoSrc
      : staticFile(videoSrc)
    : null;

  const opacityFraction = Math.max(0, Math.min(1, boxOpacity / 100));
  const showContainerBackdrop = preset === 'editorial-clean' || shadowPreset === 'backdrop';

  const computeTextShadow = (isActiveBox: boolean, activeCol: string): string => {
    if (isActiveBox && opacityFraction >= 0.45) return 'none';
    if (shadowPreset === 'none') return 'none';
    if (shadowPreset === 'hard') {
      const off = Math.max(3, shadowOffsetY);
      return `${off}px ${off}px 0 ${shadowColor}`;
    }
    if (shadowPreset === 'glow') {
      const glow = Math.max(16, shadowBlur * 1.6);
      return `0 0 ${glow}px ${activeCol}, 0 0 ${Math.round(glow * 0.5)}px ${shadowColor}`;
    }
    return `0 ${shadowOffsetY}px ${shadowBlur}px ${shadowColor}`;
  };

  return (
    <AbsoluteFill style={{ backgroundColor: '#161218' }}>
      <style>{FONT_CSS}</style>

      {resolvedVideo && (
        <OffthreadVideo
          src={resolvedVideo}
          style={{ width: '100%', height: '100%', objectFit: 'cover' }}
        />
      )}

      {/* Legibility contrast scrim */}
      <AbsoluteFill
        style={{
          background:
            'linear-gradient(180deg, rgba(0,0,0,0) 58%, rgba(0,0,0,0.58) 100%)',
          pointerEvents: 'none',
        }}
      />

      {activePage && (
        <AbsoluteFill
          style={{
            direction: 'rtl',
            fontFamily: `'${fontFamily}', 'Vazirmatn', sans-serif`,
          }}
        >
          <div
            style={{
              position: 'absolute',
              left: `${horizontalPosition}%`,
              top: `${verticalPosition}%`,
              transform: 'translate(-50%, -50%)',
              display: 'flex',
              flexWrap: 'wrap',
              justifyContent: 'center',
              alignItems: 'center',
              gap: '14px',
              maxWidth: `${boxMaxWidthPct}%`,
              direction: 'rtl',
              unicodeBidi: 'plaintext',
              padding: showContainerBackdrop ? '18px 28px' : '0px',
              borderRadius: showContainerBackdrop ? boxRadius + 4 : 0,
              backgroundColor: showContainerBackdrop
                ? shadowPreset === 'backdrop'
                  ? shadowColor
                  : 'rgba(11, 14, 20, 0.88)'
                : 'transparent',
              opacity: showContainerBackdrop ? Math.max(0.25, opacityFraction) : 1,
              border: showContainerBackdrop
                ? '1px solid rgba(255,255,255,0.14)'
                : 'none',
            }}
          >
            {activePage.tokens.map((token, idx) => {
              const isActive =
                currentTimeMs >= token.fromMs && currentTimeMs <= token.toMs + 40;
              const isSpoken = currentTimeMs > token.toMs + 40;
              const isKeyword = highlightLookup.get(token.fromMs) ?? false;

              const tokenStartFrame = Math.round((token.fromMs / 1000) * fps);
              const pop = spring({
                frame: Math.max(0, frame - tokenStartFrame),
                fps,
                config: { damping: 14, stiffness: 220, mass: 0.82 },
              });

              const showBox =
                (preset === 'kinetic-box' && isActive) ||
                (preset === 'hook-impact' && isActive && isKeyword);

              let color = textColor;
              if (showBox) {
                color = '#0B0E14';
              } else if (isActive) {
                color = isKeyword ? emphasisColor : activeColor;
              } else if (isKeyword) {
                color = emphasisColor;
              } else if (preset === 'fluorescent-sweep' && !isSpoken) {
                color = 'rgba(241, 245, 249, 0.55)';
              }

              const scale = isActive
                ? 1 + (activeScale - 1) * pop
                : preset === 'hook-impact' && isKeyword
                ? 1.12
                : 1;

              const translateY =
                preset === 'fluorescent-sweep' && isActive
                  ? -8 * Math.sin(Math.min(1, pop) * Math.PI)
                  : preset === 'word-pop' && isActive
                  ? -5 * pop
                  : 0;

              const activeBg =
                isKeyword && preset === 'hook-impact' ? emphasisColor : boxColor;

              return (
                <span
                  key={`${token.fromMs}-${idx}`}
                  style={{
                    display: 'inline-block',
                    fontSize,
                    fontWeight: fontFamily === 'Lalezar' ? 400 : 800,
                    lineHeight,
                    letterSpacing: `${letterSpacing}px`,
                    padding: showBox ? '6px 16px' : '4px 6px',
                    borderRadius: boxRadius,
                    color,
                    backgroundColor: showBox ? activeBg : 'transparent',
                    transform: `translateY(${translateY}px) scale(${scale})`,
                    textShadow: computeTextShadow(showBox, activeBg),
                    WebkitTextStroke:
                      !showBox && strokeWidth > 0
                        ? `${strokeWidth}px ${strokeColor}`
                        : undefined,
                    opacity:
                      !isActive && !isSpoken && (preset === 'word-pop' || preset === 'editorial-clean')
                        ? 0.7
                        : 1,
                    unicodeBidi: 'isolate',
                    whiteSpace: 'nowrap',
                  }}
                >
                  {token.text.trim()}
                </span>
              );
            })}
          </div>
        </AbsoluteFill>
      )}
    </AbsoluteFill>
  );
};
