import React, { useCallback, useEffect, useState } from 'react';
import {
  AlertTriangle,
  Check,
  CheckCircle2,
  Copy,
  HardDrive,
  Loader2,
  Play,
  RefreshCw,
  ShieldCheck,
  X,
  XCircle,
} from 'lucide-react';
import type {
  LocalPreflightStatus,
  RuntimeProvisionStatus,
  SelfTestReport,
} from '../types/subtitle';
import { apiFetch } from '../utils/apiClient';

interface SetupWizardModalProps {
  open: boolean;
  onClose: () => void;
  preflight: LocalPreflightStatus | null;
  onRefreshPreflight: () => void;
}

type WizardStep = 'detect' | 'provision' | 'selftest';

export const SetupWizardModal: React.FC<SetupWizardModalProps> = ({
  open,
  onClose,
  preflight,
  onRefreshPreflight,
}) => {
  const [step, setStep] = useState<WizardStep>('detect');
  const [runtimeStatus, setRuntimeStatus] = useState<RuntimeProvisionStatus | null>(null);
  const [loadingRuntime, setLoadingRuntime] = useState(false);

  // Phase 2: Provisioner options (Iran proxy + HF mirror + Resume + SHA-256)
  const [httpsProxy, setHttpsProxy] = useState('');
  const [hfEndpoint, setHfEndpoint] = useState('https://huggingface.co');
  const [planOutput, setPlanOutput] = useState<{
    cliPreview: string;
    diskEnough: boolean;
    diskFreeGb: number;
  } | null>(null);
  const [planError, setPlanError] = useState<string | null>(null);
  const [planning, setPlanning] = useState(false);
  const [copiedCmd, setCopiedCmd] = useState(false);

  // Phase 3: 5-Gate Self-Test Runner
  const [selfTestReport, setSelfTestReport] = useState<SelfTestReport | null>(null);
  const [runningSelfTest, setRunningSelfTest] = useState(false);
  const [selfTestError, setSelfTestError] = useState<string | null>(null);

  const loadRuntimeStatus = useCallback(async () => {
    setLoadingRuntime(true);
    try {
      const res = await apiFetch('/api/system/runtime-status');
      if (res.ok) {
        const data = (await res.json()) as RuntimeProvisionStatus;
        setRuntimeStatus(data);
        if (data.proxyConfigured) setHttpsProxy(data.proxyConfigured);
        if (data.hfEndpoint) setHfEndpoint(data.hfEndpoint);
      }
    } catch {
      // ignore offline probe error
    } finally {
      setLoadingRuntime(false);
    }
  }, []);

  useEffect(() => {
    if (open) {
      loadRuntimeStatus();
      onRefreshPreflight();
    }
  }, [open, loadRuntimeStatus, onRefreshPreflight]);

  const handleGeneratePlan = async () => {
    setPlanning(true);
    setPlanError(null);
    try {
      const res = await apiFetch('/api/system/provision-plan', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          httpsProxy: httpsProxy.trim(),
          hfEndpoint: hfEndpoint.trim() || 'https://huggingface.co',
          selectedSteps: ['uv', 'python', 'node', 'ffmpeg', 'remotion', 'models'],
        }),
      });
      const data = (await res.json()) as {
        cliPreview?: string;
        diskEnough?: boolean;
        diskFreeGb?: number;
        error?: string;
      };
      if (!res.ok) {
        throw new Error(data.error || 'خطا در اعتبارسنجی تنظیمات دانلود');
      }
      setPlanOutput({
        cliPreview: data.cliPreview || '',
        diskEnough: Boolean(data.diskEnough),
        diskFreeGb: Number(data.diskFreeGb || 0),
      });
    } catch (err) {
      setPlanError(err instanceof Error ? err.message : 'خطا در آماده‌سازی برنامه نصب');
    } finally {
      setPlanning(false);
    }
  };

  const handleRunSelfTests = async () => {
    setRunningSelfTest(true);
    setSelfTestError(null);
    try {
      const res = await apiFetch('/api/system/selftest', { method: 'POST' });
      const data = (await res.json()) as SelfTestReport & { error?: string };
      if (!res.ok) {
        throw new Error(data.error || 'خطا در اجرای تست‌های خودکار');
      }
      setSelfTestReport(data);
    } catch (err) {
      setSelfTestError(err instanceof Error ? err.message : 'خطا در اجرای تست‌های خودکار');
    } finally {
      setRunningSelfTest(false);
    }
  };

  const handleCopyCommand = async (cmd: string) => {
    try {
      await navigator.clipboard.writeText(cmd);
      setCopiedCmd(true);
      setTimeout(() => setCopiedCmd(false), 1600);
    } catch {
      // ignore clipboard errors
    }
  };

  if (!open) return null;

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-labelledby="setup-wizard-title"
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 p-4"
      onClick={onClose}
    >
      <div
        onClick={(e) => e.stopPropagation()}
        data-testid="setup-wizard-modal"
        className="liquid-glass-elevated flex w-full max-w-[640px] max-h-[86vh] flex-col overflow-hidden rounded-[24px]"
      >
        {/* Header */}
        <div className="flex items-center justify-between border-b border-white/10 px-6 py-4 shrink-0">
          <div className="flex items-center gap-2.5">
            <span className="flex h-8 w-8 items-center justify-center rounded-full bg-[#0A84FF]/15 text-[#0A84FF]">
              <ShieldCheck className="h-4 w-4" aria-hidden="true" />
            </span>
            <div>
              <h2 id="setup-wizard-title" className="text-[15px] font-medium text-[#F5F5F7]">
                جادوگر نصب ایزوله و تست خودکار
              </h2>
              <p className="text-[11px] text-[rgba(235,235,245,0.5)]">
                پس از نصب یک‌باره، کل برنامه ۱۰۰٪ آفلاین و بدون ارسال داده کار می‌کند
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="بستن جادوگر نصب"
            className="inline-flex h-8 w-8 items-center justify-center rounded-full bg-white/[0.06] text-[rgba(235,235,245,0.65)] transition-colors hover:bg-white/[0.12] hover:text-white"
          >
            <X className="h-4 w-4" aria-hidden="true" />
          </button>
        </div>

        {/* 3-Phase Segmented Navigation */}
        <div className="px-6 pt-4 shrink-0">
          <div
            role="tablist"
            aria-label="مراحل جادوگر نصب"
            className="grid grid-cols-3 rounded-full border border-white/[0.08] bg-white/[0.05] p-1 text-[12px]"
          >
            <button
              type="button"
              role="tab"
              aria-selected={step === 'detect'}
              onClick={() => setStep('detect')}
              className={`rounded-full py-1.5 font-medium transition-all ${
                step === 'detect'
                  ? 'liquid-pill-active text-[#F5F5F7]'
                  : 'text-[rgba(235,235,245,0.55)] hover:text-[#F5F5F7]'
              }`}
            >
              ۱. تشخیص خودکار
            </button>
            <button
              type="button"
              role="tab"
              aria-selected={step === 'provision'}
              onClick={() => setStep('provision')}
              className={`rounded-full py-1.5 font-medium transition-all ${
                step === 'provision'
                  ? 'liquid-pill-active text-[#F5F5F7]'
                  : 'text-[rgba(235,235,245,0.55)] hover:text-[#F5F5F7]'
              }`}
            >
              ۲. نصب و پروکسی
            </button>
            <button
              type="button"
              role="tab"
              aria-selected={step === 'selftest'}
              onClick={() => setStep('selftest')}
              className={`rounded-full py-1.5 font-medium transition-all ${
                step === 'selftest'
                  ? 'liquid-pill-active text-[#F5F5F7]'
                  : 'text-[rgba(235,235,245,0.55)] hover:text-[#F5F5F7]'
              }`}
            >
              ۳. ۵ تست خودکار
            </button>
          </div>
        </div>

        {/* Body */}
        <div className="flex-1 overflow-y-auto px-6 py-5 space-y-4">
          {step === 'detect' && (
            <>
              {/* Hardware + Disk + Offline Fonts Summary */}
              <div className="grid grid-cols-3 gap-2.5 text-[12px]">
                <div className="rounded-[16px] border border-white/[0.08] bg-white/[0.03] p-3">
                  <div className="text-[11px] text-[rgba(235,235,245,0.5)]">کارت گرافیک</div>
                  <div className="mt-1 font-medium text-[#F5F5F7] truncate">
                    {preflight?.gpu.available ? preflight.gpu.name : 'حالت CPU محلی'}
                  </div>
                </div>
                <div className="rounded-[16px] border border-white/[0.08] bg-white/[0.03] p-3">
                  <div className="flex items-center justify-between text-[11px] text-[rgba(235,235,245,0.5)]">
                    <span>فضای خالی دیسک</span>
                    <HardDrive className="h-3.5 w-3.5 opacity-60" aria-hidden="true" />
                  </div>
                  <div
                    dir="ltr"
                    className={`mt-1 font-mono-tabular font-medium text-right ${
                      runtimeStatus?.diskEnough ? 'text-[#30D158]' : 'text-[#FF9F0A]'
                    }`}
                  >
                    {runtimeStatus ? `${runtimeStatus.diskFreeGb} GB` : '...'}
                  </div>
                </div>
                <div className="rounded-[16px] border border-white/[0.08] bg-white/[0.03] p-3">
                  <div className="text-[11px] text-[rgba(235,235,245,0.5)]">فونت آفلاین فارسی</div>
                  <div
                    className={`mt-1 font-medium ${
                      runtimeStatus?.offlineFontsReady ? 'text-[#30D158]' : 'text-[#FF9F0A]'
                    }`}
                  >
                    {runtimeStatus?.offlineFontsReady ? 'لوکال (.woff2)' : 'نیاز به بررسی'}
                  </div>
                </div>
              </div>

              {/* Isolated Runtime Tools List */}
              <div className="space-y-2">
                <div className="flex items-center justify-between">
                  <span className="text-[12px] text-[rgba(235,235,245,0.65)]">
                    وضعیت پیش‌نیازهای ایزوله در پوشه{' '}
                    <span dir="ltr" className="font-mono-tabular text-[#F5F5F7]">
                      runtime/
                    </span>
                  </span>
                  <button
                    type="button"
                    onClick={() => {
                      loadRuntimeStatus();
                      onRefreshPreflight();
                    }}
                    disabled={loadingRuntime}
                    className="inline-flex items-center gap-1 text-[11px] text-[#0A84FF] hover:underline disabled:opacity-40"
                  >
                    <RefreshCw className={`h-3 w-3 ${loadingRuntime ? 'animate-spin' : ''}`} />
                    بررسی مجدد
                  </button>
                </div>

                <div className="divide-y divide-white/[0.07] rounded-[16px] border border-white/[0.08] bg-white/[0.025]">
                  {(runtimeStatus?.tools ?? []).map((tool) => (
                    <div
                      key={tool.id}
                      className="flex items-center justify-between gap-3 px-4 py-2.5 text-[12px]"
                    >
                      <div className="min-w-0">
                        <div className="flex items-center gap-2">
                          <span
                            className={`h-2 w-2 shrink-0 rounded-full ${
                              tool.installed ? 'bg-[#30D158]' : 'bg-[#FF9F0A]'
                            }`}
                          />
                          <span className="font-medium text-[#F5F5F7] truncate">{tool.name}</span>
                        </div>
                        <div className="mt-0.5 pr-4 text-[11px] text-[rgba(235,235,245,0.48)] truncate">
                          {tool.version}
                        </div>
                      </div>
                      <span
                        dir="ltr"
                        className="font-mono-tabular shrink-0 text-[11px] text-[rgba(235,235,245,0.52)]"
                      >
                        {tool.sizeHint}
                      </span>
                    </div>
                  ))}
                </div>
              </div>
            </>
          )}

          {step === 'provision' && (
            <div className="space-y-4">
              <div className="rounded-[16px] border border-white/[0.08] bg-white/[0.03] p-4 space-y-3">
                <p className="text-[12px] leading-relaxed text-[rgba(235,235,245,0.72)]">
                  تمامی دانلودها فقط از آدرس رسمی{' '}
                  <span dir="ltr" className="font-mono-tabular text-[#F5F5F7]">
                    HTTPS
                  </span>{' '}
                  با بررسی{' '}
                  <span dir="ltr" className="font-mono-tabular text-[#F5F5F7]">
                    SHA-256
                  </span>{' '}
                  و قابلیت ادامه دانلود (Resume) در پوشه ایزوله برنامه ذخیره می‌شوند.
                </p>

                <div className="space-y-2.5">
                  <div>
                    <label
                      htmlFor="wizard-proxy-input"
                      className="block text-[11px] text-[rgba(235,235,245,0.62)] mb-1.5"
                    >
                      پروکسی / VPN سیستم (اختیاری — برای شبکه ایران)
                    </label>
                    <input
                      id="wizard-proxy-input"
                      type="text"
                      dir="ltr"
                      value={httpsProxy}
                      onChange={(e) => setHttpsProxy(e.target.value)}
                      placeholder="http://127.0.0.1:10809"
                      className="font-mono-tabular w-full rounded-xl border border-white/12 bg-black/35 px-3.5 py-2 text-[12px] text-[#F5F5F7] placeholder:text-[rgba(235,235,245,0.3)] focus:border-[#0A84FF] focus:outline-none"
                    />
                  </div>

                  <div>
                    <div className="flex items-center justify-between mb-1.5">
                      <label
                        htmlFor="wizard-hf-input"
                        className="text-[11px] text-[rgba(235,235,245,0.62)]"
                      >
                        آدرس آینه دانلود مدل‌ها (HF_ENDPOINT)
                      </label>
                      <div className="flex items-center gap-2 text-[10px]">
                        <button
                          type="button"
                          onClick={() => setHfEndpoint('https://huggingface.co')}
                          className="text-[#0A84FF] hover:underline"
                        >
                          اصلی
                        </button>
                        <span className="text-white/20">·</span>
                        <button
                          type="button"
                          onClick={() => setHfEndpoint('https://hf-mirror.com')}
                          className="text-[#0A84FF] hover:underline"
                        >
                          آینه سریع
                        </button>
                      </div>
                    </div>
                    <input
                      id="wizard-hf-input"
                      type="url"
                      dir="ltr"
                      value={hfEndpoint}
                      onChange={(e) => setHfEndpoint(e.target.value)}
                      placeholder="https://huggingface.co"
                      className="font-mono-tabular w-full rounded-xl border border-white/12 bg-black/35 px-3.5 py-2 text-[12px] text-[#F5F5F7] placeholder:text-[rgba(235,235,245,0.3)] focus:border-[#0A84FF] focus:outline-none"
                    />
                  </div>
                </div>

                <button
                  type="button"
                  onClick={handleGeneratePlan}
                  disabled={planning}
                  className="liquid-accent-btn inline-flex h-10 w-full items-center justify-center gap-2 rounded-full text-[12px] font-medium text-white transition-all disabled:opacity-50"
                >
                  {planning ? (
                    <Loader2 className="h-3.5 w-3.5 animate-spin" />
                  ) : (
                    <ShieldCheck className="h-3.5 w-3.5" />
                  )}
                  اعتبارسنجی و آماده‌سازی دستور نصب ایزوله (SHA-256 + Resume)
                </button>
              </div>

              {planError && (
                <div
                  role="alert"
                  className="rounded-[16px] border border-[#FF453A]/30 bg-[#FF453A]/10 px-4 py-3 text-[12px] text-[#FF6961]"
                >
                  {planError}
                </div>
              )}

              {planOutput && (
                <div className="rounded-[16px] border border-[#30D158]/25 bg-[#30D158]/[0.07] p-4 space-y-2.5">
                  <div className="flex items-center justify-between text-[12px]">
                    <span className="font-medium text-[#30D158]">
                      پیکربندی دانلود ایزوله تایید شد (Resume + SHA-256)
                    </span>
                    <button
                      type="button"
                      onClick={() => handleCopyCommand(planOutput.cliPreview)}
                      className="inline-flex items-center gap-1 text-[11px] text-[#F5F5F7] hover:text-[#0A84FF]"
                    >
                      {copiedCmd ? <Check className="h-3 w-3" /> : <Copy className="h-3 w-3" />}
                      {copiedCmd ? 'کپی شد' : 'کپی دستور'}
                    </button>
                  </div>
                  <pre
                    dir="ltr"
                    className="font-mono-tabular overflow-x-auto rounded-xl bg-black/45 p-3 text-[11px] text-[#F5F5F7]"
                  >
                    {planOutput.cliPreview}
                  </pre>
                </div>
              )}
            </div>
          )}

          {step === 'selftest' && (
            <div className="space-y-4">
              <div className="flex items-center justify-between gap-3 rounded-[16px] border border-white/[0.08] bg-white/[0.03] p-4">
                <div>
                  <div className="text-[13px] font-medium text-[#F5F5F7]">
                    گیت ۵ تست خودکار پایان نصب
                  </div>
                  <p className="mt-0.5 text-[11px] text-[rgba(235,235,245,0.55)]">
                    تست واقعی CUDA/cuDNN، انکود ۱ ثانیه‌ای FFmpeg، تخلیه VRAM، قفل 127.0.0.1 و Remotion
                  </p>
                </div>
                <button
                  type="button"
                  onClick={handleRunSelfTests}
                  disabled={runningSelfTest}
                  data-testid="run-selftest-btn"
                  className="liquid-accent-btn inline-flex h-9 shrink-0 items-center gap-1.5 rounded-full px-4 text-[12px] font-medium text-white transition-all disabled:opacity-50"
                >
                  {runningSelfTest ? (
                    <Loader2 className="h-3.5 w-3.5 animate-spin" />
                  ) : (
                    <Play className="h-3.5 w-3.5" />
                  )}
                  {runningSelfTest ? 'در حال اجرا...' : 'اجرای ۵ تست خودکار'}
                </button>
              </div>

              {selfTestError && (
                <div
                  role="alert"
                  className="rounded-[16px] border border-[#FF453A]/30 bg-[#FF453A]/10 px-4 py-3 text-[12px] text-[#FF6961]"
                >
                  {selfTestError}
                </div>
              )}

              {selfTestReport && (
                <div className="space-y-2" data-testid="selftest-results">
                  <div className="flex items-center justify-between text-[11px] text-[rgba(235,235,245,0.6)] px-1">
                    <span>
                      نتیجه:{' '}
                      <strong className="text-[#F5F5F7] tabular-nums-fa">
                        {selfTestReport.passedCount} از {selfTestReport.totalCount} تست با تیک سبز
                      </strong>
                    </span>
                    <span dir="ltr" className="font-mono-tabular">
                      {new Date(selfTestReport.ranAt).toLocaleTimeString('en-US', {
                        hour12: false,
                      })}
                    </span>
                  </div>

                  <div className="divide-y divide-white/[0.07] rounded-[16px] border border-white/[0.08] bg-white/[0.025]">
                    {selfTestReport.gates.map((gate) => (
                      <div key={gate.id} className="flex items-start justify-between gap-3 px-4 py-3">
                        <div className="flex items-start gap-2.5 min-w-0">
                          {gate.status === 'pass' ? (
                            <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0 text-[#30D158]" />
                          ) : gate.status === 'warn' ? (
                            <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0 text-[#FF9F0A]" />
                          ) : (
                            <XCircle className="mt-0.5 h-4 w-4 shrink-0 text-[#FF453A]" />
                          )}
                          <div className="min-w-0">
                            <div className="text-[12px] font-medium text-[#F5F5F7]">
                              {gate.title}
                            </div>
                            <p className="mt-0.5 text-[11px] leading-relaxed text-[rgba(235,235,245,0.58)]">
                              {gate.detail}
                            </p>
                          </div>
                        </div>
                        <span
                          dir="ltr"
                          className="font-mono-tabular shrink-0 text-[10px] text-[rgba(235,235,245,0.42)]"
                        >
                          {gate.durationMs}ms
                        </span>
                      </div>
                    ))}
                  </div>
                </div>
              )}
            </div>
          )}
        </div>

        {/* Footer Navigation */}
        <div className="flex items-center justify-between border-t border-white/10 px-6 py-3.5 shrink-0 text-[12px]">
          <span className="text-[11px] text-[rgba(235,235,245,0.45)]">
            نصب در{' '}
            <span dir="ltr" className="font-mono-tabular text-[rgba(235,235,245,0.72)]">
              %LOCALAPPDATA%\KineticStudio
            </span>{' '}
            (بدون نیاز به Admin)
          </span>
          <div className="flex items-center gap-2">
            {step === 'detect' && (
              <button
                type="button"
                onClick={() => setStep('provision')}
                className="liquid-accent-btn rounded-full px-4 py-1.5 font-medium text-white"
              >
                مرحله بعد
              </button>
            )}
            {step === 'provision' && (
              <button
                type="button"
                onClick={() => setStep('selftest')}
                className="liquid-accent-btn rounded-full px-4 py-1.5 font-medium text-white"
              >
                رفتن به ۵ تست خودکار
              </button>
            )}
            {step === 'selftest' && (
              <button
                type="button"
                onClick={onClose}
                className="rounded-full bg-white/[0.1] px-4 py-1.5 font-medium text-[#F5F5F7] hover:bg-white/[0.16]"
              >
                بازگشت به استودیو
              </button>
            )}
          </div>
        </div>
      </div>
    </div>
  );
};
