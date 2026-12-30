import React, { useRef, useState } from 'react';
import { Download, Film, Settings } from 'lucide-react';
import type { LocalPreflightStatus, PipelineConfig } from '../types/subtitle';
import { SystemStatusPopover } from './SystemStatusPopover';

export type StudioStepId = 'video' | 'transcript' | 'style';

interface TopNavProps {
  activeStep: StudioStepId;
  onSelectStep: (step: StudioStepId) => void;
  fileName: string;
  onPickVideo: () => void;
  preflight: LocalPreflightStatus | null;
  isLoadingPreflight: boolean;
  onRefreshPreflight: () => void;
  pipelineConfig: PipelineConfig;
  isBusy: boolean;
  busyLabel?: string;
  onOpenSettings: () => void;
  onOpenSetupWizard: () => void;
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
  preflight,
  isLoadingPreflight,
  onRefreshPreflight,
  pipelineConfig,
  isBusy,
  busyLabel,
  onOpenSettings,
  onOpenSetupWizard,
  onOpenExport,
}) => {
  const [popoverOpen, setPopoverOpen] = useState(false);
  const statusTriggerRef = useRef<HTMLButtonElement | null>(null);

  const statusText = isBusy
    ? busyLabel || 'در حال پردازش'
    : preflight?.ffmpeg.available || preflight?.asrEngine.packagesReady
    ? 'آماده'
    : 'آماده';

  return (
    <header className="relative z-40 shrink-0">
      <div className="liquid-glass mx-auto flex h-[52px] w-full items-center justify-between gap-2 sm:gap-4 rounded-[20px] px-2.5 sm:px-4">
        {/* Right Zone (RTL): Minimal Brand Mark + Current Video File (click to swap) */}
        <button
          type="button"
          onClick={onPickVideo}
          title="کلیک برای انتخاب یا تعویض ویدیو"
          className="group flex min-w-0 items-center gap-2 rounded-full py-1 sm:pl-2.5 sm:pr-1 text-right transition-colors hover:bg-white/[0.06]"
        >
          <span className="flex h-7 w-7 shrink-0 items-center justify-center rounded-full bg-white/[0.1] text-[#F5F5F7] shadow-[inset_0_1px_0_rgba(255,255,255,0.25)]">
            <Film className="h-3.5 w-3.5" aria-hidden="true" />
          </span>
          <span className="hidden sm:inline truncate max-w-[160px] md:max-w-[220px] text-[13px] font-medium text-[#F5F5F7] whitespace-nowrap">
            {fileName}
          </span>
        </button>

        {/* Center Zone: Apple 3-Step Segmented Pill */}
        <nav
          aria-label="مراحل کار استودیو"
          className="flex items-center rounded-full bg-white/[0.05] p-0.5 sm:p-1 border border-white/[0.08]"
        >
          {STEPS.map((step) => {
            const isActive = activeStep === step.id;
            return (
              <button
                key={step.id}
                type="button"
                aria-current={isActive ? 'step' : undefined}
                onClick={() => onSelectStep(step.id)}
                className={`whitespace-nowrap shrink-0 rounded-full px-2.5 sm:px-4 py-1 text-[11px] sm:text-[12px] font-medium transition-all duration-200 ${
                  isActive
                    ? 'liquid-pill-active text-[#F5F5F7]'
                    : 'text-[rgba(235,235,245,0.58)] hover:text-[#F5F5F7]'
                }`}
              >
                {step.label}
              </button>
            );
          })}
        </nav>

        {/* Left Zone (RTL): Minimal System Status Pill + Settings Gear + Primary Accent Export */}
        <div className="relative flex shrink-0 items-center gap-1.5 sm:gap-2">
          <button
            ref={statusTriggerRef}
            type="button"
            onClick={() => setPopoverOpen((prev) => !prev)}
            aria-expanded={popoverOpen}
            aria-label="وضعیت موتور محلی و حافظه"
            data-testid="system-status-pill"
            className="hidden sm:inline-flex h-8 items-center gap-2 whitespace-nowrap shrink-0 rounded-full border border-white/[0.1] bg-white/[0.05] px-3 text-[12px] font-normal text-[rgba(235,235,245,0.8)] transition-colors hover:bg-white/[0.1]"
          >
            <span
              className={`h-2 w-2 rounded-full ${
                isBusy ? 'bg-[#0A84FF]' : 'bg-[#30D158]'
              }`}
              aria-hidden="true"
            />
            <span className="tabular-nums-fa">{statusText}</span>
          </button>

          <button
            type="button"
            onClick={onOpenSettings}
            aria-label="تنظیمات پیشرفته"
            className="inline-flex h-8 w-8 shrink-0 items-center justify-center rounded-full border border-white/[0.08] bg-white/[0.04] text-[rgba(235,235,245,0.68)] transition-colors hover:bg-white/[0.1] hover:text-[#F5F5F7]"
          >
            <Settings className="h-3.5 w-3.5" aria-hidden="true" />
          </button>

          <button
            type="button"
            onClick={onOpenExport}
            className="liquid-accent-btn inline-flex h-8 items-center gap-1.5 whitespace-nowrap shrink-0 rounded-full px-3 sm:px-4 text-[11px] sm:text-[12px] font-medium text-white transition-all active:scale-[0.98]"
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
          />
        </div>
      </div>
    </header>
  );
};
