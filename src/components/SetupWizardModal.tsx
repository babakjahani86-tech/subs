import React, { useCallback, useEffect, useState } from 'react';
import {
  AlertTriangle,
  Check,
  CheckCircle2,
  Copy,
  HardDrive,
  Layers,
  Play,
  RefreshCw,
  ShieldCheck,
  X,
  XCircle,
  Zap,
} from 'lucide-react';
import type {
  LocalPreflightStatus,
  RuntimeProvisionStatus,
  SelfTestReport,
} from '../types/subtitle';
import { apiFetch } from '../utils/apiClient';
import { SonicPulseLoader } from './SonicPulseLoader';

interface SetupWizardModalProps {
  open: boolean;
  onClose: () => void;
  preflight: LocalPreflightStatus | null;
  onRefreshPreflight: () => void;
  onOpenDiagnostics?: () => void;
}

type WizardStep = 'detect' | 'provision' | 'selftest';
type InstallProfileId = 'express' | 'full';

export const SetupWizardModal: React.FC<SetupWizardModalProps> = ({
  open,
  onClose,
  preflight,
  onRefreshPreflight,
  onOpenDiagnostics,
}) => {
  const [step, setStep] = useState<WizardStep>('detect');
  const [installProfile, setInstallProfile] = useState<InstallProfileId>('express');
  const [runtimeStatus, setRuntimeStatus] = useState<RuntimeProvisionStatus | null>(null);
  const [loadingRuntime, setLoadingRuntime] = useState(false);

  // Phase 2: Provisioner options (Express/Full + Parallel 3x + Smart Skip + Iran proxy + HF mirror + Resume + SHA-256)
  const [httpsProxy, setHttpsProxy] = useState('');
  const [hfEndpoint, setHfEndpoint] = useState('https://huggingface.co');
  const [planOutput, setPlanOutput] = useState<{
    cliPreview: string;
    diskEnough: boolean;
    diskFreeGb: number;
    profile: InstallProfileId;
    whisperModel: string;
    estimatedSizeGb: number;
  } | null>(null);
  const [planError, setPlanError] = useState<string | null>(null);
  const [planning, setPlanning] = useState(false);
  const [runningExpressOneClick, setRunningExpressOneClick] = useState(false);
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

  const handleGeneratePlan = async (overrideProfile?: InstallProfileId) => {
    const activeProfile = overrideProfile ?? installProfile;
    setPlanning(true);
    setPlanError(null);
    try {
      const res = await apiFetch('/api/system/provision-plan', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          profile: activeProfile,
          httpsProxy: httpsProxy.trim(),
          hfEndpoint: hfEndpoint.trim() || 'https://huggingface.co',
          runAuditAfter: true,
        }),
      });
      const data = (await res.json()) as {
        cliPreview?: string;
        diskEnough?: boolean;
        diskFreeGb?: number;
        profile?: InstallProfileId;
        whisperModel?: string;
        estimatedSizeGb?: number;
        error?: string;
      };
      if (!res.ok) {
        throw new Error(data.error || 'خطا در اعتبارسنجی تنظیمات دانلود');
      }
      setPlanOutput({
        cliPreview: data.cliPreview || '',
        diskEnough: Boolean(data.diskEnough),
        diskFreeGb: Number(data.diskFreeGb || 0),
        profile: data.profile === 'full' ? 'full' : 'express',
        whisperModel: data.whisperModel || (activeProfile === 'full' ? 'large-v3' : 'large-v3-turbo'),
        estimatedSizeGb: Number(data.estimatedSizeGb || (activeProfile === 'full' ? 7.5 : 4.9)),
      });
      return true;
    } catch (err) {
      setPlanError(err instanceof Error ? err.message : 'خطا در آماده‌سازی برنامه نصب');
      return false;
    } finally {
      setPlanning(false);
    }
  };

  /**
   * 1-Click Express Setup: validates the chosen profile (Express/Full + Parallel 3x + Smart Skip),
   * immediately executes the 12-stage Self-Audit, and opens the full Health Report modal.
   */
  const handleExpressOneClick = async () => {
    setRunningExpressOneClick(true);
    setPlanError(null);
    try {
      const ok = await handleGeneratePlan(installProfile);
      if (!ok) return;
      await apiFetch('/api/diagnostics/run', { method: 'POST' });
      if (onOpenDiagnostics) {
        onClose();
        onOpenDiagnostics();
      } else {
        setStep('selftest');
      }
    } catch (err) {
      setPlanError(err instanceof Error ? err.message : 'خطا در اجرای نصب سریع و خودآزمایی');
    } finally {
      setRunningExpressOneClick(false);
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
      className="fixed inset-0 z-50 flex items-center justify-center bg-[var(--bg-scrim)] p-4"
      onClick={onClose}
    >
      <div
        onClick={(e) => e.stopPropagation()}
        data-testid="setup-wizard-modal"
        className="sonic-surface sonic-animate-in flex max-h-[86vh] w-full max-w-[640px] flex-col overflow-hidden rounded-[var(--radius-panel)] shadow-[var(--shadow-popover)]"
      >
        {/* Header */}
        <div className="flex shrink-0 items-center justify-between border-b border-[var(--border-subtle)] px-6 py-4">
          <div className="flex items-center gap-2.5">
            <span className="flex h-8 w-8 items-center justify-center rounded-[var(--radius-control)] bg-[var(--accent-soft)] text-[var(--accent-primary)]">
              <ShieldCheck className="h-4 w-4" aria-hidden="true" />
            </span>
            <div>
              <h2 id="setup-wizard-title" className="text-[15px] font-semibold text-[var(--text-primary)]">
                جادوگر نصب ایزوله و تست خودکار
              </h2>
              <p className="text-[11px] text-[var(--text-secondary)]">
                پس از نصب یک‌باره، کل برنامه ۱۰۰٪ آفلاین و بدون ارسال داده کار می‌کند
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="بستن جادوگر نصب"
            className="inline-flex h-8 w-8 items-center justify-center rounded-[var(--radius-control)] border border-[var(--border-subtle)] bg-[var(--bg-subtle)] text-[var(--text-secondary)] hover:bg-[var(--bg-hover)] hover:text-[var(--text-primary)]"
          >
            <X className="h-4 w-4" aria-hidden="true" />
          </button>
        </div>

        {/* 3-Phase Segmented Navigation */}
        <div className="shrink-0 px-6 pt-4">
          <div
            role="tablist"
            aria-label="مراحل جادوگر نصب"
            className="grid grid-cols-3 rounded-[var(--radius-pill)] border border-[var(--border-subtle)] bg-[var(--bg-subtle)] p-1 text-[12px]"
          >
            <button
              type="button"
              role="tab"
              aria-selected={step === 'detect'}
              onClick={() => setStep('detect')}
              className={`rounded-[var(--radius-pill)] py-1.5 font-medium transition-transform duration-[var(--motion-fast)] ease-[var(--ease-snappy)] ${
                step === 'detect'
                  ? 'sonic-segment-active'
                  : 'text-[var(--text-secondary)] hover:text-[var(--text-primary)]'
              }`}
            >
              ۱. تشخیص خودکار
            </button>
            <button
              type="button"
              role="tab"
              aria-selected={step === 'provision'}
              onClick={() => setStep('provision')}
              className={`rounded-[var(--radius-pill)] py-1.5 font-medium transition-transform duration-[var(--motion-fast)] ease-[var(--ease-snappy)] ${
                step === 'provision'
                  ? 'sonic-segment-active'
                  : 'text-[var(--text-secondary)] hover:text-[var(--text-primary)]'
              }`}
            >
              ۲. نصب و پروکسی
            </button>
            <button
              type="button"
              role="tab"
              aria-selected={step === 'selftest'}
              onClick={() => setStep('selftest')}
              className={`rounded-[var(--radius-pill)] py-1.5 font-medium transition-transform duration-[var(--motion-fast)] ease-[var(--ease-snappy)] ${
                step === 'selftest'
                  ? 'sonic-segment-active'
                  : 'text-[var(--text-secondary)] hover:text-[var(--text-primary)]'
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
              {/* Express vs Full 2-Mode Install Profile Selector */}
              <div className="space-y-2">
                <div className="flex items-center justify-between">
                  <span className="text-[12px] font-semibold text-[var(--text-primary)]">
                    انتخاب حالت نصب (دانلود موازی ۳× + Smart Skip)
                  </span>
                  <span className="text-[10px] text-[var(--text-muted)]">
                    قابل ارتقا به large-v3 در تنظیمات
                  </span>
                </div>
                <div
                  role="radiogroup"
                  aria-label="پروفایل نصب کینتیک استودیو"
                  className="grid grid-cols-1 sm:grid-cols-2 gap-2.5"
                >
                  <button
                    type="button"
                    role="radio"
                    aria-checked={installProfile === 'express'}
                    data-testid="profile-express-btn"
                    onClick={() => setInstallProfile('express')}
                    className={`rounded-[var(--radius-card)] border p-3.5 text-right transition-colors ${
                      installProfile === 'express'
                        ? 'border-[var(--accent-primary)] bg-[var(--accent-soft)]'
                        : 'border-[var(--border-subtle)] bg-[var(--bg-subtle)] hover:bg-[var(--bg-hover)]'
                    }`}
                  >
                    <div className="flex items-center justify-between gap-2">
                      <div className="flex items-center gap-1.5 text-[12px] font-semibold text-[var(--text-primary)]">
                        <Zap className="h-3.5 w-3.5 text-[var(--accent-primary)]" aria-hidden="true" />
                        <span>نصب سریع (Express)</span>
                      </div>
                      <span className="rounded-[var(--radius-pill)] border border-[var(--accent-border)] bg-[var(--bg-surface)] px-2 py-0.5 text-[10px] font-semibold text-[var(--accent-primary)]">
                        پیشنهادی
                      </span>
                    </div>
                    <p className="mt-1.5 text-[11px] leading-relaxed text-[var(--text-secondary)]">
                      مدل سریع{' '}
                      <span dir="ltr" className="font-mono-tabular font-medium text-[var(--text-primary)]">
                        large-v3-turbo
                      </span>{' '}
                      (~۱.۶ GB) + wav2vec2 فارسی + FFmpeg NVENC + پایتون cu128 + Remotion.
                    </p>
                  </button>

                  <button
                    type="button"
                    role="radio"
                    aria-checked={installProfile === 'full'}
                    data-testid="profile-full-btn"
                    onClick={() => setInstallProfile('full')}
                    className={`rounded-[var(--radius-card)] border p-3.5 text-right transition-colors ${
                      installProfile === 'full'
                        ? 'border-[var(--accent-primary)] bg-[var(--accent-soft)]'
                        : 'border-[var(--border-subtle)] bg-[var(--bg-subtle)] hover:bg-[var(--bg-hover)]'
                    }`}
                  >
                    <div className="flex items-center justify-between gap-2">
                      <div className="flex items-center gap-1.5 text-[12px] font-semibold text-[var(--text-primary)]">
                        <Layers className="h-3.5 w-3.5 text-[var(--text-secondary)]" aria-hidden="true" />
                        <span>نصب کامل استودیویی (Full)</span>
                      </div>
                      <span dir="ltr" className="font-mono-tabular text-[10px] text-[var(--text-muted)]">
                        ~7.5 GB
                      </span>
                    </div>
                    <p className="mt-1.5 text-[11px] leading-relaxed text-[var(--text-secondary)]">
                      دانلود مستقیم مدل کامل{' '}
                      <span dir="ltr" className="font-mono-tabular font-medium text-[var(--text-primary)]">
                        large-v3
                      </span>{' '}
                      (~۳ GB) + Node 22 Portable + Remotion/Chromium + تمام ماژول‌ها.
                    </p>
                  </button>
                </div>

                <button
                  type="button"
                  data-testid="express-one-click-btn"
                  disabled={runningExpressOneClick}
                  onClick={() => void handleExpressOneClick()}
                  className="sonic-btn-primary inline-flex h-10 w-full items-center justify-center gap-2 rounded-[var(--radius-pill)] text-[12px] font-semibold disabled:opacity-55"
                >
                  {runningExpressOneClick ? (
                    <SonicPulseLoader size="sm" tone="on-accent" label="در حال آماده‌سازی و خودآزمایی" />
                  ) : (
                    <Zap className="h-3.5 w-3.5" aria-hidden="true" />
                  )}
                  {runningExpressOneClick
                    ? 'در حال اعتبارسنجی نصب سریع و اجرای تست ۱۲ مرحله‌ای...'
                    : installProfile === 'express'
                    ? 'نصب سریع تک‌کلیک + تست سلامت ۱۲ مرحله‌ای'
                    : 'نصب کامل تک‌کلیک + تست سلامت ۱۲ مرحله‌ای'}
                </button>
              </div>

              {/* Hardware + Disk + Offline Fonts Summary */}
              <div className="grid grid-cols-3 gap-2.5 text-[12px]">
                <div className="rounded-[var(--radius-card)] border border-[var(--border-subtle)] bg-[var(--bg-subtle)] p-3">
                  <div className="text-[11px] text-[var(--text-secondary)]">کارت گرافیک</div>
                  <div className="mt-1 truncate font-semibold text-[var(--text-primary)]">
                    {preflight?.gpu.available ? preflight.gpu.name : 'حالت CPU محلی'}
                  </div>
                </div>
                <div className="rounded-[var(--radius-card)] border border-[var(--border-subtle)] bg-[var(--bg-subtle)] p-3">
                  <div className="flex items-center justify-between text-[11px] text-[var(--text-secondary)]">
                    <span>فضای خالی دیسک</span>
                    <HardDrive className="h-3.5 w-3.5 text-[var(--text-muted)]" aria-hidden="true" />
                  </div>
                  <div
                    dir="ltr"
                    className={`mt-1 text-right font-mono-tabular font-semibold ${
                      runtimeStatus?.diskEnough
                        ? 'text-[var(--status-ok)]'
                        : 'text-[var(--status-warn)]'
                    }`}
                  >
                    {runtimeStatus ? `${runtimeStatus.diskFreeGb} GB` : '...'}
                  </div>
                </div>
                <div className="rounded-[var(--radius-card)] border border-[var(--border-subtle)] bg-[var(--bg-subtle)] p-3">
                  <div className="text-[11px] text-[var(--text-secondary)]">فونت آفلاین فارسی</div>
                  <div
                    className={`mt-1 font-semibold ${
                      runtimeStatus?.offlineFontsReady
                        ? 'text-[var(--status-ok)]'
                        : 'text-[var(--status-warn)]'
                    }`}
                  >
                    {runtimeStatus?.offlineFontsReady ? 'لوکال (.woff2)' : 'نیاز به بررسی'}
                  </div>
                </div>
              </div>

              {/* Isolated Runtime Tools List */}
              <div className="space-y-2">
                <div className="flex items-center justify-between">
                  <span className="text-[12px] text-[var(--text-secondary)]">
                    وضعیت پیش‌نیازهای ایزوله در پوشه{' '}
                    <span dir="ltr" className="font-mono-tabular font-medium text-[var(--text-primary)]">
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
                    className="inline-flex items-center gap-1 text-[11px] font-medium text-[var(--accent-primary)] hover:underline disabled:opacity-45"
                  >
                    {loadingRuntime ? (
                      <SonicPulseLoader size="sm" tone="accent" label="در حال بررسی" />
                    ) : (
                      <RefreshCw className="h-3 w-3" aria-hidden="true" />
                    )}
                    بررسی مجدد
                  </button>
                </div>

                <div className="divide-y divide-[var(--border-subtle)] rounded-[var(--radius-card)] border border-[var(--border-subtle)] bg-[var(--bg-subtle)]">
                  {(runtimeStatus?.tools ?? []).map((tool) => (
                    <div
                      key={tool.id}
                      className="flex items-center justify-between gap-3 px-4 py-2.5 text-[12px]"
                    >
                      <div className="min-w-0">
                        <div className="flex items-center gap-2">
                          {tool.installed ? (
                            <CheckCircle2
                              className="h-3.5 w-3.5 shrink-0 text-[var(--status-ok)]"
                              aria-hidden="true"
                            />
                          ) : (
                            <AlertTriangle
                              className="h-3.5 w-3.5 shrink-0 text-[var(--status-warn)]"
                              aria-hidden="true"
                            />
                          )}
                          <span className="truncate font-medium text-[var(--text-primary)]">
                            {tool.name}
                          </span>
                        </div>
                        <div className="mt-0.5 pr-5 truncate text-[11px] text-[var(--text-secondary)]">
                          {tool.version}
                        </div>
                      </div>
                      <span
                        dir="ltr"
                        className="font-mono-tabular shrink-0 text-[11px] text-[var(--text-muted)]"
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
              <div className="space-y-3 rounded-[var(--radius-card)] border border-[var(--border-subtle)] bg-[var(--bg-subtle)] p-4">
                <p className="text-[12px] leading-relaxed text-[var(--text-secondary)]">
                  تمامی دانلودها فقط از آدرس رسمی{' '}
                  <span dir="ltr" className="font-mono-tabular font-medium text-[var(--text-primary)]">
                    HTTPS
                  </span>{' '}
                  با بررسی{' '}
                  <span dir="ltr" className="font-mono-tabular font-medium text-[var(--text-primary)]">
                    SHA-256
                  </span>{' '}
                  و قابلیت ادامه دانلود (Resume) در پوشه ایزوله برنامه ذخیره می‌شوند.
                </p>

                <div className="space-y-2.5">
                  <div>
                    <label
                      htmlFor="wizard-proxy-input"
                      className="mb-1.5 block text-[11px] font-medium text-[var(--text-secondary)]"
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
                      className="font-mono-tabular w-full rounded-[var(--radius-control)] border border-[var(--border-strong)] bg-[var(--bg-surface)] px-3.5 py-2 text-[12px] text-[var(--text-primary)] placeholder:text-[var(--text-muted)]"
                    />
                  </div>

                  <div>
                    <div className="mb-1.5 flex items-center justify-between">
                      <label
                        htmlFor="wizard-hf-input"
                        className="text-[11px] font-medium text-[var(--text-secondary)]"
                      >
                        آدرس آینه دانلود مدل‌ها (HF_ENDPOINT)
                      </label>
                      <div className="flex items-center gap-2 text-[10px]">
                        <button
                          type="button"
                          onClick={() => setHfEndpoint('https://huggingface.co')}
                          className="font-medium text-[var(--accent-primary)] hover:underline"
                        >
                          اصلی
                        </button>
                        <span className="text-[var(--text-muted)]">·</span>
                        <button
                          type="button"
                          onClick={() => setHfEndpoint('https://hf-mirror.com')}
                          className="font-medium text-[var(--accent-primary)] hover:underline"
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
                      className="font-mono-tabular w-full rounded-[var(--radius-control)] border border-[var(--border-strong)] bg-[var(--bg-surface)] px-3.5 py-2 text-[12px] text-[var(--text-primary)] placeholder:text-[var(--text-muted)]"
                    />
                  </div>
                </div>

                <button
                  type="button"
                  onClick={() => void handleGeneratePlan()}
                  disabled={planning}
                  className="sonic-btn-primary inline-flex h-10 w-full items-center justify-center gap-2 rounded-[var(--radius-pill)] text-[12px] font-medium disabled:opacity-55"
                >
                  {planning ? (
                    <SonicPulseLoader size="sm" tone="on-accent" label="در حال اعتبارسنجی" />
                  ) : (
                    <ShieldCheck className="h-3.5 w-3.5" aria-hidden="true" />
                  )}
                  اعتبارسنجی و آماده‌سازی دستور نصب{' '}
                  {installProfile === 'express' ? 'سریع (Express)' : 'کامل (Full)'} (موازی ۳× + SHA-256 + Resume)
                </button>
              </div>

              {planError && (
                <div
                  role="alert"
                  className="rounded-[var(--radius-card)] border border-[var(--status-err-border)] bg-[var(--status-err-soft)] px-4 py-3 text-[12px] text-[var(--status-err)]"
                >
                  {planError}
                </div>
              )}

              {planOutput && (
                <div className="space-y-2.5 rounded-[var(--radius-card)] border border-[var(--status-ok-border)] bg-[var(--status-ok-soft)] p-4">
                  <div className="flex items-center justify-between text-[12px]">
                    <span className="font-semibold text-[var(--status-ok)]">
                      پیکربندی دانلود ایزوله تایید شد (Resume + SHA-256)
                    </span>
                    <button
                      type="button"
                      onClick={() => handleCopyCommand(planOutput.cliPreview)}
                      className="inline-flex items-center gap-1 text-[11px] font-medium text-[var(--text-primary)] hover:text-[var(--accent-primary)]"
                    >
                      {copiedCmd ? <Check className="h-3 w-3" /> : <Copy className="h-3 w-3" />}
                      {copiedCmd ? 'کپی شد' : 'کپی دستور'}
                    </button>
                  </div>
                  <pre
                    dir="ltr"
                    className="font-mono-tabular overflow-x-auto rounded-[var(--radius-control)] border border-[var(--border-subtle)] bg-[var(--bg-code)] p-3 text-[11px] text-[var(--text-primary)]"
                  >
                    {planOutput.cliPreview}
                  </pre>
                </div>
              )}
            </div>
          )}

          {step === 'selftest' && (
            <div className="space-y-4">
              <div className="flex items-center justify-between gap-3 rounded-[var(--radius-card)] border border-[var(--border-subtle)] bg-[var(--bg-subtle)] p-4">
                <div>
                  <div className="text-[13px] font-semibold text-[var(--text-primary)]">
                    گیت ۵ تست خودکار پایان نصب
                  </div>
                  <p className="mt-0.5 text-[11px] text-[var(--text-secondary)]">
                    تست واقعی CUDA/cuDNN، انکود ۱ ثانیه‌ای FFmpeg، تخلیه VRAM، قفل 127.0.0.1 و Remotion
                  </p>
                </div>
                <button
                  type="button"
                  onClick={handleRunSelfTests}
                  disabled={runningSelfTest}
                  data-testid="run-selftest-btn"
                  className="sonic-btn-primary inline-flex h-9 shrink-0 items-center gap-1.5 rounded-[var(--radius-pill)] px-4 text-[12px] font-medium disabled:opacity-55"
                >
                  {runningSelfTest ? (
                    <SonicPulseLoader size="sm" tone="on-accent" label="در حال اجرای تست" />
                  ) : (
                    <Play className="h-3.5 w-3.5" aria-hidden="true" />
                  )}
                  {runningSelfTest ? 'در حال اجرا...' : 'اجرای ۵ تست خودکار'}
                </button>
              </div>

              {selfTestError && (
                <div
                  role="alert"
                  className="rounded-[var(--radius-card)] border border-[var(--status-err-border)] bg-[var(--status-err-soft)] px-4 py-3 text-[12px] text-[var(--status-err)]"
                >
                  {selfTestError}
                </div>
              )}

              {selfTestReport && (
                <div className="space-y-2" data-testid="selftest-results">
                  <div className="flex items-center justify-between px-1 text-[11px] text-[var(--text-secondary)]">
                    <span>
                      نتیجه:{' '}
                      <strong className="tabular-nums-fa font-semibold text-[var(--text-primary)]">
                        {selfTestReport.passedCount} از {selfTestReport.totalCount} تست با تیک سبز
                      </strong>
                    </span>
                    <span dir="ltr" className="font-mono-tabular">
                      {new Date(selfTestReport.ranAt).toLocaleTimeString('en-US', {
                        hour12: false,
                      })}
                    </span>
                  </div>

                  <div className="divide-y divide-[var(--border-subtle)] rounded-[var(--radius-card)] border border-[var(--border-subtle)] bg-[var(--bg-subtle)]">
                    {selfTestReport.gates.map((gate) => (
                      <div key={gate.id} className="flex items-start justify-between gap-3 px-4 py-3">
                        <div className="flex min-w-0 items-start gap-2.5">
                          {gate.status === 'pass' ? (
                            <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0 text-[var(--status-ok)]" />
                          ) : gate.status === 'warn' ? (
                            <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0 text-[var(--status-warn)]" />
                          ) : (
                            <XCircle className="mt-0.5 h-4 w-4 shrink-0 text-[var(--status-err)]" />
                          )}
                          <div className="min-w-0">
                            <div className="text-[12px] font-semibold text-[var(--text-primary)]">
                              {gate.title}
                            </div>
                            <p className="mt-0.5 text-[11px] leading-relaxed text-[var(--text-secondary)]">
                              {gate.detail}
                            </p>
                          </div>
                        </div>
                        <span
                          dir="ltr"
                          className="font-mono-tabular shrink-0 text-[10px] text-[var(--text-muted)]"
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
        <div className="flex shrink-0 items-center justify-between border-t border-[var(--border-subtle)] px-6 py-3.5 text-[12px]">
          <span className="text-[11px] text-[var(--text-muted)]">
            نصب در{' '}
            <span dir="ltr" className="font-mono-tabular text-[var(--text-secondary)]">
              %LOCALAPPDATA%\KineticStudio
            </span>{' '}
            (بدون نیاز به Admin)
          </span>
          <div className="flex items-center gap-2">
            {step === 'detect' && (
              <button
                type="button"
                onClick={() => setStep('provision')}
                className="sonic-btn-primary rounded-[var(--radius-pill)] px-4 py-1.5 font-medium"
              >
                مرحله بعد
              </button>
            )}
            {step === 'provision' && (
              <button
                type="button"
                onClick={() => setStep('selftest')}
                className="sonic-btn-primary rounded-[var(--radius-pill)] px-4 py-1.5 font-medium"
              >
                رفتن به ۵ تست خودکار
              </button>
            )}
            {step === 'selftest' && (
              <>
                {onOpenDiagnostics && (
                  <button
                    type="button"
                    data-testid="wizard-open-diagnostics-btn"
                    onClick={() => {
                      onClose();
                      onOpenDiagnostics();
                    }}
                    className="sonic-btn-primary rounded-[var(--radius-pill)] px-4 py-1.5 font-medium"
                  >
                    گزارش سلامت ۱۲ مرحله‌ای
                  </button>
                )}
                <button
                  type="button"
                  onClick={onClose}
                  className="rounded-[var(--radius-pill)] border border-[var(--border-strong)] bg-[var(--bg-subtle)] px-4 py-1.5 font-medium text-[var(--text-primary)] hover:bg-[var(--bg-hover)]"
                >
                  بازگشت به استودیو
                </button>
              </>
            )}
          </div>
        </div>
      </div>
    </div>
  );
};
