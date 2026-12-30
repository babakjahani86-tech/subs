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
      className="fixed inset-0 z-50 flex items-center justify-center bg-[var(--bg-scrim)] p-4"
      onClick={onClose}
    >
      <div
        onClick={(e) => e.stopPropagation()}
        className="sonic-surface sonic-animate-in w-full max-w-xl overflow-hidden rounded-[var(--radius-panel)] shadow-[var(--shadow-popover)]"
      >
        {/* Header */}
        <div className="flex items-center justify-between border-b border-[var(--border-subtle)] px-6 py-4">
          <h2 id="settings-sheet-title" className="text-[15px] font-semibold text-[var(--text-primary)]">
            تنظیمات پیشرفته استودیو
          </h2>
          <button
            type="button"
            onClick={onClose}
            aria-label="بستن تنظیمات"
            className="inline-flex h-8 w-8 items-center justify-center rounded-[var(--radius-control)] border border-[var(--border-subtle)] bg-[var(--bg-subtle)] text-[var(--text-secondary)] hover:bg-[var(--bg-hover)] hover:text-[var(--text-primary)]"
          >
            <X className="h-4 w-4" aria-hidden="true" />
          </button>
        </div>

        {/* Segmented Tabs */}
        <div className="px-6 pt-4">
          <div
            role="tablist"
            className="grid grid-cols-2 rounded-[var(--radius-pill)] border border-[var(--border-subtle)] bg-[var(--bg-subtle)] p-1 text-[12px]"
          >
            <button
              type="button"
              role="tab"
              aria-selected={activeTab === 'hardware'}
              onClick={() => setActiveTab('hardware')}
              className={`rounded-[var(--radius-pill)] py-1.5 font-medium transition-transform duration-[var(--motion-fast)] ease-[var(--ease-snappy)] ${
                activeTab === 'hardware'
                  ? 'sonic-segment-active'
                  : 'text-[var(--text-secondary)] hover:text-[var(--text-primary)]'
              }`}
            >
              پروفایل سخت‌افزار و حافظه
            </button>
            <button
              type="button"
              role="tab"
              aria-selected={activeTab === 'watch-folder'}
              onClick={() => setActiveTab('watch-folder')}
              className={`rounded-[var(--radius-pill)] py-1.5 font-medium transition-transform duration-[var(--motion-fast)] ease-[var(--ease-snappy)] ${
                activeTab === 'watch-folder'
                  ? 'sonic-segment-active'
                  : 'text-[var(--text-secondary)] hover:text-[var(--text-primary)]'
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
                  <span className="mb-2 block text-[12px] text-[var(--text-secondary)]">
                    کارت گرافیک هدف
                  </span>
                  <div className="grid grid-cols-2 gap-1 rounded-[var(--radius-card)] border border-[var(--border-subtle)] bg-[var(--bg-subtle)] p-1 text-[11px]">
                    <button
                      type="button"
                      onClick={() => onChangeConfig({ gpuModel: 'rtx4050-6gb' })}
                      className={`rounded-[var(--radius-control)] py-1.5 font-mono-tabular font-medium ${
                        config.gpuModel === 'rtx4050-6gb'
                          ? 'bg-[var(--accent-primary)] text-[var(--text-on-accent)]'
                          : 'text-[var(--text-secondary)] hover:text-[var(--text-primary)]'
                      }`}
                    >
                      RTX 4050 · 6G
                    </button>
                    <button
                      type="button"
                      onClick={() => onChangeConfig({ gpuModel: 'rtx4060-8gb' })}
                      className={`rounded-[var(--radius-control)] py-1.5 font-mono-tabular font-medium ${
                        config.gpuModel === 'rtx4060-8gb'
                          ? 'bg-[var(--accent-primary)] text-[var(--text-on-accent)]'
                          : 'text-[var(--text-secondary)] hover:text-[var(--text-primary)]'
                      }`}
                    >
                      RTX 4060 · 8G
                    </button>
                  </div>
                </div>

                <div>
                  <span className="mb-2 block text-[12px] text-[var(--text-secondary)]">
                    حافظه رم سیستم
                  </span>
                  <div className="grid grid-cols-2 gap-1 rounded-[var(--radius-card)] border border-[var(--border-subtle)] bg-[var(--bg-subtle)] p-1 text-[11px]">
                    {([16, 32] as const).map((ram) => (
                      <button
                        key={ram}
                        type="button"
                        dir="ltr"
                        onClick={() => onChangeConfig({ systemRamGb: ram })}
                        className={`rounded-[var(--radius-control)] py-1.5 font-mono-tabular font-medium ${
                          config.systemRamGb === ram
                            ? 'bg-[var(--accent-primary)] text-[var(--text-on-accent)]'
                            : 'text-[var(--text-secondary)] hover:text-[var(--text-primary)]'
                        }`}
                      >
                        {ram} GB
                      </button>
                    ))}
                  </div>
                </div>
              </div>

              <div>
                <div className="mb-2 flex items-center justify-between text-[12px]">
                  <span className="text-[var(--text-secondary)]">دقت مدل تشخیص گفتار فارسی</span>
                  <span dir="ltr" className="font-mono-tabular text-[11px] text-[var(--text-muted)]">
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
                  className="w-full rounded-[var(--radius-control)] border border-[var(--border-strong)] bg-[var(--bg-subtle)] px-3.5 py-2.5 text-[12px] text-[var(--text-primary)]"
                >
                  <option value="large-v3-int8" className="bg-[var(--bg-surface)] text-[var(--text-primary)]">
                    large-v3 (int8_float16) — پیشنهادی ۶ گیگابایت VRAM
                  </option>
                  <option value="large-v3-turbo-int8" className="bg-[var(--bg-surface)] text-[var(--text-primary)]">
                    large-v3-turbo (int8_float16) — سریع‌تر
                  </option>
                  <option value="large-v3-fp16" className="bg-[var(--bg-surface)] text-[var(--text-primary)]">
                    large-v3 (float16) — سنگین (نزدیک به مرز ۶ گیگابایت)
                  </option>
                </select>
              </div>

              <div>
                <div className="mb-2 flex items-center justify-between text-[12px]">
                  <span className="text-[var(--text-secondary)]">تعداد فریم هم‌زمان Remotion</span>
                  <span dir="ltr" className="font-mono-tabular font-medium text-[var(--text-primary)]">
                    {config.remotionConcurrency}
                  </span>
                </div>
                <div className="grid grid-cols-5 gap-1 rounded-[var(--radius-card)] border border-[var(--border-subtle)] bg-[var(--bg-subtle)] p-1 text-[11px]">
                  {([1, 2, 3, 4, 6] as const).map((val) => (
                    <button
                      key={val}
                      type="button"
                      dir="ltr"
                      onClick={() => onChangeConfig({ remotionConcurrency: val })}
                      className={`rounded-[var(--radius-control)] py-1.5 font-mono-tabular font-medium ${
                        config.remotionConcurrency === val
                          ? 'bg-[var(--accent-primary)] text-[var(--text-on-accent)]'
                          : 'text-[var(--text-secondary)] hover:text-[var(--text-primary)]'
                      }`}
                    >
                      {val}
                    </button>
                  ))}
                </div>
              </div>

              <div className="space-y-2.5 border-t border-[var(--border-subtle)] pt-4 text-[12px]">
                <label className="flex cursor-pointer items-center justify-between">
                  <span className="text-[var(--text-primary)]">
                    تخلیه خودکار VRAM بین مراحل (ضد کرش ۶ گیگابایت)
                  </span>
                  <input
                    type="checkbox"
                    checked={config.sequentialVramCleanup}
                    onChange={(e) =>
                      onChangeConfig({ sequentialVramCleanup: e.target.checked })
                    }
                    className="h-4 w-4 accent-[var(--accent-primary)]"
                  />
                </label>

                <label className="flex cursor-pointer items-center justify-between">
                  <span className="text-[var(--text-primary)]">
                    حذف سکوت خودکار (Silero VAD)
                  </span>
                  <input
                    type="checkbox"
                    checked={config.useSileroVad}
                    onChange={(e) => onChangeConfig({ useSileroVad: e.target.checked })}
                    className="h-4 w-4 accent-[var(--accent-primary)]"
                  />
                </label>

                <label className="flex cursor-pointer items-center justify-between">
                  <span className="text-[var(--text-primary)]">
                    هم‌ترازی دقیق کلمه‌به‌کلمه فارسی (WhisperX)
                  </span>
                  <input
                    type="checkbox"
                    checked={config.useWhisperXAlign}
                    onChange={(e) => onChangeConfig({ useWhisperXAlign: e.target.checked })}
                    className="h-4 w-4 accent-[var(--accent-primary)]"
                  />
                </label>
              </div>

              {budget.warnings.length > 0 && (
                <div className="rounded-[var(--radius-card)] border border-[var(--status-warn-border)] bg-[var(--status-warn-soft)] px-4 py-3 text-[11px] leading-relaxed text-[var(--status-warn)]">
                  {budget.warnings[0]}
                </div>
              )}

              <div className="flex items-center justify-between border-t border-[var(--border-subtle)] pt-4">
                <button
                  type="button"
                  onClick={() => {
                    onResetDemo();
                    onClose();
                  }}
                  className="inline-flex items-center gap-1.5 text-[12px] font-medium text-[var(--text-secondary)] hover:text-[var(--text-primary)]"
                >
                  <RotateCcw className="h-3.5 w-3.5" aria-hidden="true" />
                  شروع پروژه جدید (پاک‌سازی)
                </button>
                <span dir="ltr" className="font-mono-tabular text-[11px] text-[var(--text-muted)]">
                  {preflight?.platform ?? 'local'}
                </span>
              </div>
            </>
          ) : (
            <div className="space-y-4">
              <div className="space-y-2 rounded-[var(--radius-card)] border border-[var(--border-subtle)] bg-[var(--bg-subtle)] p-4">
                <div className="flex items-center justify-between">
                  <span className="text-[12px] font-semibold text-[var(--text-primary)]">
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
                    className="inline-flex items-center gap-1 text-[11px] font-medium text-[var(--accent-primary)] hover:underline"
                  >
                    {copied === 'watch' ? <Check className="h-3 w-3" /> : <Copy className="h-3 w-3" />}
                    {copied === 'watch' ? 'کپی شد' : 'کپی دستور'}
                  </button>
                </div>
                <p className="text-[11px] leading-relaxed text-[var(--text-secondary)]">
                  هر ویدیویی که داخل پوشه <span dir="ltr" className="font-mono-tabular font-medium text-[var(--text-primary)]">input/</span> قرار دهید به‌صورت خودکار زیرنویس و در <span dir="ltr" className="font-mono-tabular font-medium text-[var(--text-primary)]">output/</span> رندر می‌شود.
                </p>
                <pre
                  dir="ltr"
                  className="font-mono-tabular overflow-x-auto rounded-[var(--radius-control)] border border-[var(--border-subtle)] bg-[var(--bg-code)] p-3 text-[11px] text-[var(--text-primary)]"
                >
                  .\asr-engine\.venv\Scripts\python.exe asr-engine\watch_folder.py --auto-render --concurrency {config.remotionConcurrency}
                </pre>
              </div>

              <div className="space-y-2 rounded-[var(--radius-card)] border border-[var(--border-subtle)] bg-[var(--bg-subtle)] p-4">
                <div className="flex items-center justify-between">
                  <span className="text-[12px] font-semibold text-[var(--text-primary)]">
                    اسکریپت نصب ویندوز ۱۱ (CUDA 12.8)
                  </span>
                  <button
                    type="button"
                    onClick={() => copyText(setupCmd, 'setup')}
                    className="inline-flex items-center gap-1 text-[11px] font-medium text-[var(--accent-primary)] hover:underline"
                  >
                    {copied === 'setup' ? <Check className="h-3 w-3" /> : <Copy className="h-3 w-3" />}
                    {copied === 'setup' ? 'کپی شد' : 'کپی اسکریپت'}
                  </button>
                </div>
                <pre
                  dir="ltr"
                  className="font-mono-tabular max-h-36 overflow-auto rounded-[var(--radius-control)] border border-[var(--border-subtle)] bg-[var(--bg-code)] p-3 text-[11px] leading-relaxed text-[var(--text-secondary)]"
                >
                  {setupCmd}
                </pre>
              </div>

              <div className="flex items-center justify-between rounded-[var(--radius-card)] border border-[var(--border-subtle)] bg-[var(--bg-subtle)] px-4 py-3">
                <span className="text-[12px] text-[var(--text-primary)]">
                  کد پایپ‌لاین پایتون سفارشی‌شده برای این پروفایل
                </span>
                <button
                  type="button"
                  onClick={() => copyText(pythonSnippet, 'py')}
                  className="inline-flex items-center gap-1 rounded-[var(--radius-pill)] border border-[var(--border-strong)] bg-[var(--bg-surface)] px-3 py-1 text-[11px] font-medium text-[var(--text-primary)] hover:bg-[var(--bg-hover)]"
                >
                  {copied === 'py' ? (
                    <Check className="h-3 w-3 text-[var(--status-ok)]" />
                  ) : (
                    <Copy className="h-3 w-3" />
                  )}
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
