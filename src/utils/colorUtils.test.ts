import test from 'node:test';
import assert from 'node:assert/strict';
import {
  computeCornerResizeFontSize,
  computeSideResizeWidthPct,
  deriveThemeAccentTokens,
  getContrastingInkHex,
  hexToHsv,
  hexToRgb,
  hexToRgba,
  hsvToHex,
  hueSatToWheelPoint,
  isValidHex,
  normalizeHex,
  rgbToHex,
  snapCaptionPosition,
  wheelPointToHueSat,
} from './colorUtils';

test('hex normalization and validation handles 3-digit, 6-digit, and invalid values', () => {
  assert.equal(normalizeHex('#f0a'), '#FF00AA');
  assert.equal(normalizeHex('38bdf8'), '#38BDF8');
  assert.equal(normalizeHex(' #E11D74 '), '#E11D74');
  assert.equal(normalizeHex('zzzzzz'), null);
  assert.equal(normalizeHex('#12345'), null);
  assert.equal(isValidHex('#00E5FF'), true);
  assert.equal(isValidHex('not-a-hex'), false);
});

test('RGB <-> Hex <-> HSV round-trips accurately across spectrum anchors', () => {
  const anchors = ['#FF0000', '#00FF00', '#0000FF', '#E11D74', '#22D3EE', '#FACC15', '#FFFFFF', '#000000'];
  for (const hex of anchors) {
    const rgb = hexToRgb(hex);
    assert.equal(rgbToHex(rgb), hex);

    const hsv = hexToHsv(hex);
    const back = hexToRgb(hsvToHex(hsv));
    assert.ok(Math.abs(back.r - rgb.r) <= 4, `R drift for ${hex}: ${back.r} vs ${rgb.r}`);
    assert.ok(Math.abs(back.g - rgb.g) <= 4, `G drift for ${hex}: ${back.g} vs ${rgb.g}`);
    assert.ok(Math.abs(back.b - rgb.b) <= 4, `B drift for ${hex}: ${back.b} vs ${rgb.b}`);
  }
});

test('hexToRgba formats valid rgba strings with clamped alpha', () => {
  assert.equal(hexToRgba('#E11D74', 0.5), 'rgba(225, 29, 116, 0.5)');
  assert.equal(hexToRgba('#000000', 2), 'rgba(0, 0, 0, 1)');
  assert.equal(hexToRgba('#FFFFFF', -1), 'rgba(255, 255, 255, 0)');
});

test('theme accent token derivation guarantees readable foreground ink for light and dark colors', () => {
  assert.equal(getContrastingInkHex('#FDE047'), '#0B0E14');
  assert.equal(getContrastingInkHex('#1D4ED8'), '#FFFFFF');

  const lightTokens = deriveThemeAccentTokens('#06B6D4', 'light');
  assert.equal(lightTokens.primary, '#06B6D4');
  assert.ok(lightTokens.soft.startsWith('rgba('));
  assert.ok(lightTokens.border.startsWith('rgba('));
  assert.ok(lightTokens.textOnAccent === '#0B0E14' || lightTokens.textOnAccent === '#FFFFFF');

  const darkTokens = deriveThemeAccentTokens('#FACC15', 'dark');
  assert.equal(darkTokens.primary, '#FACC15');
  assert.equal(darkTokens.textOnAccent, '#0B0E14');
});

test('color wheel point <-> hue/sat conversion stays consistent', () => {
  const size = 160;
  const pt = hueSatToWheelPoint(120, 80, size);
  const back = wheelPointToHueSat(pt.x, pt.y, size);
  assert.ok(Math.abs(back.h - 120) <= 2);
  assert.ok(Math.abs(back.s - 80) <= 2);
});

test('caption box magnetic center snapping and resize bounds clamp cleanly', () => {
  const snapped = snapCaptionPosition(51.1, 49.0);
  assert.equal(snapped.horizontalPosition, 50);
  assert.equal(snapped.verticalPosition, 50);
  assert.equal(snapped.snappedX, true);
  assert.equal(snapped.snappedY, true);

  const clamped = snapCaptionPosition(2, 99);
  assert.equal(clamped.horizontalPosition, 12);
  assert.equal(clamped.verticalPosition, 90);
  assert.equal(clamped.snappedX, false);
  assert.equal(clamped.snappedY, false);

  assert.equal(computeCornerResizeFontSize(64, 100, 150), 96);
  assert.equal(computeCornerResizeFontSize(64, 100, 300), 120);
  assert.equal(computeCornerResizeFontSize(64, 100, 10), 28);

  assert.equal(computeSideResizeWidthPct(80, 30, 300, 'right'), 96);
  assert.equal(computeSideResizeWidthPct(80, -30, 300, 'right'), 60);
  assert.equal(computeSideResizeWidthPct(80, -30, 300, 'left'), 96);
});
