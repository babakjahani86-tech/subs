import React, { useCallback, useEffect, useState } from 'react';
import {
  Activity,
  AlertTriangle,
  Check,
  CheckCircle2,
  Copy,
  FileCode2,
  Play,
  X,
  XCircle,
} from 'lucide-react';
import type { DiagnosticReport, DiagnosticStatus } from '../types/subtitle';
import { apiFetch } from '../utils/apiClient';
import { SonicPulseLoader } from './SonicPulseLoader';

interface DiagnosticReportModalProps {
  open: boolean;
  onClose: () => void;
  autoRunOnOpen?: boolean;
}

function statusBadgeClass(status: DiagnosticStatus): string {
  if (status === 'PASS') {
    return 'border-[var(--status-ok-border)] bg-[var(--status-ok-soft)] text-[var(--status-ok)]';
  }
  if (status === 'WARN') {
    return 'border-[var(--status-warn-border)] bg-[var(--status-warn-soft)] text-[var(--status-warn)]';
  }
  return 'border-[var(--status-err-border)] bg-[var(--status-err-soft)] text-[var(--status-err)]';
}

function statusPersianLabel(status: DiagnosticStatus): string {
  if (status === 'PASS') return 'سالم';
  if (status === 'WARN') return 'هشدار محیطی';
  return 'باگ';
}

