import React, { useMemo, useRef, useState } from 'react';
import { Check, Copy, Download, Film, Loader2, X } from 'lucide-react';
import type {
  AspectRatioId,
  CaptionPage,
  MotionStyleConfig,
  WordToken,
} from '../types/subtitle';
import {
  exportASS,
  exportRemotionJSON,
  exportSRT,
} from '../utils/captionChunker';
import { getCanvasDimensions, renderCompositeFrame } from '../utils/canvasRenderer';

interface ExportModalProps {
  open: boolean;
  onClose: () => void;
  title: string;
  aspectRatio: AspectRatioId;
  durationMs: number;
  words: WordToken[];
  pages: CaptionPage[];
  style: MotionStyleConfig;
  videoEl: HTMLVideoElement | null;
  hasVideo: boolean;
}

type ExportTab = 'video' | 'remotion' | 'srt' | 'ass';

function downloadTextFile(filename: string, content: string, mime: string) {
  const blob = new Blob([content], { type: mime });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  a.click();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

export const ExportModal: React.FC<ExportModalProps> = ({
  open,
  onClose,
  title,
  aspectRatio,
  durationMs,
  words,
  pages,
  style,
  videoEl,
  hasVideo,
}) => {
  const [activeTab, setActiveTab] = useState<ExportTab>('video');
  const [copiedTab, setCopiedTab] = useState<string | null>(null);
  const [isRendering, setIsRendering] = useState(false);
  const [renderProgress, setRenderProgress] = useState(0);
  const [renderError, setRenderError] = useState<string | null>(null);
  const [renderedVideoUrl, setRenderedVideoUrl] = useState<string | null>(null);
  const abortRef = useRef(false);

  const remotionJson = useMemo(() => exportRemotionJSON(words), [words]);
  const srtText = useMemo(() => exportSRT(pages), [pages]);
  const assText = useMemo(() => {
    const res =
      aspectRatio === '9:16'
        ? { width: 1080, height: 1920 }
        : aspectRatio === '1:1'
        ? { width: 1080, height: 1080 }
        : { width: 1920, height: 1080 };
    return exportASS(pages, style, res);
  }, [aspectRatio, pages, style]);

  if (!open) return null;

  const safeSlug = title.replace(/[^a-zA-Z0-9\u0600-\u06FF_-]+/g, '-').slice(0, 32) || 'kinetic-subtitles';

  const handleCopy = async (content: string, key: string) => {
    try {
      await navigator.clipboard.writeText(content);
      setCopiedTab(key);
      setTimeout(() => setCopiedTab(null), 1800);
    } catch {
      // Fallback ignored if clipboard blocked
    }
  };

  const handleBrowserVideoRender = async () => {
    setRenderError(null);
    setRenderedVideoUrl(null);
    abortRef.current = false;

    if (typeof MediaRecorder === 'undefined') {
      setRenderError('مرورگر شما از MediaRecorder برای خروجی مستقیم ویدیو پشتیبانی نمی‌کند. از خروجی JSON برای Remotion یا ASS برای FFmpeg استفاده کنید.');
      return;
    }

    const mimeCandidates = [
      'video/webm;codecs=vp9,opus',
      'video/webm;codecs=vp8,opus',
      'video/webm',
    ];
    const chosenMime = mimeCandidates.find((m) => MediaRecorder.isTypeSupported(m));
    if (!chosenMime) {
      setRenderError('کدک WebM در این مرورگر در دسترس نیست. لطفاً فایل JSON یا ASS را دانلود کنید.');
      return;
    }

    setIsRendering(true);
    setRenderProgress(0);

    try {
      const dims = getCanvasDimensions(aspectRatio);
      const offscreen = document.createElement('canvas');
      offscreen.width = dims.width * 2;
      offscreen.height = dims.height * 2;
      const ctx = offscreen.getContext('2d');
      if (!ctx) throw new Error('ساخت بوم رندر با خطا مواجه شد.');

      const stream = offscreen.captureStream(30);

      // Attach audio track from uploaded video if available
      if (hasVideo && videoEl) {
        const videoWithCapture = videoEl as HTMLVideoElement & {
          captureStream?: () => MediaStream;
        };
        if (typeof videoWithCapture.captureStream === 'function') {
          const vStream = videoWithCapture.captureStream();
          vStream.getAudioTracks().forEach((t) => stream.addTrack(t));
        }
      }

      const chunks: BlobPart[] = [];
      const recorder = new MediaRecorder(stream, {
        mimeType: chosenMime,
        videoBitsPerSecond: 4_500_000,
      });

      recorder.ondataavailable = (ev) => {
        if (ev.data.size > 0) chunks.push(ev.data);
      };

      const donePromise = new Promise<Blob>((resolve) => {
        recorder.onstop = () => resolve(new Blob(chunks, { type: chosenMime }));
      });

      recorder.start(200);

      const renderDurationMs = Math.min(durationMs, 60000);
      if (hasVideo && videoEl) {
        videoEl.currentTime = 0;
        await videoEl.play().catch(() => undefined);
      }

      const startWall = performance.now();

      await new Promise<void>((resolve) => {
        const step = () => {
          if (abortRef.current) {
            resolve();
            return;
          }
          const elapsed =
            hasVideo && videoEl && !videoEl.paused
              ? videoEl.currentTime * 1000
              : performance.now() - startWall;

          renderCompositeFrame({
            ctx,
            width: offscreen.width,
            height: offscreen.height,
            aspectRatio,
            videoEl,
            hasVideo,
            currentTimeMs: elapsed,
            pages,
            style,
            includeSafeZones: false,
          });

          setRenderProgress(Math.min(100, Math.round((elapsed / Math.max(1, renderDurationMs)) * 100)));

          if (elapsed >= renderDurationMs) {
            resolve();
          } else {
            requestAnimationFrame(step);
          }
        };
        requestAnimationFrame(step);
      });

      if (hasVideo && videoEl) {
        videoEl.pause();
      }
      recorder.stop();
      const blob = await donePromise;
      const url = URL.createObjectURL(blob);
      setRenderedVideoUrl(url);
      setRenderProgress(100);
    } catch (err) {
      setRenderError(err instanceof Error ? err.message : 'خطا در رندر ویدیو');
    } finally {
      setIsRendering(false);
    }
  };

  const activeTextContent =
    activeTab === 'remotion' ? remotionJson : activeTab === 'srt' ? srtText : assText;

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-labelledby="export-modal-title"
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/75 p-4 backdrop-blur-xs"
      onClick={onClose}
    >
      <div
        onClick={(e) => e.stopPropagation()}
        className="w-full max-w-2xl overflow-hidden rounded-xl border border-slate-800 bg-[#101521] shadow-2xl"
      >
        {/* Modal Header */}
        <div className="flex items-center justify-between border-b border-slate-800 px-5 py-4">
          <div>
            <h2 id="export-modal-title" className="text-base font-bold text-slate-50">
              خروجی ویدیو و فایل‌های پایپ‌لاین
            </h2>
            <p className="mt-0.5 text-xs text-slate-400">
              رندر مستقیم مرورگر یا خروجی استاندارد برای Remotion و FFmpeg NVENC روی G614JU
            </p>
          </div>
          <button
            type="button"
            onClick={() => {
              abortRef.current = true;
              onClose();
            }}
            aria-label="بستن پنجره خروجی"
            className="rounded-lg p-1.5 text-slate-400 transition-colors hover:bg-slate-800 hover:text-slate-100"
          >
            <X className="h-4 w-4" aria-hidden="true" />
          </button>
        </div>

        {/* Format Tabs */}
        <div
          role="tablist"
          aria-label="انتخاب فرمت خروجی"
          className="flex items-center gap-1 border-b border-slate-800 bg-[#0C1019] px-5 pt-2"
        >
          {(
            [
              { id: 'video', label: 'رندر ویدیو (WebM)' },
              { id: 'remotion', label: 'JSON برای Remotion' },
              { id: 'ass', label: 'ASS کارائوکه (FFmpeg)' },
              { id: 'srt', label: 'زیرنویس SRT' },
            ] as Array<{ id: ExportTab; label: string }>
          ).map((tab) => (
            <button
              key={tab.id}
              type="button"
              role="tab"
              aria-selected={activeTab === tab.id}
              onClick={() => setActiveTab(tab.id)}
              className={`whitespace-nowrap border-b-2 px-3.5 py-2.5 text-xs font-semibold transition-colors ${
                activeTab === tab.id
                  ? 'border-amber-400 text-amber-300'
                  : 'border-transparent text-slate-400 hover:text-slate-200'
              }`}
            >
              {tab.label}
            </button>
          ))}
        </div>

        {/* Body */}
        <div className="p-5">
          {activeTab === 'video' ? (
            <div className="space-y-4">
              <div className="rounded-lg border border-slate-800 bg-[#0B0E14] p-4">
                <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-slate-300">
                  <span className="font-semibold text-slate-100">
                    خروجی مستقیم بوم کینتیک (۲ برابر رزولوشن · ۳۰ فریم)
                  </span>
                  <span dir="ltr" className="font-mono-tabular text-slate-400">
                    {aspectRatio} · {(durationMs / 1000).toFixed(1)}s
                  </span>
                </div>
                <p className="mt-2 text-xs leading-relaxed text-slate-400">
                  تمامی انیمیشن‌های Spring، تایپوگرافی فارسی و هایلایت کلمات بدون حاشیه امن روی ویدیو کامپوزیت و ضبط می‌شوند. برای خروجی نهایی H.264/HEVC با انکودر سخت‌افزاری{' '}
                  <span dir="ltr" className="font-mono-tabular text-slate-200">
                    h264_nvenc
                  </span>{' '}
                  روی لپ‌تاپ خود، فایل JSON را در تب بعدی دریافت کنید.
                </p>

                {isRendering && (
                  <div className="mt-4 space-y-1.5">
                    <div className="flex items-center justify-between text-xs text-amber-300">
                      <span>در حال رندر فریم‌های کینتیک...</span>
                      <span dir="ltr" className="font-mono-tabular">
                        {renderProgress}%
                      </span>
                    </div>
                    <div className="h-2 w-full overflow-hidden rounded-full bg-slate-800">
                      <div
                        className="h-full bg-amber-400 transition-all duration-150"
                        style={{ width: `${renderProgress}%` }}
                      />
                    </div>
                  </div>
                )}

                {renderError && (
                  <p role="alert" className="mt-3 text-xs text-red-300">
                    {renderError}
                  </p>
                )}

                <div className="mt-4 flex flex-wrap items-center gap-3">
                  <button
                    type="button"
                    disabled={isRendering}
                    onClick={handleBrowserVideoRender}
                    className="inline-flex items-center gap-2 rounded-lg bg-amber-400 px-4 py-2 text-xs font-bold text-slate-950 transition-colors hover:bg-amber-300 disabled:opacity-50"
                  >
                    {isRendering ? (
                      <>
                        <Loader2 className="h-3.5 w-3.5 animate-spin" aria-hidden="true" />
                        در حال ضبط ویدیو...
                      </>
                    ) : (
                      <>
                        <Film className="h-3.5 w-3.5" aria-hidden="true" />
                        شروع رندر ویدیو در مرورگر
                      </>
                    )}
                  </button>

                  {renderedVideoUrl && (
                    <a
                      href={renderedVideoUrl}
                      download={`${safeSlug}.webm`}
                      className="inline-flex items-center gap-2 rounded-lg border border-emerald-500/50 bg-emerald-500/15 px-4 py-2 text-xs font-semibold text-emerald-300 transition-colors hover:bg-emerald-500/25"
                    >
                      <Download className="h-3.5 w-3.5" aria-hidden="true" />
                      دانلود فایل WebM آماده
                    </a>
                  )}
                </div>
              </div>
            </div>
          ) : (
            <div className="space-y-3">
              <div className="flex items-center justify-between gap-2 text-xs text-slate-400">
                <span>
                  {activeTab === 'remotion'
                    ? 'اسکیمای دقیق @remotion/captions آماده برای createTikTokStyleCaptions()'
                    : activeTab === 'ass'
                    ? 'فرمت ASS همراه با تگ‌های کارائوکه \\kf و ایزوله‌سازی RTL برای FFmpeg libass'
                    : 'فرمت استاندارد SubRip چانک‌شده برای موبایل (۲ تا ۴ کلمه در هر صفحه)'}
                </span>
                <div className="flex items-center gap-2 shrink-0">
                  <button
                    type="button"
                    onClick={() => handleCopy(activeTextContent, activeTab)}
                    className="inline-flex items-center gap-1.5 rounded-md border border-slate-700 bg-[#151D2B] px-3 py-1.5 text-xs font-medium text-slate-200 hover:bg-slate-800"
                  >
                    {copiedTab === activeTab ? (
                      <>
                        <Check className="h-3.5 w-3.5 text-emerald-400" aria-hidden="true" />
                        کپی شد
                      </>
                    ) : (
                      <>
                        <Copy className="h-3.5 w-3.5" aria-hidden="true" />
                        کپی متن
                      </>
                    )}
                  </button>

                  <button
                    type="button"
                    onClick={() => {
                      const ext =
                        activeTab === 'remotion' ? 'json' : activeTab === 'ass' ? 'ass' : 'srt';
                      downloadTextFile(
                        `${safeSlug}.${ext}`,
                        activeTextContent,
                        'text/plain;charset=utf-8'
                      );
                    }}
                    className="inline-flex items-center gap-1.5 rounded-md bg-amber-400 px-3 py-1.5 text-xs font-bold text-slate-950 hover:bg-amber-300"
                  >
                    <Download className="h-3.5 w-3.5" aria-hidden="true" />
                    دانلود فایل
                  </button>
                </div>
              </div>

              <pre
                dir="ltr"
                className="font-mono-tabular max-h-72 overflow-auto rounded-lg border border-slate-800 bg-[#080B10] p-3.5 text-left text-xs leading-relaxed text-slate-300"
              >
                {activeTextContent}
              </pre>
            </div>
          )}
        </div>
      </div>
    </div>
  );
};
