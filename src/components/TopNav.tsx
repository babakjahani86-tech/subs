import React, { useRef, useState } from 'react';
import { AudioLines, CheckCircle2, Download, Settings } from 'lucide-react';
import type { CustomUiPalette, LocalPreflightStatus, PipelineConfig } from '../types/subtitle';
import type { PinkPaletteId, ThemePreference } from '../utils/theme';
import { SystemStatusPopover } from './SystemStatusPopover';
import { ThemeToggle } from './ThemeToggle';
import { PinkPalettePicker } from './PinkPalettePicker';
import { SonicPulseLoader } from './SonicPulseLoader';

export type StudioStepId = 'video' | 'transcript' | 'style';

interface TopNavProps {
  activeStep: StudioStepId;
  onSelectStep: (step: StudioStepId) => void;
  fileName: string;
  onPickVideo: () => void;
  themePreference: ThemePreference;
  onChangeTheme: (next: ThemePreference) => void;
  pinkPalette: PinkPaletteId;
  onChangePinkPalette: (next: PinkPaletteId) => void;
  customAccentHex: string;
  onChangeCustomAccentHex: (hex: string) => void;
  customUiPalettes: CustomUiPalette[];
  onAddCustomUiPalette: (name: string, hex: string) => void;
  onDeleteCustomUiPalette: (id: string) => void;
  preflight: LocalPreflightStatus | null;
  isLoadingPreflight: boolean;
  onRefreshPreflight: () => void;
  pipelineConfig: PipelineConfig;
  isBusy: boolean;
  busyLabel?: string;
  onOpenSettings: () => void;
  onOpenSetupWizard: () => void;
  onOpenDiagnostics: () => void;
  onOpenExport: () => void;
}

const STEPS: Array<{ id: StudioStepId; label: string }> = [
  { id: 'video', label: 'ویدیو' },
  { id: 'transcript', label: 'بازبینی متن' },
  { id: 'style', label: 'استایل' },
];