export const DiagnosticReportModal: React.FC<DiagnosticReportModalProps> = ({
  open,
  onClose,
  autoRunOnOpen = false,
}) => {
  const [report, setReport] = useState<DiagnosticReport | null>(null);
  const [markdown, setMarkdown] = useState<string>('');
  const [isLoading, setIsLoading] = useState(false);
  const [isRunning, setIsRunning] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [copied, setCopied] = useState(false);

  const runFullAudit = useCallback(async () => {
    setIsRunning(true);
    setError(null);
    try {
      const res = await apiFetch('/api/diagnostics/run', { method: 'POST' });
      const data = (await res.json()) as {
        report?: DiagnosticReport;
        markdown?: string;
        error?: string;
      };
      if (!res.ok || !data.report) {
        throw new Error(data.error || 'خطا در اجرای تست ۱۲ مرحله‌ای سیستم');
      }
      setReport(data.report);
      setMarkdown(data.markdown || '');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'خطا در اجرای خودآزمایی');
    } finally {
      setIsRunning(false);
    }
  }, []);

  const loadExistingOrRun = useCallback(async () => {
    if (autoRunOnOpen) {
      await runFullAudit();
      return;
    }
    setIsLoading(true);
    setError(null);
    try {
      const res = await apiFetch('/api/diagnostics/report');
      if (res.ok) {
        const data = (await res.json()) as {
          exists?: boolean;
          report?: DiagnosticReport | null;
          markdown?: string;
        };
        if (data.exists && data.report) {
          setReport(data.report);
          setMarkdown(data.markdown || '');
          setIsLoading(false);
          return;
        }
      }
    } catch {
      // fall through to live audit
    } finally {
      setIsLoading(false);
    }
    await runFullAudit();
  }, [autoRunOnOpen, runFullAudit]);

  useEffect(() => {
    if (!open) return;
    void loadExistingOrRun();
  }, [open, loadExistingOrRun]);

  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [open, onClose]);

  const handleCopyReport = async () => {
    const content = markdown || (report ? JSON.stringify(report, null, 2) : '');
    if (!content) return;
    try {
      await navigator.clipboard.writeText(content);
      setCopied(true);
      setTimeout(() => setCopied(false), 1800);
    } catch {
      // ignore clipboard restrictions
    }
  };

  if (!open) return null;

  const busy = isLoading || isRunning;

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-labelledby="diagnostic-modal-title"
      className="fixed inset-0 z-50 flex items-center justify-center bg-[var(--bg-scrim)] p-4"
      onClick={onClose}
    >
      <div
        onClick={(e) => e.stopPropagation()}
        data-testid="diagnostic-report-modal"
        className="sonic-surface sonic-animate-in flex max-h-[88vh] w-full max-w-[740px] flex-col overflow-hidden rounded-[var(--radius-panel)] shadow-[var(--shadow-popover)]"
      >
        {/* Header */}
        <div className="flex shrink-0 items-center justify-between border-b border-[var(--border-subtle)] px-6 py-4">
          <div className="flex items-center gap-2.5">
            <span className="flex h-8 w-8 items-center justify-center rounded-[var(--radius-control)] bg-[var(--accent-soft)] text-[var(--accent-primary)]">
              <Activity className="h-4 w-4" aria-hidden="true" />
            </span>
            <div>
              <h2
                id="diagnostic-modal-title"
                className="text-[15px] font-semibold text-[var(--text-primary)]"
              >
                گزارش سلامت و خودآزمایی ۱۲ مرحله‌ای
              </h2>
              <p className="text-[11px] text-[var(--text-secondary)]">
                بررسی کامل بیلد، GPU/CUDA، رندر FFmpeg/Remotion، دیزاین صورتی، امنیت و بسته‌بندی ویندوز ۱۱
              </p>
            </div>
          </div>

          <button
            type="button"
            onClick={onClose}
            aria-label="بستن گزارش سلامت"
            className="inline-flex h-8 w-8 items-center justify-center rounded-[var(--radius-control)] border border-[var(--border-subtle)] bg-[var(--bg-subtle)] text-[var(--text-secondary)] hover:bg-[var(--bg-hover)] hover:text-[var(--text-primary)]"
          >
            <X className="h-4 w-4" aria-hidden="true" />
          </button>
        </div>

        {/* Body */}
        <div className="flex-1 overflow-y-auto px-6 py-4 space-y-4">
          {error && (
            <div
              role="alert"
              className="rounded-[var(--radius-card)] border border-[var(--status-err-border)] bg-[var(--status-err-soft)] px-4 py-3 text-[12px] text-[var(--status-err)]"
            >
              {error}
            </div>
          )}

          {busy && !report && (
            <div className="flex flex-col items-center justify-center gap-3 py-14 text-center">
              <SonicPulseLoader size="md" tone="accent" label="در حال اجرای ۱۲ مرحله تست خودکار" />
              <div className="text-[13px] font-medium text-[var(--text-primary)]">
                در حال اجرای ۱۲ تست واقعی سیستم و تولید گزارش...
              </div>
              <p className="text-[11px] text-[var(--text-secondary)]">
                تست FFmpeg/libass، API فونت، امنیت توکن، Path Traversal، دیزاین‌سیستم و پکیج ویندوز
              </p>
            </div>
          )}

          {report && (
            <>
              {/* Summary Strip */}
              <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5">
                <div className="rounded-[var(--radius-card)] border border-[var(--status-ok-border)] bg-[var(--status-ok-soft)] px-3.5 py-2.5">
                  <div className="text-[11px] text-[var(--text-secondary)]">تست‌های سالم (PASS)</div>
                  <div
                    data-testid="diag-pass-count"
                    className="tabular-nums-fa mt-0.5 text-[18px] font-bold text-[var(--status-ok)]"
                  >
                    {report.counts.pass}
                  </div>
                </div>
                <div className="rounded-[var(--radius-card)] border border-[var(--status-warn-border)] bg-[var(--status-warn-soft)] px-3.5 py-2.5">
                  <div className="text-[11px] text-[var(--text-secondary)]">هشدار محیطی (WARN)</div>
                  <div
                    data-testid="diag-warn-count"
                    className="tabular-nums-fa mt-0.5 text-[18px] font-bold text-[var(--status-warn)]"
                  >
                    {report.counts.warn}
                  </div>
                </div>
                <div className="rounded-[var(--radius-card)] border border-[var(--status-err-border)] bg-[var(--status-err-soft)] px-3.5 py-2.5">
                  <div className="text-[11px] text-[var(--text-secondary)]">باگ‌های یافت‌شده (FAIL)</div>
                  <div
                    data-testid="diag-fail-count"
                    className="tabular-nums-fa mt-0.5 text-[18px] font-bold text-[var(--status-err)]"
                  >
                    {report.counts.fail}
                  </div>
                </div>
                <div className="rounded-[var(--radius-card)] border border-[var(--border-subtle)] bg-[var(--bg-subtle)] px-3.5 py-2.5">
                  <div className="text-[11px] text-[var(--text-secondary)]">زمان کل اجرا</div>
                  <div
                    dir="ltr"
                    className="font-mono-tabular mt-0.5 text-right text-[16px] font-semibold text-[var(--text-primary)]"
                  >
                    {(report.totalDurationMs / 1000).toFixed(2)}s
                  </div>
                </div>
              </div>

              {/* 12 Checks List */}
              <div
                data-testid="diagnostic-checks-list"
                className="divide-y divide-[var(--border-subtle)] rounded-[var(--radius-card)] border border-[var(--border-subtle)] bg-[var(--bg-subtle)]"
              >
                {report.checks.map((check) => (
                  <div key={check.id} className="px-4 py-3 space-y-1.5">
                    <div className="flex items-start justify-between gap-3">
                      <div className="flex min-w-0 items-start gap-2.5">
                        {check.status === 'PASS' ? (
                          <CheckCircle2
                            className="mt-0.5 h-4 w-4 shrink-0 text-[var(--status-ok)]"
                            aria-hidden="true"
                          />
                        ) : check.status === 'WARN' ? (
                          <AlertTriangle
                            className="mt-0.5 h-4 w-4 shrink-0 text-[var(--status-warn)]"
                            aria-hidden="true"
                          />
                        ) : (
                          <XCircle
                            className="mt-0.5 h-4 w-4 shrink-0 text-[var(--status-err)]"
                            aria-hidden="true"
                          />
                        )}
                        <div className="min-w-0">
                          <div className="flex flex-wrap items-center gap-2">
                            <span className="tabular-nums-fa text-[11px] font-medium text-[var(--text-muted)]">
                              {check.index}.
                            </span>
                            <span className="text-[12px] font-semibold text-[var(--text-primary)]">
                              {check.title}
                            </span>
                            <span
                              className={`inline-flex items-center rounded-[var(--radius-pill)] border px-2 py-0.5 text-[10px] font-semibold ${statusBadgeClass(
                                check.status
                              )}`}
                            >
                              {check.status} · {statusPersianLabel(check.status)}
                            </span>
                          </div>
                          <p className="mt-1 text-[11px] leading-relaxed text-[var(--text-secondary)]">
                            {check.summary}
                          </p>
                        </div>
                      </div>

                      <span
                        dir="ltr"
                        className="font-mono-tabular shrink-0 text-[10px] text-[var(--text-muted)]"
                      >
                        {check.durationMs}ms
                      </span>
                    </div>

                    {(check.error || check.remediation || check.file) && check.status !== 'PASS' && (
                      <div className="mr-6 rounded-[var(--radius-control)] border border-[var(--border-subtle)] bg-[var(--bg-surface)] px-3 py-2 text-[11px] space-y-1">
                        {check.file && (
                          <div className="flex items-center gap-1.5 text-[var(--text-muted)]">
                            <FileCode2 className="h-3 w-3 shrink-0" aria-hidden="true" />
                            <span>فایل مرتبط:</span>
                            <span dir="ltr" className="font-mono-tabular text-[var(--text-primary)]">
                              {check.file}
                            </span>
                          </div>
                        )}
                        {check.error && (
                          <div className="text-[var(--status-err)] break-words">
                            علت: {check.error}
                          </div>
                        )}
                        {check.remediation && (
                          <div className="text-[var(--text-secondary)]">
                            پیشنهاد رفع: {check.remediation}
                          </div>
                        )}
                      </div>
                    )}
                  </div>
                ))}
              </div>
            </>
          )}
        </div>

        {/* Footer */}
        <div className="flex shrink-0 flex-wrap items-center justify-between gap-2 border-t border-[var(--border-subtle)] px-6 py-3.5 text-[12px]">
          <div className="text-[11px] text-[var(--text-muted)]">
            {report ? (
              <span>
                ذخیره‌شده در{' '}
                <span dir="ltr" className="font-mono-tabular text-[var(--text-secondary)]">
                  {report.reportPaths.markdown}
                </span>
              </span>
            ) : (
              <span>آماده اجرای تست ۱۲ مرحله‌ای</span>
            )}
          </div>

          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={handleCopyReport}
              disabled={!report}
              data-testid="copy-diagnostics-btn"
              className="inline-flex h-8 items-center gap-1.5 rounded-[var(--radius-pill)] border border-[var(--border-strong)] bg-[var(--bg-subtle)] px-3.5 text-[11px] font-medium text-[var(--text-primary)] hover:bg-[var(--bg-hover)] disabled:opacity-45"
            >
              {copied ? <Check className="h-3.5 w-3.5 text-[var(--status-ok)]" /> : <Copy className="h-3.5 w-3.5" />}
              {copied ? 'گزارش کپی شد' : 'کپی گزارش برای دیباگ'}
            </button>

            <button
              type="button"
              onClick={() => void runFullAudit()}
              disabled={busy}
              data-testid="rerun-diagnostics-btn"
              className="sonic-btn-primary inline-flex h-8 items-center gap-1.5 rounded-[var(--radius-pill)] px-4 text-[11px] font-medium disabled:opacity-55"
            >
              {busy ? (
                <SonicPulseLoader size="sm" tone="on-accent" label="در حال اجرا" />
              ) : (
                <Play className="h-3.5 w-3.5" aria-hidden="true" />
              )}
              {busy ? 'در حال تست...' : 'اجرای مجدد تست‌ها'}
            </button>
          </div>
        </div>
      </div>
    </div>
  );
};
