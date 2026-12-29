import React, { useMemo, useState } from 'react';
import {
  AlertTriangle,
  Check,
  CheckCircle2,
  Copy,
  Cpu,
  Download,
  RefreshCw,
  Terminal,
} from 'lucide-react';
import type { LocalPreflightStatus, PipelineConfig } from '../types/subtitle';
import {
  analyzePipelineBudget,
  generateAgentSkills,
  generatePipelinePython,
  generateRemotionComponent,
  generateSetupScript,
} from '../utils/vramBudget';

interface LocalPipelineViewProps {
  config: PipelineConfig;
  onChangeConfig: (patch: Partial<PipelineConfig>) => void;
  preflight: LocalPreflightStatus | null;
  onRefreshPreflight: () => void;
  isLoadingPreflight: boolean;
}

type CodeTabId = 'pipeline' | 'remotion' | 'setup' | 'skills';

function downloadCode(filename: string, content: string) {
  const blob = new Blob([content], { type: 'text/plain;charset=utf-8' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  a.click();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

export const LocalPipelineView: React.FC<LocalPipelineViewProps> = ({
  config,
  onChangeConfig,
  preflight,
  onRefreshPreflight,
  isLoadingPreflight,
}) => {
  const [codeTab, setCodeTab] = useState<CodeTabId>('pipeline');
  const [copied, setCopied] = useState(false);

  const diagnostics = useMemo(() => analyzePipelineBudget(config), [config]);

  const generatedFiles = useMemo(
    () => ({
      pipeline: {
        filename: 'pipeline.py',
        label: 'asr-engine/pipeline.py',
        code: generatePipelinePython(config),
      },
      remotion: {
        filename: 'PersianCaption.tsx',
        label: 'motion-studio/PersianCaption.tsx',
        code: generateRemotionComponent(config),
      },
      setup: {
        filename: 'setup-g614ju.ps1',
        label: 'setup-g614ju.ps1 (CUDA 12.8)',
        code: generateSetupScript(config),
      },
      skills: {
        filename: 'claude-skills-g614ju.md',
        label: '3 اسکیل اختصاصی (.claude/skills)',
        code: generateAgentSkills(config),
      },
    }),
    [config]
  );

  const currentFile = generatedFiles[codeTab];

  const vramPct = Math.min(100, Math.round((diagnostics.peakVramGb / diagnostics.vramLimitGb) * 100));
  const ramPct = Math.min(100, Math.round((diagnostics.peakRamGb / config.systemRamGb) * 100));

  const handleCopyCode = async () => {
    try {
      await navigator.clipboard.writeText(currentFile.code);
      setCopied(true);
      setTimeout(() => setCopied(false), 1800);
    } catch {
      // Clipboard may be restricted in headless mode
    }
  };

  return (
    <main className="mx-auto max-w-[1440px] px-4 py-6 sm:px-6 space-y-6">
      {/* Header Intro */}
      <div className="flex flex-wrap items-end justify-between gap-4 border-b border-slate-800/90 pb-5">
        <div>
          <h1 className="text-xl font-extrabold text-slate-50">
            پیکربندی پایپ‌لاین لوکال ASUS ROG Strix G16
          </h1>
          <p className="mt-1.5 max-w-3xl text-sm leading-relaxed text-slate-400">
            شبیه‌ساز دقیق بودجه VRAM و رم سیستم برای مدل‌های{' '}
            <span dir="ltr" className="font-mono-tabular text-slate-200">
              G614JU (RTX 4050 6GB)
            </span>{' '}
            و{' '}
            <span dir="ltr" className="font-mono-tabular text-slate-200">
              G614JV (RTX 4060 8GB)
            </span>{' '}
            همراه با تولید خودکار اسکریپت‌های آماده اجرا.
          </p>
        </div>

        <div className="flex items-center gap-3 text-xs">
          {diagnostics.vramSafe && diagnostics.ramSafe ? (
            <span className="inline-flex items-center gap-1.5 font-semibold text-emerald-400">
              <CheckCircle2 className="h-4 w-4" aria-hidden="true" />
              پروفایل امن برای اجرای پایدار لوکال
            </span>
          ) : (
            <span className="inline-flex items-center gap-1.5 font-semibold text-red-400">
              <AlertTriangle className="h-4 w-4" aria-hidden="true" />
              ریسک کمبود حافظه شناسایی شد
            </span>
          )}
        </div>
      </div>

      {/* Live Host Hardware & Repository Structure Preflight */}
      <section
        aria-label="وضعیت واقعی سخت‌افزار و سرویس‌های لوکال مخزن"
        className="rounded-xl border border-slate-800/90 bg-[#0F141E] p-5 space-y-4"
      >
        <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-800/80 pb-3">
          <div>
            <h2 className="text-sm font-bold text-slate-100">
              تست زنده سخت‌افزار میزبان و ساختار مخزن (Preflight)
            </h2>
            <p className="mt-0.5 text-xs text-slate-400">
              بررسی مستقیم از سرور Express روی سرویس‌های واقعی{' '}
              <span dir="ltr" className="font-mono-tabular text-slate-300">
                asr-engine/
              </span>
              ،{' '}
              <span dir="ltr" className="font-mono-tabular text-slate-300">
                motion-studio/
              </span>
              ،{' '}
              <span dir="ltr" className="font-mono-tabular text-slate-300">
                .claude/skills/
              </span>{' '}
              و{' '}
              <span dir="ltr" className="font-mono-tabular text-slate-300">
                FFmpeg
              </span>
            </p>
          </div>

          <button
            type="button"
            disabled={isLoadingPreflight}
            onClick={onRefreshPreflight}
            className="inline-flex items-center gap-1.5 whitespace-nowrap rounded-lg border border-slate-700 bg-[#151D2B] px-3 py-1.5 text-xs font-medium text-slate-200 transition-colors hover:bg-slate-800 disabled:opacity-50"
          >
            <RefreshCw
              className={`h-3.5 w-3.5 ${isLoadingPreflight ? 'animate-spin' : ''}`}
              aria-hidden="true"
            />
            بررسی مجدد محیط
          </button>
        </div>

        {preflight ? (
          <div
            data-testid="preflight-status-grid"
            className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-3 text-xs"
          >
            <div className="rounded-lg border border-slate-800 bg-[#0B0E14] p-3.5 space-y-1">
              <div className="flex items-center justify-between">
                <span className="font-semibold text-slate-200">GPU &amp; CUDA</span>
                <span className={preflight.gpu.available ? 'text-emerald-400 font-semibold' : 'text-amber-300 font-semibold'}>
                  {preflight.gpu.available ? 'متصل' : 'محیط بدون GPU'}
                </span>
              </div>
              <p
                dir={preflight.gpu.available ? 'ltr' : 'rtl'}
                className={
                  preflight.gpu.available
                    ? 'font-mono-tabular text-right text-[11px] text-slate-400 truncate'
                    : 'text-[11px] text-slate-400'
                }
              >
                {preflight.gpu.name}
                {preflight.cuda.available ? ` · CUDA ${preflight.cuda.version}` : ''}
              </p>
            </div>

            <div className="rounded-lg border border-slate-800 bg-[#0B0E14] p-3.5 space-y-1">
              <div className="flex items-center justify-between">
                <span className="font-semibold text-slate-200">FFmpeg (NVENC / libass)</span>
                <span className={preflight.ffmpeg.available && preflight.ffmpeg.hasLibass ? 'text-emerald-400 font-semibold' : 'text-red-400 font-semibold'}>
                  {preflight.ffmpeg.available ? (preflight.ffmpeg.hasNvenc ? 'NVENC + libass' : 'libass آماده') : 'نصب نیست'}
                </span>
              </div>
              <p dir="ltr" className="font-mono-tabular text-right text-[11px] text-slate-400 truncate">
                {preflight.ffmpeg.available ? `v${preflight.ffmpeg.version}` : 'ffmpeg not found'}
              </p>
            </div>

            <div className="rounded-lg border border-slate-800 bg-[#0B0E14] p-3.5 space-y-1">
              <div className="flex items-center justify-between">
                <span className="font-semibold text-slate-200">موتور پایتون asr-engine/</span>
                <span className={preflight.asrEngine.packagesReady ? 'text-emerald-400 font-semibold' : 'text-amber-300 font-semibold'}>
                  {preflight.asrEngine.packagesReady ? 'آماده اجرا' : 'کد موجود · نیازمند venv'}
                </span>
              </div>
              <p className="text-[11px] text-slate-400 truncate">{preflight.asrEngine.detail}</p>
            </div>

            <div className="rounded-lg border border-slate-800 bg-[#0B0E14] p-3.5 space-y-1">
              <div className="flex items-center justify-between">
                <span className="font-semibold text-slate-200">سرویس motion-studio/</span>
                <span className={preflight.motionStudio.remotionInstalled ? 'text-emerald-400 font-semibold' : 'text-amber-300 font-semibold'}>
                  {preflight.motionStudio.remotionInstalled ? 'Remotion نصب‌شده' : 'پیکربندی موجود'}
                </span>
              </div>
              <p className="text-[11px] text-slate-400">
                remotion.config.ts · پیشنهاد concurrency={preflight.motionStudio.recommendedConcurrency}
              </p>
            </div>

            <div className="rounded-lg border border-slate-800 bg-[#0B0E14] p-3.5 space-y-1">
              <div className="flex items-center justify-between">
                <span className="font-semibold text-slate-200">اسکیل‌های .claude/skills</span>
                <span className={preflight.agentSkills.count >= 3 ? 'text-emerald-400 font-semibold' : 'text-amber-300 font-semibold'}>
                  {preflight.agentSkills.count} اسکیل فعال
                </span>
              </div>
              <p dir="ltr" className="font-mono-tabular text-right text-[11px] leading-relaxed text-slate-400">
                {preflight.agentSkills.names.join(' · ')}
              </p>
            </div>

            <div className="rounded-lg border border-slate-800 bg-[#0B0E14] p-3.5 space-y-1">
              <div className="flex items-center justify-between">
                <span className="font-semibold text-slate-200">سیستم میزبان و رم</span>
                <span dir="ltr" className="font-mono-tabular text-slate-200 font-semibold">
                  {preflight.systemRamGb} GB RAM
                </span>
              </div>
              <p dir="ltr" className="font-mono-tabular text-right text-[11px] text-slate-400 truncate">
                {preflight.platform} · scripts/check-env.ps1
              </p>
            </div>
          </div>
        ) : (
          <p className="text-xs text-slate-500">در حال خواندن وضعیت سخت‌افزار از سرور لوکال...</p>
        )}
      </section>

      {/* Top Grid: Hardware Controls + Real-Time Budget Diagnostics */}
      <div className="grid grid-cols-1 gap-6 lg:grid-cols-12">
        {/* Left: Controls */}
        <section
          aria-label="تنظیمات سخت‌افزار و مراحل پایپ‌لاین"
          className="rounded-xl border border-slate-800/90 bg-[#0F141E] p-5 lg:col-span-5 space-y-5"
        >
          <div className="flex items-center gap-2 border-b border-slate-800/80 pb-3">
            <Cpu className="h-4 w-4 text-amber-400" aria-hidden="true" />
            <h2 className="text-sm font-bold text-slate-100">مشخصات دستگاه و تنظیمات اجرا</h2>
          </div>

          {/* GPU Selector */}
          <div>
            <span className="mb-2 block text-xs font-semibold text-slate-300">
              مدل کارت گرافیک لپ‌تاپ
            </span>
            <div className="grid grid-cols-2 gap-2">
              <button
                type="button"
                aria-pressed={config.gpuModel === 'rtx4050-6gb'}
                onClick={() => onChangeConfig({ gpuModel: 'rtx4050-6gb' })}
                className={`rounded-lg border px-3 py-2 text-xs font-semibold transition-colors ${
                  config.gpuModel === 'rtx4050-6gb'
                    ? 'border-amber-400/70 bg-amber-400/10 text-amber-200'
                    : 'border-slate-800 bg-[#141A26] text-slate-300 hover:border-slate-700'
                }`}
              >
                G614JU · RTX 4050 (6GB)
              </button>
              <button
                type="button"
                aria-pressed={config.gpuModel === 'rtx4060-8gb'}
                onClick={() => onChangeConfig({ gpuModel: 'rtx4060-8gb' })}
                className={`rounded-lg border px-3 py-2 text-xs font-semibold transition-colors ${
                  config.gpuModel === 'rtx4060-8gb'
                    ? 'border-amber-400/70 bg-amber-400/10 text-amber-200'
                    : 'border-slate-800 bg-[#141A26] text-slate-300 hover:border-slate-700'
                }`}
              >
                G614JV · RTX 4060 (8GB)
              </button>
            </div>
          </div>

          {/* RAM Selector */}
          <div className="grid grid-cols-2 gap-3">
            <div>
              <span className="mb-2 block text-xs font-semibold text-slate-300">رم سیستم</span>
              <div className="grid grid-cols-2 gap-1.5">
                {([16, 32] as const).map((ram) => (
                    <button
                      key={ram}
                      type="button"
                      dir="ltr"
                      aria-pressed={config.systemRamGb === ram}
                      onClick={() => onChangeConfig({ systemRamGb: ram })}
                      className={`font-mono-tabular rounded-lg border py-1.5 text-xs font-semibold transition-colors ${
                        config.systemRamGb === ram
                          ? 'border-amber-400/70 bg-amber-400/10 text-amber-200'
                          : 'border-slate-800 bg-[#141A26] text-slate-300'
                      }`}
                    >
                      {ram} GB
                    </button>
                ))}
              </div>
            </div>

            <div>
              <label
                htmlFor="whisper-model-select"
                className="mb-2 block text-xs font-semibold text-slate-300"
              >
                کوانتایز faster-whisper
              </label>
              <select
                id="whisper-model-select"
                dir="ltr"
                value={config.whisperModel}
                onChange={(e) =>
                  onChangeConfig({
                    whisperModel: e.target.value as PipelineConfig['whisperModel'],
                  })
                }
                className="w-full rounded-lg border border-slate-800 bg-[#141A26] px-2.5 py-1.5 text-xs text-slate-100 focus:border-amber-400 focus:outline-none"
              >
                <option value="large-v3-int8">large-v3 (int8_float16)</option>
                <option value="large-v3-turbo-int8">large-v3-turbo (int8)</option>
                <option value="large-v3-fp16">large-v3 (float16)</option>
              </select>
            </div>
          </div>

          {/* Pipeline Toggles */}
          <div className="space-y-2.5 border-t border-slate-800/80 pt-4 text-xs">
            <label className="flex cursor-pointer items-center justify-between gap-3">
              <span className="text-slate-200">
                تخلیه اجباری VRAM بین مراحل (
                <span dir="ltr" className="font-mono-tabular text-slate-400">
                  empty_cache
                </span>
                )
              </span>
              <input
                type="checkbox"
                checked={config.sequentialVramCleanup}
                onChange={(e) =>
                  onChangeConfig({ sequentialVramCleanup: e.target.checked })
                }
                className="h-4 w-4 accent-amber-400"
              />
            </label>

            <label className="flex cursor-pointer items-center justify-between gap-3">
              <span className="text-slate-200">فیلتر سکوت Silero VAD (ضد توهم متنی)</span>
              <input
                type="checkbox"
                checked={config.useSileroVad}
                onChange={(e) => onChangeConfig({ useSileroVad: e.target.checked })}
                className="h-4 w-4 accent-amber-400"
              />
            </label>

            <label className="flex cursor-pointer items-center justify-between gap-3">
              <span className="text-slate-200">هم‌ترازی فارسی WhisperX (wav2vec2)</span>
              <input
                type="checkbox"
                checked={config.useWhisperXAlign}
                onChange={(e) => onChangeConfig({ useWhisperXAlign: e.target.checked })}
                className="h-4 w-4 accent-amber-400"
              />
            </label>

            <label className="flex cursor-pointer items-center justify-between gap-3">
              <span className="text-slate-200">جداسازی وکال برای ویدیوهای موزیک‌دار</span>
              <input
                type="checkbox"
                checked={config.useVocalSeparation}
                onChange={(e) => onChangeConfig({ useVocalSeparation: e.target.checked })}
                className="h-4 w-4 accent-amber-400"
              />
            </label>

            <label className="flex cursor-pointer items-center justify-between gap-3">
              <span className="text-slate-200">اصلاح املا با Ollama 7B/8B (Q4)</span>
              <input
                type="checkbox"
                checked={config.useLocalLlmQa}
                onChange={(e) => onChangeConfig({ useLocalLlmQa: e.target.checked })}
                className="h-4 w-4 accent-amber-400"
              />
            </label>
          </div>

          {/* Render Engine & Concurrency */}
          <div className="space-y-3 border-t border-slate-800/80 pt-4">
            <div className="grid grid-cols-2 gap-2">
              <button
                type="button"
                aria-pressed={config.renderEngine === 'remotion-nvenc'}
                onClick={() => onChangeConfig({ renderEngine: 'remotion-nvenc' })}
                className={`rounded-lg border px-3 py-2 text-xs font-semibold transition-colors ${
                  config.renderEngine === 'remotion-nvenc'
                    ? 'border-amber-400/70 bg-amber-400/10 text-amber-200'
                    : 'border-slate-800 bg-[#141A26] text-slate-300'
                }`}
              >
                Remotion + NVENC
              </button>
              <button
                type="button"
                aria-pressed={config.renderEngine === 'ffmpeg-libass'}
                onClick={() => onChangeConfig({ renderEngine: 'ffmpeg-libass' })}
                className={`rounded-lg border px-3 py-2 text-xs font-semibold transition-colors ${
                  config.renderEngine === 'ffmpeg-libass'
                    ? 'border-amber-400/70 bg-amber-400/10 text-amber-200'
                    : 'border-slate-800 bg-[#141A26] text-slate-300'
                }`}
              >
                FFmpeg libass (سریع)
              </button>
            </div>

            {config.renderEngine === 'remotion-nvenc' && (
              <div>
                <div className="mb-1.5 flex items-center justify-between text-xs">
                  <span className="text-slate-400">تعداد تب هم‌زمان Remotion (Concurrency)</span>
                  <span dir="ltr" className="font-mono-tabular font-semibold text-slate-200">
                    --concurrency={config.remotionConcurrency}
                  </span>
                </div>
                <div className="grid grid-cols-5 gap-1.5">
                  {([1, 2, 3, 4, 6] as const).map((c) => (
                    <button
                      key={c}
                      type="button"
                      aria-pressed={config.remotionConcurrency === c}
                      onClick={() => onChangeConfig({ remotionConcurrency: c })}
                      className={`font-mono-tabular rounded border py-1 text-xs font-semibold transition-colors ${
                        config.remotionConcurrency === c
                          ? 'border-amber-400/70 bg-amber-400/15 text-amber-200'
                          : 'border-slate-800 bg-[#141A26] text-slate-400 hover:text-slate-200'
                      }`}
                    >
                      {c}
                    </button>
                  ))}
                </div>
              </div>
            )}
          </div>
        </section>

        {/* Right: Meters & Stage Breakdown */}
        <section
          aria-label="تحلیل مصرف حافظه در هر مرحله"
          className="rounded-xl border border-slate-800/90 bg-[#0F141E] p-5 lg:col-span-7 flex flex-col justify-between space-y-5"
        >
          <div className="space-y-4">
            {/* Two KPI Meters */}
            <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
              <div className="rounded-lg border border-slate-800 bg-[#0B0E14] p-4">
                <div className="flex items-baseline justify-between gap-3">
                  <span className="text-xs font-medium text-slate-400">پیک مصرف VRAM</span>
                  <span
                    dir="ltr"
                    data-testid="peak-vram-value"
                    className={`font-mono-tabular whitespace-nowrap text-lg font-bold ${
                      diagnostics.vramSafe ? 'text-emerald-400' : 'text-red-400'
                    }`}
                  >
                    {diagnostics.peakVramGb} / {diagnostics.vramLimitGb} GB
                  </span>
                </div>
                <div className="mt-2.5 h-2 w-full overflow-hidden rounded-full bg-slate-800">
                  <div
                    className={`h-full transition-all duration-200 ${
                      diagnostics.vramSafe ? 'bg-emerald-500' : 'bg-red-500'
                    }`}
                    style={{ width: `${vramPct}%` }}
                  />
                </div>
                <p className="mt-2 text-[11px] text-slate-400">
                  {config.sequentialVramCleanup
                    ? 'اجرای مرحله‌به‌مرحله با تخلیه CUDA بین مراحل'
                    : 'بارگذاری هم‌زمان مدل‌ها (ناامن روی ۶ گیگابایت)'}
                </p>
              </div>

              <div className="rounded-lg border border-slate-800 bg-[#0B0E14] p-4">
                <div className="flex items-baseline justify-between gap-3">
                  <span className="text-xs font-medium text-slate-400">پیک مصرف رم سیستم</span>
                  <span
                    dir="ltr"
                    data-testid="peak-ram-value"
                    className={`font-mono-tabular whitespace-nowrap text-lg font-bold ${
                      diagnostics.ramSafe ? 'text-amber-300' : 'text-red-400'
                    }`}
                  >
                    {diagnostics.peakRamGb} / {config.systemRamGb} GB
                  </span>
                </div>
                <div className="mt-2.5 h-2 w-full overflow-hidden rounded-full bg-slate-800">
                  <div
                    className={`h-full transition-all duration-200 ${
                      diagnostics.ramSafe ? 'bg-amber-400' : 'bg-red-500'
                    }`}
                    style={{ width: `${ramPct}%` }}
                  />
                </div>
                <p className="mt-2 text-[11px] text-slate-400">
                  شامل ~۵.۲ گیگابایت رم پایه ویندوز ۱۱ + پردازش رندر
                </p>
              </div>
            </div>

            {/* Warnings if any */}
            {diagnostics.warnings.length > 0 && (
              <div
                role="alert"
                className="space-y-1.5 rounded-lg border border-red-500/35 bg-red-950/30 p-3.5 text-xs text-red-200"
              >
                {diagnostics.warnings.map((w, idx) => (
                  <p key={idx} className="flex items-start gap-2 leading-relaxed">
                    <AlertTriangle className="mt-0.5 h-3.5 w-3.5 shrink-0 text-red-400" aria-hidden="true" />
                    <span>{w}</span>
                  </p>
                ))}
              </div>
            )}

            {/* Stage Breakdown Table */}
            <div className="overflow-x-auto">
              <table className="w-full text-right text-xs">
                <thead>
                  <tr className="border-b border-slate-800 text-slate-400">
                    <th className="py-2.5 pl-3 font-semibold">مرحله</th>
                    <th className="py-2.5 px-3 font-semibold">ابزار / مدل</th>
                    <th className="py-2.5 px-3 font-semibold text-left whitespace-nowrap">VRAM</th>
                    <th className="py-2.5 pr-3 font-semibold text-left whitespace-nowrap">RAM</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-800/60">
                  {diagnostics.stages.map((stage) => (
                    <tr
                      key={stage.id}
                      className={stage.enabled ? 'text-slate-200' : 'text-slate-600 line-through'}
                    >
                      <td className="py-2.5 pl-3 font-medium whitespace-nowrap">{stage.title}</td>
                      <td className="py-2.5 px-3">
                        <div dir="ltr" className="font-mono-tabular text-right text-[11px] text-slate-300">
                          {stage.tool}
                        </div>
                        <div className="mt-0.5 text-[11px] text-slate-500">{stage.note}</div>
                      </td>
                      <td dir="ltr" className="font-mono-tabular py-2.5 px-3 text-left whitespace-nowrap">
                        {stage.enabled ? `${stage.vramGb.toFixed(1)} GB` : '—'}
                      </td>
                      <td dir="ltr" className="font-mono-tabular py-2.5 pr-3 text-left whitespace-nowrap">
                        {stage.enabled ? `${stage.ramGb.toFixed(1)} GB` : '—'}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
        </section>
      </div>

      {/* Generated Local Starter Kit Scripts */}
      <section
        aria-label="تولیدکننده کدها و اسکیل‌های آماده نصب لوکال"
        className="overflow-hidden rounded-xl border border-slate-800/90 bg-[#0F141E]"
      >
        <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-800 px-5 py-3.5">
          <div className="flex items-center gap-2">
            <Terminal className="h-4 w-4 text-amber-400" aria-hidden="true" />
            <h2 className="text-sm font-bold text-slate-100">
              کیت کدهای آماده اجرای لوکال (متناسب با تنظیمات بالا)
            </h2>
          </div>

          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={handleCopyCode}
              className="inline-flex items-center gap-1.5 rounded-lg border border-slate-700 bg-[#151D2B] px-3 py-1.5 text-xs font-medium text-slate-200 hover:bg-slate-800"
            >
              {copied ? (
                <>
                  <Check className="h-3.5 w-3.5 text-emerald-400" aria-hidden="true" />
                  کپی شد
                </>
              ) : (
                <>
                  <Copy className="h-3.5 w-3.5" aria-hidden="true" />
                  کپی کد
                </>
              )}
            </button>
            <button
              type="button"
              onClick={() => downloadCode(currentFile.filename, currentFile.code)}
              className="inline-flex items-center gap-1.5 rounded-lg bg-amber-400 px-3 py-1.5 text-xs font-bold text-slate-950 hover:bg-amber-300"
            >
              <Download className="h-3.5 w-3.5" aria-hidden="true" />
              دانلود {currentFile.filename}
            </button>
          </div>
        </div>

        {/* Script Tabs */}
        <div
          role="tablist"
          aria-label="فایل‌های تولیدشده پایپ‌لاین"
          className="flex flex-wrap items-center gap-1 border-b border-slate-800 bg-[#0B0E14] px-4 pt-2"
        >
          {(Object.keys(generatedFiles) as CodeTabId[]).map((key) => (
            <button
              key={key}
              type="button"
              role="tab"
              aria-selected={codeTab === key}
              onClick={() => setCodeTab(key)}
              className={`whitespace-nowrap border-b-2 px-3.5 py-2 text-xs font-semibold transition-colors ${
                codeTab === key
                  ? 'border-amber-400 text-amber-300'
                  : 'border-transparent text-slate-400 hover:text-slate-200'
              }`}
            >
              {generatedFiles[key].label}
            </button>
          ))}
        </div>

        <pre
          dir="ltr"
          data-testid="generated-pipeline-code"
          className="font-mono-tabular max-h-[420px] overflow-auto bg-[#080B10] p-5 text-left text-xs leading-relaxed text-slate-200"
        >
          {currentFile.code}
        </pre>
      </section>
    </main>
  );
};
