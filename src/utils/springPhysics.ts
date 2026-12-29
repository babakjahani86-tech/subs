export interface SpringParams {
  frame: number;
  fps: number;
  damping?: number;
  stiffness?: number;
  mass?: number;
}

/**
 * Remotion-compatible damped harmonic spring simulation.
 * Returns a smooth 0 -> 1 progress value with natural physical overshoot and settle.
 */
export function computeSpring({
  frame,
  fps,
  damping = 14,
  stiffness = 220,
  mass = 0.85,
}: SpringParams): number {
  if (frame <= 0) return 0;

  const t = frame / Math.max(1, fps);
  const omega0 = Math.sqrt(stiffness / mass);
  const zeta = damping / (2 * Math.sqrt(stiffness * mass));

  if (zeta < 1) {
    // Underdamped (crisp kinetic pop)
    const omegaD = omega0 * Math.sqrt(1 - zeta * zeta);
    const envelope = Math.exp(-zeta * omega0 * t);
    const value =
      1 -
      envelope *
        (Math.cos(omegaD * t) + ((zeta * omega0) / omegaD) * Math.sin(omegaD * t));
    return Math.abs(1 - value) < 0.0005 && t > 0.35 ? 1 : value;
  }

  // Critically damped or overdamped
  const envelope = Math.exp(-omega0 * t);
  const value = 1 - envelope * (1 + omega0 * t);
  return Math.min(1, Math.max(0, value));
}

/**
 * Linear interpolation with optional clamping.
 */
export function interpolate(
  input: number,
  inputRange: [number, number],
  outputRange: [number, number],
  clamp = true
): number {
  const [inMin, inMax] = inputRange;
  const [outMin, outMax] = outputRange;
  if (inMax === inMin) return outMin;

  let progress = (input - inMin) / (inMax - inMin);
  if (clamp) {
    progress = Math.max(0, Math.min(1, progress));
  }
  return outMin + progress * (outMax - outMin);
}

/**
 * Frame-exact millisecond to frame index conversion (prevents drift on 29.97/30/60fps).
 */
export function msToFrame(ms: number, fps: number): number {
  return Math.max(0, Math.round((ms / 1000) * fps));
}

export function frameToMs(frame: number, fps: number): number {
  return Math.max(0, Math.round((frame / fps) * 1000));
}
