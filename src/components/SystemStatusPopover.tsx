import React, { useEffect, useMemo, useRef } from 'react';
import { Activity, RefreshCw, ShieldCheck, SlidersHorizontal } from 'lucide-react';
import type { LocalPreflightStatus, PipelineConfig } from '../types/subtitle';
import { analyzePipelineBudget } from '../utils/vramBudget';
import { SonicPulseLoader } from './SonicPulseLoader';

interface SystemStatusPopoverProps {
  open: boolean;
  onClose: () => void;
  triggerRef?: React.RefObject<HTMLElement | null>;
  preflight: LocalPreflightStatus | null;
  isLoadingPreflight: boolean;
  onRefreshPreflight: () => void;
  pipelineConfig: PipelineConfig;
  onOpenSettings: () => void;
  onOpenSetupWizard: () => void;
  onOpenDiagnostics: () => void;
}

export const SystemStatusPopover: React.FC<SystemStatusPopoverProps> = ({
  open,
  onClose,
  triggerRef,
  preflight,
  isLoadingPreflight,
  onRefreshPreflight,
  pipelineConfig,
  onOpenSettings,
  onOpenSetupWizard,
  onOpenDiagnostics,
}) => {
  const ref = useRef<HTMLDivElement | null>(null);
  const budget = useMemo(() => analyzePipelineBudget(pipelineConfig), [pipelineConfig]);

  useEffect(() => {
    if (!open) return;
    const onPointerDown = (e: MouseEvent) => {
      const target = e.target as Node;
      if (ref.current?.contains(target)) return;
      if (triggerRef?.current?.contains(target)) return;
      onClose();
    };
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    document.addEventListener('mousedown', onPointerDown);
    document.addEventListener('keydown', onKey);
    return () => {
      document.removeEventListener('mousedown', onPointerDown);
      document.removeEventListener('keydown', onKey);
    };
  }, [open, onClose, triggerRef]);

  if (!open) return null;

  const vramRatio = Math.min(1, Math.max(0.04, budget.peakVramGb / Math.max(1, budget.vramLimitGb)));
  const ramRatio = Math.min(1, Math.max(0.04, budget.peakRamGb / Math.max(1, pipelineConfig.systemRamGb)));

  return (
    <div
      ref={ref}
      role="dialog"
      aria-label="وضعیت موتور محلی و بودجه حافظه"
      data-testid="system-status-popover"
      className="sonic-popover sonic-popover-in absolute left-0 top-[calc(100%+10px)] z-50 w-[332px] rounded-[var(--radius-panel)] p-4 text-right"
    >
      <div className="flex items-center justify-between border-b border-[var(--border-subtle)] pb-3">
        <div>
          <h3 className="text-[13px] font-semibold text-[var(--text-primary)]">وضعیت موتور محلی</h3>
          <p className="mt-0.5 text-[11px] text-[var(--text-secondary)]">
            {preflight?.gpu.available ? preflight.gpu.name : 'حالت سازگار سرور محلی'}
          </p>
        </div>
        <button
          type="button"
          onClick={onRefreshPreflight}
          disabled={isLoadingPreflight}
          aria-label="بررسی مجدد سیستم"
          className="inline-flex h-8 w-8 items-center justify-center rounded-[var(--radius-control)] border border-[var(--border-subtle)] bg-[var(--bg-subtle)] text-[var(--text-secondary)] hover:bg-[var(--bg-hover)] hover:text-[var(--text-primary)] disabled:opacity-45"
        >
          {isLoadingPreflight ? (
            <SonicPulseLoader size="sm" tone="accent" label="در حال بررسی سیستم" />
          ) : (
            <RefreshCw className="h-3.5 w-3.5" aria-hidden="true" />
          )}
        </button>
      </div>

      {/* VRAM & RAM Quiet Bars (GPU-only scaleX fill) */}
      <div className="mt-3.5 space-y-3">
        <div>
          <div className="flex items-center justify-between text-[11px]">
            <span className="text-[var(--text-secondary)]">سقف مصرف VRAM</span>
            <span dir="ltr" className="font-mono-tabular font-medium text-[var(--text-primary)]">
              {budget.peakVramGb} / {budget.vramLimitGb} GB
            </span>
          </div>
          <div
            dir="ltr"
            className="mt-1.5 h-1.5 w-full overflow-hidden rounded-[var(--radius-pill)] bg-[var(--bg-subtle)]"
          >
            <div
              className={`h-full w-full origin-left rounded-[var(--radius-pill)] transition-transform duration-[var(--motion-fast)] ease-[var(--ease-snappy)] ${
                budget.vramSafe ? 'bg-[var(--sonic-mid)]' : 'bg-[var(--status-err)]'
              }`}
              style={{ transform: `scaleX(${vramRatio})` }}
            />
          </div>
        </div>

        <div>
          <div className="flex items-center justify-between text-[11px]">
            <span className="text-[var(--text-secondary)]">تخمین رم سیستم</span>
            <span dir="ltr" className="font-mono-tabular font-medium text-[var(--text-primary)]">
              {budget.peakRamGb} / {pipelineConfig.systemRamGb} GB
            </span>
          </div>
          <div
            dir="ltr"
            className="mt-1.5 h-1.5 w-full overflow-hidden rounded-[var(--radius-pill)] bg-[var(--bg-subtle)]"
          >
            <div
              className={`h-full w-full origin-left rounded-[var(--radius-pill)] transition-transform duration-[var(--motion-fast)] ease-[var(--ease-snappy)] ${
                budget.ramSafe ? 'bg-[var(--accent-primary)]' : 'bg-[var(--status-warn)]'
              }`}
              style={{ transform: `scaleX(${ramRatio})` }}
            />
          </div>
        </div>
      </div>

      {/* Service Rows */}
      <div className="mt-4 space-y-2 border-t border-[var(--border-subtle)] pt-3 text-[11px]">
        <div className="flex items-center justify-between">
          <span className="text-[var(--text-secondary)]">موتور رندر FFmpeg</span>
          <span
            className={
              preflight?.ffmpeg.available
                ? 'font-medium text-[var(--status-ok)]'
                : 'text-[var(--text-muted)]'
            }
          >
            {preflight?.ffmpeg.available
              ? preflight.ffmpeg.hasNvenc && preflight.gpu.available
                ? 'NVENC + libass'
                : 'آماده (libass)'
              : 'در دسترس نیست'}
          </span>
        </div>

        <div className="flex items-center justify-between">
          <span className="text-[var(--text-secondary)]">استخراج گفتار (asr-engine)</span>
          <span
            className={
              preflight?.asrEngine.packagesReady
                ? 'font-medium text-[var(--status-ok)]'
                : 'text-[var(--text-secondary)]'
            }
          >
            {preflight?.asrEngine.packagesReady
              ? preflight.asrEngine.cudaReady
                ? 'آماده روی CUDA'
                : 'آماده روی CPU'
              : 'نیازمند راه‌اندازی محیط'}
          </span>
        </div>

        <div className="flex items-center justify-between">
          <span className="text-[var(--text-secondary)]">موتور موشن (Remotion)</span>
          <span
            className={
              preflight?.motionStudio.remotionInstalled
                ? 'font-medium text-[var(--status-ok)]'
                : 'text-[var(--text-secondary)]'
            }
          >
            {preflight?.motionStudio.remotionInstalled
              ? `آماده · هم‌زمانی ${pipelineConfig.remotionConcurrency}`
              : 'پیکربندی آماده'}
          </span>
        </div>
      </div>

      <div className="mt-4 space-y-2">
        <button
          type="button"
          data-testid="open-diagnostics-btn"
          onClick={() => {
            onClose();
            onOpenDiagnostics();
          }}
          className="sonic-btn-primary flex w-full items-center justify-center gap-1.5 rounded-[var(--radius-control)] py-2 text-[12px] font-medium"
        >
          <Activity className="h-3.5 w-3.5" aria-hidden="true" />
          تست کامل و گزارش سلامت (۱۲ مرحله)
        </button>

        <button
          type="button"
          data-testid="open-setup-wizard-btn"
          onClick={() => {
            onClose();
            onOpenSetupWizard();
          }}
          className="flex w-full items-center justify-center gap-1.5 rounded-[var(--radius-control)] border border-[var(--accent-border)] bg-[var(--accent-soft)] py-2 text-[12px] font-medium text-[var(--accent-primary)] hover:opacity-90"
        >
          <ShieldCheck className="h-3.5 w-3.5" aria-hidden="true" />
          جادوگر نصب و ۵ تست خودکار
        </button>

        <button
          type="button"
          onClick={() => {
            onClose();
            onOpenSettings();
          }}
          className="flex w-full items-center justify-center gap-1.5 rounded-[var(--radius-control)] border border-[var(--border-subtle)] bg-[var(--bg-subtle)] py-2 text-[12px] font-medium text-[var(--text-primary)] hover:bg-[var(--bg-hover)]"
        >
          <SlidersHorizontal className="h-3.5 w-3.5 text-[var(--text-secondary)]" aria-hidden="true" />
          تنظیمات پیشرفته و اسکریپت‌ها
        </button>
      </div>
    </div>
  );
};
