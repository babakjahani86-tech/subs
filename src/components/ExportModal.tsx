import React, { useMemo, useRef, useState } from 'react';
import {
  Check,
  CheckCircle2,
  Copy,
  Cpu,
  Download,
  Film,
  Loader2,
  Server,
  X,
} from 'lucide-react';
import type {
  AspectRatioId,
  CaptionPage,
  LocalPreflightStatus,
  MotionStyleConfig,
  ServerRenderResult,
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
  videoFile: File | null;
  hasVideo: boolean;
  preflight: LocalPreflightStatus | null;
  remotionConcurrency: number;
}

type ExportTab = 'server-mp4' | 'remotion' | 'ass' | 'srt' | 'browser-webm';

function downloadTextFile(filename: string, content: string, mime: string) {
  const blob = new Blob([content], { type: mime });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  a.click();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

async function fileToBase64(file: File): Promise<string> {
  const buf = await file.arrayBuffer();
  const bytes = new Uint8Array(buf);
  let binary = '';
  const chunkSize = 0x8000;
  for (let i = 0; i < bytes.length; i += chunkSize) {
    binary += String.fromCharCode(...bytes.subarray(i, i + chunkSize));
  }
  return btoa(binary);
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
  videoFile,
  hasVideo,
  preflight,
  remotionConcurrency,
}) => {
  const [activeTab, setActiveTab] = useState<ExportTab>('server-mp4');
  const [serverEngine, setServerEngine] = useState<'ffmpeg-libass' | 'remotion-nvenc'>('ffmpeg-libass');
  const [copiedTab, setCopiedTab] = useState<string | null>(null);

  // Server-side MP4 render state
  const [isServerRendering, setIsServerRendering] = useState(false);
  const [serverRenderError, setServerRenderError] = useState<string | null>(null);
  const [serverResult, setServerResult] = useState<ServerRenderResult | null>(null);

  // Secondary browser WebM preview render state
  const [isBrowserRendering, setIsBrowserRendering] = useState(false);
  const [renderProgress, setRenderProgress] = useState(0);
  const [browserRenderError, setBrowserRenderError] = useState<string | null>(null);
  const [renderedVideoUrl, setRenderedVideoUrl] = useState<string | null>(null);
  const abortRef = useRef(false);

  const remotionJson = useMemo(() => exportRemotionJSON(words), [words]);
  const srtText = useMemo(() => exportSRT(pages), [pages]);
  const assText = useMemo(() => {
    const res =
      aspectRatio === '9:16'
        ? { width: 720, height: 1280 }
        : aspectRatio === '1:1'
        ? { width: 720, height: 720 }
        : { width: 1280, height: 720 };
    return exportASS(pages, style, res);
  }, [aspectRatio, pages, style]);

  if (!open) return null;

  const safeSlug =
    title.replace(/[^a-zA-Z0-9\u0600-\u06FF_-]+/g, '-').slice(0, 32) || 'kinetic-subtitles';

  const handleCopy = async (content: string, key: string) => {
    try {
      await navigator.clipboard.writeText(content);
      setCopiedTab(key);
      setTimeout(() => setCopiedTab(null), 1800);
    } catch {
      // ignore clipboard errors
    }
  };

  const handleServerMp4Render = async () => {
    setIsServerRendering(true);
    setServerRenderError(null);
    setServerResult(null);

    try {
      let videoBase64: string | undefined;
      let videoExt = 'mp4';

      if (videoFile) {
        if (videoFile.size > 55 * 1024 * 1024) {
          throw new Error(
            'حجم فایل ویدیو بالای ۵۵ مگابایت است. برای ویدیوهای سنگین، فایل را در پوشه input/ قرار داده و اسکریپت watch_folder.py یا render-nvenc.mjs را اجرا کنید.'
          );
        }
        videoBase64 = await fileToBase64(videoFile);
        videoExt = videoFile.name.split('.').pop()?.toLowerCase() || 'mp4';
      }

      const res = await fetch('/api/local/render', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          engine: serverEngine,
          assContent: assText,
          remotionCaptionsJson: remotionJson,
          styleConfig: style,
          aspectRatio,
          durationMs,
          fps: style.fps,
          videoBase64,
          videoExt,
          concurrency: remotionConcurrency,
        }),
      });

      const data = (await res.json()) as ServerRenderResult & { error?: string };
      if (!res.ok) {
        throw new Error(data.error || 'خطا در رندر سرور-ساید ویدیو');
      }
      setServerResult(data);
    } catch (err) {
      setServerRenderError(err instanceof Error ? err.message : 'خطا در رندر MP4');
    } finally {
      setIsServerRendering(false);
    }
  };

  const handleBrowserVideoRender = async () => {
    setBrowserRenderError(null);
    setRenderedVideoUrl(null);
    abortRef.current = false;

    if (typeof MediaRecorder === 'undefined') {
      setBrowserRenderError('مرورگر از MediaRecorder پشتیبانی نمی‌کند. از تب رندر سرور-ساید MP4 استفاده کنید.');
      return;
    }

    const mimeCandidates = ['video/webm;codecs=vp9,opus', 'video/webm;codecs=vp8,opus', 'video/webm'];
    const chosenMime = mimeCandidates.find((m) => MediaRecorder.isTypeSupported(m));
    if (!chosenMime) {
      setBrowserRenderError('کدک WebM در این مرورگر در دسترس نیست.');
      return;
    }

    setIsBrowserRendering(true);
    setRenderProgress(0);

    try {
      const dims = getCanvasDimensions(aspectRatio);
      const offscreen = document.createElement('canvas');
      offscreen.width = dims.width * 2;
      offscreen.height = dims.height * 2;
      const ctx = offscreen.getContext('2d');
      if (!ctx) throw new Error('ساخت بوم رندر با خطا مواجه شد.');

      const stream = offscreen.captureStream(30);
      if (hasVideo && videoEl) {
        const videoWithCapture = videoEl as HTMLVideoElement & { captureStream?: () => MediaStream };
        if (typeof videoWithCapture.captureStream === 'function') {
          videoWithCapture.captureStream().getAudioTracks().forEach((t) => stream.addTrack(t));
        }
      }

      const chunks: BlobPart[] = [];
      const recorder = new MediaRecorder(stream, { mimeType: chosenMime, videoBitsPerSecond: 4_500_000 });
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
          if (elapsed >= renderDurationMs) resolve();
          else requestAnimationFrame(step);
        };
        requestAnimationFrame(step);
      });

      if (hasVideo && videoEl) videoEl.pause();
      recorder.stop();
      const blob = await donePromise;
      setRenderedVideoUrl(URL.createObjectURL(blob));
      setRenderProgress(100);
    } catch (err) {
      setBrowserRenderError(err instanceof Error ? err.message : 'خطا در رندر مرورگر');
    } finally {
      setIsBrowserRendering(false);
    }
  };

  const activeTextContent =
    activeTab === 'remotion' ? remotionJson : activeTab === 'srt' ? srtText : assText;

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-labelledby="export-modal-title"
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/80 p-4"
      onClick={onClose}
    >
      <div
        onClick={(e) => e.stopPropagation()}
        className="w-full max-w-2xl overflow-hidden rounded-xl border border-slate-800 bg-[#101521] shadow-2xl"
      >
        {/* Header */}
        <div className="flex items-center justify-between border-b border-slate-800 px-5 py-4">
          <div>
            <h2 id="export-modal-title" className="text-base font-bold text-slate-50">
              رندر سرور-ساید MP4 و خروجی پایپ‌لاین لوکال
            </h2>
            <p className="mt-0.5 text-xs text-slate-400">
              رندر مستقیم روی سرور با FFmpeg (NVENC/libass) یا Remotion CLI بدون افت فریم مرورگر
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

        {/* Tabs */}
        <div
          role="tablist"
          aria-label="انتخاب فرمت خروجی"
          className="flex flex-wrap items-center gap-1 border-b border-slate-800 bg-[#0C1019] px-5 pt-2"
        >
          {(
            [
              { id: 'server-mp4', label: 'رندر سرور-ساید MP4' },
              { id: 'remotion', label: 'JSON برای Remotion' },
              { id: 'ass', label: 'ASS کارائوکه (FFmpeg)' },
              { id: 'srt', label: 'زیرنویس SRT' },
              { id: 'browser-webm', label: 'پیش‌نمایش WebM' },
            ] as Array<{ id: ExportTab; label: string }>
          ).map((tab) => (
            <button
              key={tab.id}
              type="button"
              role="tab"
              aria-selected={activeTab === tab.id}
              onClick={() => setActiveTab(tab.id)}
              className={`whitespace-nowrap border-b-2 px-3 py-2.5 text-xs font-semibold transition-colors ${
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
          {activeTab === 'server-mp4' && (
            <div className="space-y-4">
              {/* Engine Selector */}
              <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                <button
                  type="button"
                  aria-pressed={serverEngine === 'ffmpeg-libass'}
                  onClick={() => setServerEngine('ffmpeg-libass')}
                  className={`rounded-lg border p-3.5 text-right transition-colors ${
                    serverEngine === 'ffmpeg-libass'
                      ? 'border-amber-400/70 bg-amber-400/10 text-slate-50'
                      : 'border-slate-800 bg-[#0B0E14] text-slate-300 hover:border-slate-700'
                  }`}
                >
                  <div className="flex items-center justify-between text-xs font-bold">
                    <span className="inline-flex items-center gap-1.5">
                      <Server className="h-3.5 w-3.5 text-amber-400" aria-hidden="true" />
                      FFmpeg libass + NVENC
                    </span>
                    <span className="text-[11px] font-medium text-emerald-400">
                      {preflight?.ffmpeg.available ? 'آماده اجرا' : 'بررسی FFmpeg'}
                    </span>
                  </div>
                  <p className="mt-1.5 text-[11px] leading-relaxed text-slate-400">
                    سوزاندن مستقیم زیرنویس کارائوکه فارسی با موتور HarfBuzz؛ استفاده خودکار از{' '}
                    <span dir="ltr" className="font-mono-tabular text-slate-200">
                      {preflight?.ffmpeg.hasNvenc ? 'h264_nvenc' : 'libx264'}
                    </span>
                  </p>
                </button>

                <button
                  type="button"
                  aria-pressed={serverEngine === 'remotion-nvenc'}
                  onClick={() => setServerEngine('remotion-nvenc')}
                  className={`rounded-lg border p-3.5 text-right transition-colors ${
                    serverEngine === 'remotion-nvenc'
                      ? 'border-amber-400/70 bg-amber-400/10 text-slate-50'
                      : 'border-slate-800 bg-[#0B0E14] text-slate-300 hover:border-slate-700'
                  }`}
                >
                  <div className="flex items-center justify-between text-xs font-bold">
                    <span className="inline-flex items-center gap-1.5">
                      <Cpu className="h-3.5 w-3.5 text-amber-400" aria-hidden="true" />
                      Remotion CLI (motion-studio)
                    </span>
                    <span
                      className={`text-[11px] font-medium ${
                        preflight?.motionStudio.remotionInstalled
                          ? 'text-emerald-400'
                          : 'text-slate-500'
                      }`}
                    >
                      {preflight?.motionStudio.remotionInstalled ? 'نصب‌شده' : 'نیاز به pnpm install'}
                    </span>
                  </div>
                  <p className="mt-1.5 text-[11px] leading-relaxed text-slate-400">
                    رندر کینتیک Spring با Chromium (
                    <span dir="ltr" className="font-mono-tabular text-slate-200">
                      --concurrency={remotionConcurrency}
                    </span>
                    ) و پاس نهایی NVENC
                  </p>
                </button>
              </div>

              {/* Action & Result */}
              <div className="rounded-lg border border-slate-800 bg-[#0B0E14] p-4 space-y-3">
                <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-slate-400">
                  <span>
                    منبع ویدیو:{' '}
                    <strong className="text-slate-200">
                      {videoFile ? videoFile.name : 'بوم استودیویی تیره (حالت نمونه)'}
                    </strong>
                  </span>
                  <span dir="ltr" className="font-mono-tabular text-slate-300">
                    {aspectRatio} · {style.fps}fps · {(durationMs / 1000).toFixed(1)}s
                  </span>
                </div>

                {serverRenderError && (
                  <p
                    role="alert"
                    className="rounded-md border border-red-500/30 bg-red-950/40 px-3 py-2 text-xs text-red-200"
                  >
                    {serverRenderError}
                  </p>
                )}

                {serverResult && (
                  <div className="rounded-lg border border-emerald-500/30 bg-emerald-950/25 p-3 text-xs space-y-1.5">
                    <div className="flex items-center gap-1.5 font-semibold text-emerald-300">
                      <CheckCircle2 className="h-4 w-4" aria-hidden="true" />
                      رندر MP4 سرور-ساید با موفقیت انجام شد
                    </div>
                    <div className="flex flex-wrap items-center gap-2 text-slate-300">
                      <span dir="ltr" className="font-mono-tabular">
                        {serverResult.encoderUsed}
                      </span>
                      <span aria-hidden="true">·</span>
                      <span dir="ltr" className="font-mono-tabular">
                        {(serverResult.sizeBytes / 1024).toFixed(1)} KB
                      </span>
                      <span aria-hidden="true">·</span>
                      <span dir="ltr" className="font-mono-tabular text-slate-400">
                        {serverResult.outputFilePath}
                      </span>
                    </div>
                  </div>
                )}

                <div className="flex flex-wrap items-center gap-3 pt-1">
                  <button
                    type="button"
                    disabled={isServerRendering}
                    onClick={handleServerMp4Render}
                    className="inline-flex items-center gap-2 rounded-lg bg-amber-400 px-4 py-2 text-xs font-bold text-slate-950 transition-colors hover:bg-amber-300 disabled:opacity-50"
                  >
                    {isServerRendering ? (
                      <>
                        <Loader2 className="h-3.5 w-3.5 animate-spin" aria-hidden="true" />
                        در حال رندر MP4 روی سرور...
                      </>
                    ) : (
                      <>
                        <Film className="h-3.5 w-3.5" aria-hidden="true" />
                        شروع رندر MP4 روی سرور
                      </>
                    )}
                  </button>

                  {serverResult && (
                    <a
                      href={serverResult.downloadUrl}
                      download={`${safeSlug}.mp4`}
                      className="inline-flex items-center gap-2 rounded-lg border border-emerald-500/50 bg-emerald-500/15 px-4 py-2 text-xs font-semibold text-emerald-300 transition-colors hover:bg-emerald-500/25"
                    >
                      <Download className="h-3.5 w-3.5" aria-hidden="true" />
                      دانلود فایل MP4 نهایی
                    </a>
                  )}
                </div>
              </div>
            </div>
          )}

          {activeTab === 'browser-webm' && (
            <div className="rounded-lg border border-slate-800 bg-[#0B0E14] p-4 space-y-3">
              <p className="text-xs leading-relaxed text-slate-400">
                خروجی سریع WebM داخل مرورگر صرفاً برای اشتراک پیش‌نمایش است؛ برای خروجی نهایی بدون افت فریم و با انکودر سخت‌افزاری RTX 4050 از تب «رندر سرور-ساید MP4» استفاده کنید.
              </p>

              {isBrowserRendering && (
                <div className="space-y-1.5">
                  <div className="flex items-center justify-between text-xs text-amber-300">
                    <span>در حال ضبط پیش‌نمایش بوم...</span>
                    <span dir="ltr" className="font-mono-tabular">
                      {renderProgress}%
                    </span>
                  </div>
                  <div className="h-2 w-full overflow-hidden rounded-full bg-slate-800">
                    <div className="h-full bg-amber-400" style={{ width: `${renderProgress}%` }} />
                  </div>
                </div>
              )}

              {browserRenderError && (
                <p role="alert" className="text-xs text-red-300">
                  {browserRenderError}
                </p>
              )}

              <div className="flex flex-wrap items-center gap-3">
                <button
                  type="button"
                  disabled={isBrowserRendering}
                  onClick={handleBrowserVideoRender}
                  className="inline-flex items-center gap-2 rounded-lg border border-slate-700 bg-[#151D2B] px-4 py-2 text-xs font-semibold text-slate-200 hover:bg-slate-800 disabled:opacity-50"
                >
                  {isBrowserRendering ? (
                    <>
                      <Loader2 className="h-3.5 w-3.5 animate-spin" aria-hidden="true" />
                      در حال ضبط...
                    </>
                  ) : (
                    <>
                      <Film className="h-3.5 w-3.5" aria-hidden="true" />
                      ضبط پیش‌نمایش WebM
                    </>
                  )}
                </button>

                {renderedVideoUrl && (
                  <a
                    href={renderedVideoUrl}
                    download={`${safeSlug}-preview.webm`}
                    className="inline-flex items-center gap-2 rounded-lg border border-emerald-500/50 bg-emerald-500/15 px-4 py-2 text-xs font-semibold text-emerald-300"
                  >
                    <Download className="h-3.5 w-3.5" aria-hidden="true" />
                    دانلود پیش‌نمایش WebM
                  </a>
                )}
              </div>
            </div>
          )}

          {(activeTab === 'remotion' || activeTab === 'ass' || activeTab === 'srt') && (
            <div className="space-y-3">
              <div className="flex items-center justify-between gap-2 text-xs text-slate-400">
                <span>
                  {activeTab === 'remotion'
                    ? 'اسکیمای دقیق @remotion/captions برای پوشه motion-studio/public/captions.json'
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
