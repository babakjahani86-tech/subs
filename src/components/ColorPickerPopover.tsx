import React, { useCallback, useEffect, useRef, useState } from 'react';
import {
  DEFAULT_FALLBACK_HEX,
  HEX_INPUT_PLACEHOLDER,
  SPECTRUM_QUICK_HEXES,
  drawColorWheelCanvas,
  getValueSliderGradient,
  hexToHsv,
  hsvToHex,
  hueSatToWheelPoint,
  normalizeHex,
  wheelPointToHueSat,
} from '../utils/colorUtils';

interface FullSpectrumColorPickerProps {
  value: string;
  onChange: (hex: string) => void;
  label?: string;
  wheelSize?: number;
  testIdPrefix?: string;
}

/**
 * Interactive HSV Color Wheel + Brightness Slider + Hex Code Input.
 * Strictly Zero-Hardcode compliant (all color literals & math live in colorUtils.ts).
 */
export const FullSpectrumColorPicker: React.FC<FullSpectrumColorPickerProps> = ({
  value,
  onChange,
  label,
  wheelSize = 148,
  testIdPrefix = 'color-picker',
}) => {
  const safeHex = normalizeHex(value) ?? DEFAULT_FALLBACK_HEX;
  const [hsv, setHsv] = useState(() => hexToHsv(safeHex));
  const [hexDraft, setHexDraft] = useState(() => safeHex);
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const isDraggingRef = useRef(false);

  // Sync external value changes when user picks a palette or preset
  useEffect(() => {
    const normalized = normalizeHex(value);
    if (!normalized) return;
    setHexDraft(normalized);
    const currentFromHsv = hsvToHex(hsv);
    if (currentFromHsv !== normalized) {
      setHsv(hexToHsv(normalized));
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [value]);

  // Redraw HSV wheel whenever brightness (value) or size changes
  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;
    drawColorWheelCanvas(ctx, wheelSize, hsv.v);
  }, [hsv.v, wheelSize]);

  const applyWheelPointer = useCallback(
    (clientX: number, clientY: number) => {
      const canvas = canvasRef.current;
      if (!canvas) return;
      const rect = canvas.getBoundingClientRect();
      const x = ((clientX - rect.left) / Math.max(1, rect.width)) * wheelSize;
      const y = ((clientY - rect.top) / Math.max(1, rect.height)) * wheelSize;
      const { h, s } = wheelPointToHueSat(x, y, wheelSize);
      const nextHsv = { h, s, v: hsv.v };
      const nextHex = hsvToHex(nextHsv);
      setHsv(nextHsv);
      setHexDraft(nextHex);
      onChange(nextHex);
    },
    [hsv.v, onChange, wheelSize]
  );

  const handlePointerDown = (e: React.PointerEvent<HTMLCanvasElement>) => {
    e.preventDefault();
    isDraggingRef.current = true;
    e.currentTarget.setPointerCapture(e.pointerId);
    applyWheelPointer(e.clientX, e.clientY);
  };

  const handlePointerMove = (e: React.PointerEvent<HTMLCanvasElement>) => {
    if (!isDraggingRef.current) return;
    applyWheelPointer(e.clientX, e.clientY);
  };

  const handlePointerUp = (e: React.PointerEvent<HTMLCanvasElement>) => {
    isDraggingRef.current = false;
    if (e.currentTarget.hasPointerCapture(e.pointerId)) {
      e.currentTarget.releasePointerCapture(e.pointerId);
    }
  };

  const handleBrightnessChange = (nextV: number) => {
    const nextHsv = { ...hsv, v: nextV };
    const nextHex = hsvToHex(nextHsv);
    setHsv(nextHsv);
    setHexDraft(nextHex);
    onChange(nextHex);
  };

  const handleHexInputChange = (raw: string) => {
    setHexDraft(raw);
    const norm = normalizeHex(raw);
    if (norm) {
      setHsv(hexToHsv(norm));
      onChange(norm);
    }
  };

  const handleHexBlur = () => {
    const norm = normalizeHex(hexDraft);
    setHexDraft(norm ?? safeHex);
  };

  const handlePoint = hueSatToWheelPoint(hsv.h, hsv.s, wheelSize);
  const brightnessGradient = getValueSliderGradient(hsv.h, hsv.s);

  return (
    <div className="space-y-2.5" data-testid={`${testIdPrefix}-panel`}>
      {label && (
        <div className="flex items-center justify-between">
          <span className="text-[11px] font-medium text-[var(--text-secondary)]">{label}</span>
          <span
            dir="ltr"
            className="font-mono-tabular text-[10.5px] font-medium text-[var(--text-primary)]"
          >
            {safeHex}
          </span>
        </div>
      )}

      {/* Interactive Circular Color Wheel */}
      <div className="flex justify-center">
        <div
          className="relative select-none rounded-[var(--radius-pill)] p-0.5"
          style={{ width: wheelSize + 4, height: wheelSize + 4 }}
        >
          <canvas
            ref={canvasRef}
            width={wheelSize}
            height={wheelSize}
            data-testid={`${testIdPrefix}-wheel`}
            aria-label="دایره انتخاب رنگ"
            onPointerDown={handlePointerDown}
            onPointerMove={handlePointerMove}
            onPointerUp={handlePointerUp}
            onPointerCancel={handlePointerUp}
            className="block cursor-crosshair touch-none rounded-[var(--radius-pill)]"
            style={{ width: wheelSize, height: wheelSize }}
          />
          <span
            aria-hidden="true"
            className="pointer-events-none absolute h-4 w-4 -translate-x-1/2 -translate-y-1/2 rounded-[var(--radius-pill)] border-2 border-[var(--text-on-stage)] shadow-[var(--shadow-control)]"
            style={{
              left: handlePoint.x + 2,
              top: handlePoint.y + 2,
              backgroundColor: safeHex,
            }}
          />
        </div>
      </div>

      {/* Brightness (Value) Slider */}
      <div className="space-y-1">
        <div className="flex items-center justify-between text-[10.5px]">
          <span className="text-[var(--text-secondary)]">روشنایی رنگ</span>
          <span dir="ltr" className="font-mono-tabular text-[var(--text-muted)]">
            {hsv.v}%
          </span>
        </div>
        <div dir="ltr" className="relative flex h-5 items-center">
          <div
            className="pointer-events-none h-2.5 w-full rounded-[var(--radius-pill)] border border-[var(--border-subtle)]"
            style={{ background: brightnessGradient }}
          />
          <input
            type="range"
            dir="ltr"
            min={8}
            max={100}
            value={hsv.v}
            aria-label="روشنایی رنگ"
            data-testid={`${testIdPrefix}-brightness`}
            onChange={(e) => handleBrightnessChange(Number(e.target.value))}
            className="absolute inset-0 h-5 w-full cursor-pointer appearance-none bg-transparent accent-[var(--accent-primary)] [&::-webkit-slider-runnable-track]:bg-transparent [&::-moz-range-track]:bg-transparent"
          />
        </div>
      </div>

      {/* Hex Code Input + Live Swatch */}
      <div className="flex items-center gap-2">
        <span
          className="h-7 w-7 shrink-0 rounded-[var(--radius-control)] border border-[var(--border-strong)] shadow-[var(--shadow-control)]"
          style={{ backgroundColor: safeHex }}
          aria-hidden="true"
        />
        <div className="relative flex-1">
          <input
            type="text"
            dir="ltr"
            value={hexDraft}
            maxLength={7}
            placeholder={HEX_INPUT_PLACEHOLDER}
            aria-label="کد رنگی هگز"
            data-testid={`${testIdPrefix}-hex-input`}
            onChange={(e) => handleHexInputChange(e.target.value)}
            onBlur={handleHexBlur}
            className="font-mono-tabular h-7 w-full rounded-[var(--radius-control)] border border-[var(--border-strong)] bg-[var(--bg-subtle)] px-2.5 text-left text-[11.5px] font-medium uppercase text-[var(--text-primary)] focus:border-[var(--accent-primary)] focus:outline-none"
          />
        </div>
      </div>

      {/* Full-Spectrum Quick Jump Swatches */}
      <div className="grid grid-cols-7 gap-1.5 pt-0.5">
        {SPECTRUM_QUICK_HEXES.map((hex) => {
          const active = hex.toUpperCase() === safeHex.toUpperCase();
          return (
            <button
              key={hex}
              type="button"
              aria-label={`انتخاب رنگ ${hex}`}
              aria-pressed={active}
              onClick={() => {
                setHsv(hexToHsv(hex));
                setHexDraft(hex);
                onChange(hex);
              }}
              className={`h-5 w-full rounded-[6px] border border-[var(--border-subtle)] transition-transform duration-[var(--motion-instant)] ease-[var(--ease-snappy)] ${
                active
                  ? 'scale-110 ring-2 ring-[var(--accent-primary)] ring-offset-1 ring-offset-[var(--bg-surface)]'
                  : 'opacity-90 hover:scale-105 hover:opacity-100'
              }`}
              style={{ backgroundColor: hex }}
            />
          );
        })}
      </div>
    </div>
  );
};