export const TopNav: React.FC<TopNavProps> = ({
  activeStep,
  onSelectStep,
  fileName,
  onPickVideo,
  themePreference,
  onChangeTheme,
  pinkPalette,
  onChangePinkPalette,
  customAccentHex,
  onChangeCustomAccentHex,
  customUiPalettes,
  onAddCustomUiPalette,
  onDeleteCustomUiPalette,
  preflight,
  isLoadingPreflight,
  onRefreshPreflight,
  pipelineConfig,
  isBusy,
  busyLabel,
  onOpenSettings,
  onOpenSetupWizard,
  onOpenDiagnostics,
  onOpenExport,
}) => {
  const [popoverOpen, setPopoverOpen] = useState(false);
  const statusTriggerRef = useRef<HTMLButtonElement | null>(null);

  const statusText = isBusy ? busyLabel || 'در حال پردازش' : 'آماده';

  return (
    <header className="relative z-40 shrink-0">
      <div className="sonic-surface mx-auto flex h-[52px] w-full items-center justify-between gap-2 sm:gap-4 rounded-[var(--radius-panel)] px-2.5 sm:px-3.5">
        {/* Right Zone (RTL): Minimal Mark + Active Media Picker */}
        <button
          type="button"
          onClick={onPickVideo}
          title="کلیک برای انتخاب یا تعویض ویدیو"
          className="group flex min-w-0 items-center gap-2 rounded-[var(--radius-control)] py-1 sm:pl-2.5 sm:pr-1 text-right hover:bg-[var(--bg-hover)]"
        >
          <span className="flex h-7 w-7 shrink-0 items-center justify-center rounded-[var(--radius-control)] bg-[var(--accent-soft)] text-[var(--accent-primary)]">
            <AudioLines className="h-3.5 w-3.5" aria-hidden="true" />
          </span>
          <span className="hidden sm:inline truncate max-w-[160px] md:max-w-[220px] text-[13px] font-semibold text-[var(--text-primary)] whitespace-nowrap">
            {fileName}
          </span>
        </button>

        {/* Center Zone: 3-Step Segmented Studio Control */}
        <nav
          aria-label="مراحل کار استودیو"
          className="flex items-center rounded-[var(--radius-pill)] border border-[var(--border-subtle)] bg-[var(--bg-subtle)] p-0.5"
        >
          {STEPS.map((step) => {
            const isActive = activeStep === step.id;
            return (
              <button
                key={step.id}
                type="button"
                aria-current={isActive ? 'step' : undefined}
                onClick={() => onSelectStep(step.id)}
                className={`whitespace-nowrap shrink-0 rounded-[var(--radius-pill)] px-2.5 sm:px-4 py-1 text-[11px] sm:text-[12px] font-medium transition-transform duration-[var(--motion-fast)] ease-[var(--ease-snappy)] active:scale-[0.98] ${
                  isActive
                    ? 'sonic-segment-active'
                    : 'text-[var(--text-secondary)] hover:text-[var(--text-primary)]'
                }`}
              >
                {step.label}
              </button>
            );
          })}
        </nav>

        {/* Left Zone (RTL): Palette Picker + Theme Toggle + Status Popover + Settings + Export CTA */}
        <div className="relative flex shrink-0 items-center gap-1.5 sm:gap-2">
          <PinkPalettePicker
            palette={pinkPalette}
            onChange={onChangePinkPalette}
            customAccentHex={customAccentHex}
            onChangeCustomAccentHex={onChangeCustomAccentHex}
            customUiPalettes={customUiPalettes}
            onAddCustomUiPalette={onAddCustomUiPalette}
            onDeleteCustomUiPalette={onDeleteCustomUiPalette}
          />
          <ThemeToggle preference={themePreference} onChange={onChangeTheme} />

          <button
            ref={statusTriggerRef}
            type="button"
            onClick={() => setPopoverOpen((prev) => !prev)}
            aria-expanded={popoverOpen}
            aria-label="وضعیت موتور محلی و حافظه"
            data-testid="system-status-pill"
            className="hidden sm:inline-flex h-8 items-center gap-1.5 whitespace-nowrap shrink-0 rounded-[var(--radius-pill)] border border-[var(--border-subtle)] bg-[var(--bg-subtle)] px-3 text-[12px] font-medium text-[var(--text-primary)] hover:bg-[var(--bg-hover)]"
          >
            {isBusy ? (
              <SonicPulseLoader size="sm" tone="peak" label="در حال اجرا" />
            ) : (
              <CheckCircle2
                className="h-3.5 w-3.5 shrink-0 text-[var(--sonic-mid)]"
                aria-hidden="true"
              />
            )}
            <span className="tabular-nums-fa">{statusText}</span>
          </button>

          <button
            type="button"
            onClick={onOpenSettings}
            aria-label="تنظیمات پیشرفته"
            className="inline-flex h-8 w-8 shrink-0 items-center justify-center rounded-[var(--radius-control)] border border-[var(--border-subtle)] bg-[var(--bg-subtle)] text-[var(--text-secondary)] hover:bg-[var(--bg-hover)] hover:text-[var(--text-primary)]"
          >
            <Settings className="h-3.5 w-3.5" aria-hidden="true" />
          </button>

          <button
            type="button"
            onClick={onOpenExport}
            className="sonic-btn-primary inline-flex h-8 items-center gap-1.5 whitespace-nowrap shrink-0 rounded-[var(--radius-pill)] px-3 sm:px-4 text-[11px] sm:text-[12px] font-medium"
          >
            <Download className="h-3.5 w-3.5" aria-hidden="true" />
            <span>خروجی</span>
          </button>

          <SystemStatusPopover
            open={popoverOpen}
            onClose={() => setPopoverOpen(false)}
            triggerRef={statusTriggerRef}
            preflight={preflight}
            isLoadingPreflight={isLoadingPreflight}
            onRefreshPreflight={onRefreshPreflight}
            pipelineConfig={pipelineConfig}
            onOpenSettings={onOpenSettings}
            onOpenSetupWizard={onOpenSetupWizard}
            onOpenDiagnostics={onOpenDiagnostics}
          />
        </div>
      </div>
    </header>
  );
};
