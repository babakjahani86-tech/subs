import React, { useMemo, useState } from 'react';
import { Check, Copy, RotateCcw, X } from 'lucide-react';
import type { LocalPreflightStatus, PipelineConfig } from '../types/subtitle';
import {
  analyzePipelineBudget,
  generatePipelinePython,
  generateSetupScript,
} from '../utils/vramBudget';

interface SettingsSheetProps {
  open: boolean;
  onClose: () => void;
  config: PipelineConfig;
  onChangeConfig: (patch: Partial<PipelineConfig>) => void;
  preflight: LocalPreflightStatus | null;
  onResetDemo: () => void;
}

export const SettingsSheet: React.FC<SettingsSheetProps> = ({
  open,
  onClose,
  config,
  onChangeConfig,
  preflight,
  onResetDemo,
}) => {
  const [activeTab, setActiveTab] = useState<'hardware' | 'watch-folder'>('hardware');
  const [copied, setCopied] = useState<string | null>(null);

  const budget = useMemo(() => analyzePipelineBudget(config), [config]);
  const setupCmd = useMemo(() => generateSetupScript(config), [config]);
  const pythonSnippet = useMemo(() => generatePipelinePython(config), [config]);

  if (!open) return null;

  const copyText = async (text: string, key: string) => {
    try {
      await navigator.clipboard.writeText(text);
      setCopied(key);
      setTimeout(() => setCopied(null), 1600);
    } catch {
      // ignore clipboard restrictions
    }
  };

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-labelledby="settings-sheet-title"
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 p-4"
      onClick={onClose}
    >
      <div
        onClick={(e) => e.stopPropagation()}
        className="liquid-glass-elevated w-full max-w-xl overflow-hidden rounded-[24px]"
      >
        {/* Header */}
        <div className="flex items-center justify-between border-b border-white/10 px-6 py-4">
          <h2 id="settings-sheet-title" className="text-[15px] font-medium text-[#F5F5F7]">
            تنظیمات پیشرفته استودیو
          </h2>
          <button
            type="button"
            onClick={onClose}
            aria-label="بستن تنظیمات"
            className="inline-flex h-8 w-8 items-center justify-center rounded-full bg-white/[0.06] text-[rgba(235,235,245,0.65)] transition-colors hover:bg-white/[0.12] hover:text-white"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        {/* Segmented Tabs */}
        <div className="px-6 pt-4">
          <div
            role="tablist"
            className="grid grid-cols-2 rounded-full bg-white/[0.06] p-1 text-[12px]"
          >
            <button
              type="button"
              role="tab"
              aria-selected={activeTab === 'hardware'}
              onClick={() => setActiveTab('hardware')}
              className={`rounded-full py-1.5 font-medium transition-all ${
                activeTab === 'hardware'
                  ? 'liquid-pill-active text-[#F5F5F7]'
                  : 'text-[rgba(235,235,245,0.58)] hover:text-[#F5F5F7]'
              }`}
            >
              پروفایل سخت‌افزار و حافظه
            </button>
            <button
              type="button"
              role="tab"
              aria-selected={activeTab === 'watch-folder'}
              onClick={() => setActiveTab('watch-folder')}
              className={`rounded-full py-1.5 font-medium transition-all ${
                activeTab === 'watch-folder'
                  ? 'liquid-pill-active text-[#F5F5F7]'
                  : 'text-[rgba(235,235,245,0.58)] hover:text-[#F5F5F7]'
              }`}
            >
              پوشه خودکار و راه‌اندازی محلی
            </button>
          </div>
        </div>

        {/* Body */}
        <div className="max-h-[70vh] overflow-y-auto px-6 py-5 space-y-5">
          {activeTab === 'hardware' ? (
            <>
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <span className="block text-[12px] text-[rgba(235,235,245,0.62)] mb-2">
                    کارت گرافیک هدف
                  </span>
                  <div className="grid grid-cols-2 gap-1.5 rounded-xl bg-white/[0.05] p-1 text-[11px]">
                    <button
                      type="button"
                      onClick={() => onChangeConfig({ gpuModel: 'rtx4050-6gb' })}
                      className={`rounded-lg py-1.5 font-mono-tabular transition-all ${
                        config.gpuModel === 'rtx4050-6gb'
                          ? 'bg-[#0A84FF] text-white'
                          : 'text-[rgba(235,235,245,0.62)] hover:text-white'
                      }`}
                    >
                      RTX 4050 · 6G
                    </button>
                    <button
                      type="button"
                      onClick={() => onChangeConfig({ gpuModel: 'rtx4060-8gb' })}
                      className={`rounded-lg py-1.5 font-mono-tabular transition-all ${
                        config.gpuModel === 'rtx4060-8gb'
                          ? 'bg-[#0A84FF] text-white'
                          : 'text-[rgba(235,235,245,0.62)] hover:text-white'
                      }`}
                    >
                      RTX 4060 · 8G
                    </button>
                  </div>
                </div>

                <div>
                  <span className="block text-[12px] text-[rgba(235,235,245,0.62)] mb-2">
                    حافظه رم سیستم
                  </span>
                  <div className="grid grid-cols-2 gap-1.5 rounded-xl bg-white/[0.05] p-1 text-[11px]">
                    {([16, 32] as const).map((ram) => (
                      <button
                        key={ram}
                        type="button"
                        dir="ltr"
                        onClick={() => onChangeConfig({ systemRamGb: ram })}
                        className={`rounded-lg py-1.5 font-mono-tabular transition-all ${
                          config.systemRamGb === ram
                            ? 'bg-[#0A84FF] text-white'
                            : 'text-[rgba(235,235,245,0.62)] hover:text-white'
                        }`}
                      >
                        {ram} GB
                      </button>
                    ))}
                  </div>
                </div>
              </div>

              <div>
                <div className="flex items-center justify-between text-[12px] mb-2">
                  <span className="text-[rgba(235,235,245,0.62)]">دقت مدل تشخیص گفتار فارسی</span>
                  <span dir="ltr" className="font-mono-tabular text-[11px] text-[rgba(235,235,245,0.5)]">
                    پیک VRAM: {budget.peakVramGb} GB
                  </span>
                </div>
                <select
                  aria-label="دقت مدل تشخیص گفتار"
                  value={config.whisperModel}
                  onChange={(e) =>
                    onChangeConfig({
                      whisperModel: e.target.value as PipelineConfig['whisperModel'],
                    })
                  }
                  className="w-full rounded-xl border border-white/12 bg-white/[0.05] px-3.5 py-2.5 text-[12px] text-[#F5F5F7] focus:border-[#0A84FF] focus:outline-none"
                >
                  <option value="large-v3-int8" className="bg-[#12151E]">
                    large-v3 (int8_float16) — پیشنهادی ۶ گیگابایت VRAM
                  </option>
                  <option value="large-v3-turbo-int8" className="bg-[#12151E]">
                    large-v3-turbo (int8_float16) — سریع‌تر
                  </option>
                  <option value="large-v3-fp16" className="bg-[#12151E]">
                    large-v3 (float16) — سنگین (نزدیک به مرز ۶ گیگابایت)
                  </option>
                </select>
              </div>

              <div>
                <div className="flex items-center justify-between text-[12px] mb-2">
                  <span className="text-[rgba(235,235,245,0.62)]">تعداد فریم هم‌زمان Remotion</span>
                  <span dir="ltr" className="font-mono-tabular text-[#F5F5F7]">
                    {config.remotionConcurrency}
                  </span>
                </div>
                <div className="grid grid-cols-5 gap-1.5 rounded-xl bg-white/[0.05] p-1 text-[11px]">
                  {([1, 2, 3, 4, 6] as const).map((val) => (
                    <button
                      key={val}
                      type="button"
                      dir="ltr"
                      onClick={() => onChangeConfig({ remotionConcurrency: val })}
                      className={`rounded-lg py-1.5 font-mono-tabular transition-all ${
                        config.remotionConcurrency === val
                          ? 'bg-[#0A84FF] text-white'
                          : 'text-[rgba(235,235,245,0.62)] hover:text-white'
                      }`}
                    >
                      {val}
                    </button>
                  ))}
                </div>
              </div>

              <div className="space-y-2.5 border-t border-white/10 pt-4 text-[12px]">
                <label className="flex items-center justify-between cursor-pointer">
                  <span className="text-[rgba(235,235,245,0.78)]">
                    تخلیه خودکار VRAM بین مراحل (ضد کرش ۶ گیگابایت)
                  </span>
                  <input
                    type="checkbox"
                    checked={config.sequentialVramCleanup}
                    onChange={(e) =>
                      onChangeConfig({ sequentialVramCleanup: e.target.checked })
                    }
                    className="h-4 w-4 accent-[#0A84FF]"
                  />
                </label>

                <label className="flex items-center justify-between cursor-pointer">
                  <span className="text-[rgba(235,235,245,0.78)]">
                    حذف سکوت خودکار (Silero VAD)
                  </span>
                  <input
                    type="checkbox"
                    checked={config.useSileroVad}
                    onChange={(e) => onChangeConfig({ useSileroVad: e.target.checked })}
                    className="h-4 w-4 accent-[#0A84FF]"
                  />
                </label>

                <label className="flex items-center justify-between cursor-pointer">
                  <span className="text-[rgba(235,235,245,0.78)]">
                    هم‌ترازی دقیق کلمه‌به‌کلمه فارسی (WhisperX)
                  </span>
                  <input
                    type="checkbox"
                    checked={config.useWhisperXAlign}
                    onChange={(e) => onChangeConfig({ useWhisperXAlign: e.target.checked })}
                    className="h-4 w-4 accent-[#0A84FF]"
                  />
                </label>
              </div>

              {budget.warnings.length > 0 && (
                <div className="rounded-2xl border border-[#FF9F0A]/30 bg-[#FF9F0A]/10 px-4 py-3 text-[11px] leading-relaxed text-[#FFD60A]">
                  {budget.warnings[0]}
                </div>
              )}

              <div className="flex items-center justify-between border-t border-white/10 pt-4">
                <button
                  type="button"
                  onClick={() => {
                    onResetDemo();
                    onClose();
                  }}
                  className="inline-flex items-center gap-1.5 text-[12px] text-[rgba(235,235,245,0.58)] transition-colors hover:text-white"
                >
                  <RotateCcw className="h-3.5 w-3.5" />
                  بازگشت به پروژه نمونه
                </button>
                <span dir="ltr" className="font-mono-tabular text-[11px] text-[rgba(235,235,245,0.4)]">
                  {preflight?.platform ?? 'local'}
                </span>
              </div>
            </>
          ) : (
            <div className="space-y-4">
              <div className="rounded-2xl border border-white/10 bg-white/[0.03] p-4 space-y-2">
                <div className="flex items-center justify-between">
                  <span className="text-[12px] font-medium text-[#F5F5F7]">
                    اجرای پوشه خودکار (Watch Folder)
                  </span>
                  <button
                    type="button"
                    onClick={() =>
                      copyText(
                        '.\\asr-engine\\.venv\\Scripts\\python.exe asr-engine\\watch_folder.py --auto-render --concurrency 2',
                        'watch'
                      )
                    }
                    className="inline-flex items-center gap-1 text-[11px] text-[#0A84FF] hover:underline"
                  >
                    {copied === 'watch' ? <Check className="h-3 w-3" /> : <Copy className="h-3 w-3" />}
                    {copied === 'watch' ? 'کپی شد' : 'کپی دستور'}
                  </button>
                </div>
                <p className="text-[11px] leading-relaxed text-[rgba(235,235,245,0.58)]">
                  هر ویدیویی که داخل پوشه <span dir="ltr" className="font-mono-tabular text-[#F5F5F7]">input/</span> قرار دهید به‌صورت خودکار زیرنویس و در <span dir="ltr" className="font-mono-tabular text-[#F5F5F7]">output/</span> رندر می‌شود.
                </p>
                <pre
                  dir="ltr"
                  className="font-mono-tabular overflow-x-auto rounded-xl bg-black/40 p-3 text-[11px] text-[rgba(235,235,245,0.78)]"
                >
                  .\asr-engine\.venv\Scripts\python.exe asr-engine\watch_folder.py --auto-render --concurrency {config.remotionConcurrency}
                </pre>
              </div>

              <div className="rounded-2xl border border-white/10 bg-white/[0.03] p-4 space-y-2">
                <div className="flex items-center justify-between">
                  <span className="text-[12px] font-medium text-[#F5F5F7]">
                    اسکریپت نصب ویندوز ۱۱ (CUDA 12.8)
                  </span>
                  <button
                    type="button"
                    onClick={() => copyText(setupCmd, 'setup')}
                    className="inline-flex items-center gap-1 text-[11px] text-[#0A84FF] hover:underline"
                  >
                    {copied === 'setup' ? <Check className="h-3 w-3" /> : <Copy className="h-3 w-3" />}
                    {copied === 'setup' ? 'کپی شد' : 'کپی اسکریپت'}
                  </button>
                </div>
                <pre
                  dir="ltr"
                  className="font-mono-tabular max-h-36 overflow-auto rounded-xl bg-black/40 p-3 text-[11px] leading-relaxed text-[rgba(235,235,245,0.72)]"
                >
                  {setupCmd}
                </pre>
              </div>

              <div className="flex items-center justify-between rounded-2xl border border-white/10 bg-white/[0.03] px-4 py-3">
                <span className="text-[12px] text-[rgba(235,235,245,0.72)]">
                  کد پایپ‌لاین پایتون سفارشی‌شده برای این پروفایل
                </span>
                <button
                  type="button"
                  onClick={() => copyText(pythonSnippet, 'py')}
                  className="inline-flex items-center gap-1 rounded-full bg-white/[0.08] px-3 py-1 text-[11px] text-[#F5F5F7] hover:bg-white/[0.14]"
                >
                  {copied === 'py' ? <Check className="h-3 w-3 text-[#30D158]" /> : <Copy className="h-3 w-3" />}
                  {copied === 'py' ? 'کپی شد' : 'کپی pipeline.py'}
                </button>
              </div>
            </div>
          )}
        </div>
      </div>
    </div>
  );
};
