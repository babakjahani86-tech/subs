import React, { useEffect, useMemo, useRef } from 'react';
import { RefreshCw, ShieldCheck, SlidersHorizontal } from 'lucide-react';
import type { LocalPreflightStatus, PipelineConfig } from '../types/subtitle';
import { analyzePipelineBudget } from '../utils/vramBudget';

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

  const vramPct = Math.min(100, Math.round((budget.peakVramGb / budget.vramLimitGb) * 100));
  const ramPct = Math.min(100, Math.round((budget.peakRamGb / pipelineConfig.systemRamGb) * 100));

  return (
    <div
      ref={ref}
      role="dialog"
      aria-label="وضعیت موتور محلی و بودجه حافظه"
      data-testid="system-status-popover"
      className="liquid-glass-elevated absolute left-0 top-[calc(100%+10px)] z-50 w-[330px] rounded-[20px] p-4 text-right"
    >
      <div className="flex items-center justify-between pb-3 border-b border-white/10">
        <div>
          <h3 className="text-[13px] font-medium text-[#F5F5F7]">وضعیت موتور محلی</h3>
          <p className="text-[11px] text-[rgba(235,235,245,0.48)] mt-0.5">
            {preflight?.gpu.available ? preflight.gpu.name : 'حالت سازگار سرور محلی'}
          </p>
        </div>
        <button
          type="button"
          onClick={onRefreshPreflight}
          disabled={isLoadingPreflight}
          aria-label="بررسی مجدد سیستم"
          className="inline-flex h-8 w-8 items-center justify-center rounded-full bg-white/[0.06] text-[rgba(235,235,245,0.7)] transition-colors hover:bg-white/[0.12] hover:text-white disabled:opacity-40"
        >
          <RefreshCw className={`h-3.5 w-3.5 ${isLoadingPreflight ? 'animate-spin' : ''}`} />
        </button>
      </div>

      {/* VRAM & RAM Quiet Bars */}
      <div className="mt-3.5 space-y-3">
        <div>
          <div className="flex items-center justify-between text-[11px]">
            <span className="text-[rgba(235,235,245,0.62)]">سقف مصرف VRAM</span>
            <span dir="ltr" className="font-mono-tabular text-[#F5F5F7]">
              {budget.peakVramGb} / {budget.vramLimitGb} GB
            </span>
          </div>
          <div className="mt-1.5 h-1.5 w-full overflow-hidden rounded-full bg-white/10">
            <div
              className={`h-full rounded-full transition-all ${
                budget.vramSafe ? 'bg-[#30D158]' : 'bg-[#FF453A]'
              }`}
              style={{ width: `${vramPct}%` }}
            />
          </div>
        </div>

        <div>
          <div className="flex items-center justify-between text-[11px]">
            <span className="text-[rgba(235,235,245,0.62)]">تخمین رم سیستم</span>
            <span dir="ltr" className="font-mono-tabular text-[#F5F5F7]">
              {budget.peakRamGb} / {pipelineConfig.systemRamGb} GB
            </span>
          </div>
          <div className="mt-1.5 h-1.5 w-full overflow-hidden rounded-full bg-white/10">
            <div
              className={`h-full rounded-full transition-all ${
                budget.ramSafe ? 'bg-[#0A84FF]' : 'bg-[#FF9F0A]'
              }`}
              style={{ width: `${ramPct}%` }}
            />
          </div>
        </div>
      </div>

      {/* Clean Service Rows (Progressive Disclosure) */}
      <div className="mt-4 space-y-2 border-t border-white/10 pt-3 text-[11px]">
        <div className="flex items-center justify-between">
          <span className="text-[rgba(235,235,245,0.55)]">موتور رندر FFmpeg</span>
          <span className={preflight?.ffmpeg.available ? 'text-[#30D158]' : 'text-[rgba(235,235,245,0.45)]'}>
            {preflight?.ffmpeg.available
              ? preflight.ffmpeg.hasNvenc && preflight.gpu.available
                ? 'NVENC + libass'
                : 'آماده (libass)'
              : 'در دسترس نیست'}
          </span>
        </div>

        <div className="flex items-center justify-between">
          <span className="text-[rgba(235,235,245,0.55)]">استخراج گفتار (asr-engine)</span>
          <span
            className={
              preflight?.asrEngine.packagesReady
                ? 'text-[#30D158]'
                : 'text-[rgba(235,235,245,0.58)]'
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
          <span className="text-[rgba(235,235,245,0.55)]">موتور موشن (Remotion)</span>
          <span
            className={
              preflight?.motionStudio.remotionInstalled
                ? 'text-[#30D158]'
                : 'text-[rgba(235,235,245,0.58)]'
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
          data-testid="open-setup-wizard-btn"
          onClick={() => {
            onClose();
            onOpenSetupWizard();
          }}
          className="flex w-full items-center justify-center gap-1.5 rounded-xl bg-[#0A84FF]/18 border border-[#0A84FF]/30 py-2 text-[12px] font-medium text-[#F5F5F7] transition-colors hover:bg-[#0A84FF]/28"
        >
          <ShieldCheck className="h-3.5 w-3.5 text-[#0A84FF]" />
          جادوگر نصب و ۵ تست خودکار
        </button>

        <button
          type="button"
          onClick={() => {
            onClose();
            onOpenSettings();
          }}
          className="flex w-full items-center justify-center gap-1.5 rounded-xl bg-white/[0.07] py-2 text-[12px] font-medium text-[#F5F5F7] transition-colors hover:bg-white/[0.12]"
        >
          <SlidersHorizontal className="h-3.5 w-3.5 opacity-75" />
          تنظیمات پیشرفته و اسکریپت‌ها
        </button>
      </div>
    </div>
  );
};
