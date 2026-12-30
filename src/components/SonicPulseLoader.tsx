import React from 'react';

interface SonicPulseLoaderProps {
  size?: 'sm' | 'md';
  tone?: 'accent' | 'peak' | 'mid' | 'on-accent';
  label?: string;
}

const BAR_DELAYS = ['0ms', '110ms', '220ms', '330ms', '165ms'];

export const SonicPulseLoader: React.FC<SonicPulseLoaderProps> = ({
  size = 'sm',
  tone = 'accent',
  label = 'در حال پردازش صدا',
}) => {
  const heightClass = size === 'md' ? 'h-4' : 'h-3.5';
  const widthClass = size === 'md' ? 'w-[3px]' : 'w-[2.5px]';

  const bgVar =
    tone === 'peak'
      ? 'var(--sonic-peak)'
      : tone === 'mid'
      ? 'var(--sonic-mid)'
      : tone === 'on-accent'
      ? 'var(--text-on-accent)'
      : 'var(--accent-primary)';

  return (
    <span
      role="status"
      aria-label={label}
      data-testid="sonic-pulse-loader"
      className={`inline-flex ${heightClass} items-end gap-[2px] shrink-0`}
    >
      {BAR_DELAYS.map((delay, idx) => (
        <span
          key={idx}
          aria-hidden="true"
          className={`sonic-eq-bar ${widthClass} h-full rounded-[var(--radius-pill)]`}
          style={{
            backgroundColor: bgVar,
            animationDelay: delay,
          }}
        />
      ))}
    </span>
  );
};
