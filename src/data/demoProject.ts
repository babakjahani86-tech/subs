import type {
  MotionPresetId,
  MotionStyleConfig,
  PipelineConfig,
  ProjectState,
  RepoEntry,
  RoadmapStep,
} from '../types/subtitle';

export const MOTION_PRESETS: Array<{
  id: MotionPresetId;
  name: string;
  description: string;
}> = [
  {
    id: 'kinetic-box',
    name: 'هایلایت متحرک',
    description: 'باکس رنگی با انیمیشن Spring روی کلمه فعال (استایل ریلز)',
  },
  {
    id: 'word-pop',
    name: 'زوم پویا',
    description: 'بزرگ‌نمایی و تغییر رنگ کلمه جاری با کمرنگ شدن کلمات بعدی',
  },
  {
    id: 'editorial-clean',
    name: 'تایپوگرافی برند',
    description: 'نوار خوانای تیره با نمایش دقیق کلمات و تاکید روی واژه‌های کلیدی',
  },
  {
    id: 'fluorescent-sweep',
    name: 'کارائوکه پیوسته',
    description: 'پرش عمودی نرم و روشن شدن مرحله‌ای کلمات هم‌گام با صدا',
  },
  {
    id: 'hook-impact',
    name: 'پاپ کلمه کلیدی',
    description: 'بزرگ‌تر شدن خودکار کلمات کلیدی و اصطلاحات فنی برای قلاب ریلز',
  },
];

export const DEFAULT_STYLE_CONFIG: MotionStyleConfig = {
  preset: 'kinetic-box',
  fontFamily: 'Vazirmatn',
  fontSize: 64,
  verticalPosition: 74,
  textColor: '#FDF2F8',
  activeColor: '#F472B6',
  emphasisColor: '#F43F8E',
  boxColor: '#F472B6',
  strokeWidth: 3,
  activeScale: 1.14,
  maxWordsPerPage: 3,
  maxCharsPerPage: 22,
  pauseSplitMs: 420,
  showSafeZones: true,
  fps: 30,
};

export const DEFAULT_PIPELINE_CONFIG: PipelineConfig = {
  gpuModel: 'rtx4050-6gb',
  systemRamGb: 16,
  whisperModel: 'large-v3-int8',
  useVocalSeparation: false,
  useSileroVad: true,
  useWhisperXAlign: true,
  useLocalLlmQa: false,
  sequentialVramCleanup: true,
  renderEngine: 'remotion-nvenc',
  remotionConcurrency: 2,
};

/**
 * Deterministic demo Persian project grounded in the user's ROG Strix G16 (G614JU) workflow.
 * Intentionally includes 3 raw ASR imperfections (Arabic ي / missing ZWNJ) so the user can
 * immediately experience the 1-click Hazm QA Gate normalization!
 */
export const DEMO_PROJECT: ProjectState = {
  title: 'ریلز تست پایپ‌لاین لوکال G614JU',
  aspectRatio: '9:16',
  durationMs: 14800,
  lastNormalizedAt: null,
  style: DEFAULT_STYLE_CONFIG,
  words: [
    { id: 'd-1', text: 'روی', startMs: 220, endMs: 520, confidence: 0.98 },
    { id: 'd-2', text: 'لپتاپ', startMs: 540, endMs: 960, confidence: 0.95 },
    { id: 'd-3', text: 'ROG', startMs: 990, endMs: 1320, confidence: 0.97, highlight: true },
    { id: 'd-4', text: 'Strix', startMs: 1340, endMs: 1690, confidence: 0.96, highlight: true },
    { id: 'd-5', text: 'G614JU', startMs: 1710, endMs: 2240, confidence: 0.94, highlight: true },
    { id: 'd-6', text: 'میتونید', startMs: 2650, endMs: 3120, confidence: 0.93 },
    { id: 'd-7', text: 'زیرنویس', startMs: 3150, endMs: 3650, confidence: 0.99 },
    { id: 'd-8', text: 'موشن', startMs: 3680, endMs: 4080, confidence: 0.97, highlight: true },
    { id: 'd-9', text: 'فارسي', startMs: 4110, endMs: 4620, confidence: 0.92 },
    { id: 'd-10', text: 'رو', startMs: 4650, endMs: 4860, confidence: 0.99 },
    { id: 'd-11', text: 'کاملاً', startMs: 4890, endMs: 5350, confidence: 0.96 },
    { id: 'd-12', text: 'لوکال', startMs: 5380, endMs: 5840, confidence: 0.98, highlight: true },
    { id: 'd-13', text: 'بسازید.', startMs: 5870, endMs: 6380, confidence: 0.97 },
    { id: 'd-14', text: 'کافیه', startMs: 6850, endMs: 7260, confidence: 0.95 },
    { id: 'd-15', text: 'با', startMs: 7290, endMs: 7490, confidence: 0.99 },
    { id: 'd-16', text: 'WhisperX', startMs: 7520, endMs: 8160, confidence: 0.95, highlight: true },
    { id: 'd-17', text: 'تایمینگ', startMs: 8190, endMs: 8680, confidence: 0.94 },
    { id: 'd-18', text: 'کلمه', startMs: 8710, endMs: 9020, confidence: 0.97 },
    { id: 'd-19', text: 'دقیق', startMs: 9050, endMs: 9480, confidence: 0.98, highlight: true },
    { id: 'd-20', text: 'بگیرید', startMs: 9510, endMs: 10040, confidence: 0.96 },
    { id: 'd-21', text: 'و', startMs: 10420, endMs: 10580, confidence: 0.99 },
    { id: 'd-22', text: 'بعد', startMs: 10610, endMs: 10940, confidence: 0.98 },
    { id: 'd-23', text: 'از', startMs: 10970, endMs: 11180, confidence: 0.99 },
    { id: 'd-24', text: 'تخلیه', startMs: 11210, endMs: 11680, confidence: 0.95 },
    { id: 'd-25', text: 'VRAM', startMs: 11710, endMs: 12220, confidence: 0.97, highlight: true },
    { id: 'd-26', text: 'با', startMs: 12250, endMs: 12440, confidence: 0.99 },
    { id: 'd-27', text: 'Remotion', startMs: 12470, endMs: 13090, confidence: 0.96, highlight: true },
    { id: 'd-28', text: 'و', startMs: 13120, endMs: 13270, confidence: 0.99 },
    { id: 'd-29', text: 'NVENC', startMs: 13300, endMs: 13840, confidence: 0.98, highlight: true },
    { id: 'd-30', text: 'رندر', startMs: 13870, endMs: 14240, confidence: 0.97 },
    { id: 'd-31', text: 'بگیرید.', startMs: 14270, endMs: 14720, confidence: 0.98 },
  ],
};

export const REPO_ANALYSIS_DATA: RepoEntry[] = [
  {
    id: 'faster-whisper',
    layer: 'موتور ASR',
    repo: 'SYSTRAN/faster-whisper',
    url: 'https://github.com/SYSTRAN/faster-whisper',
    verdict: 'primary',
    verdictLabel: 'انتخاب اصلی',
    vramFootprint: '2.5 GB (int8_float16)',
    g614juNotes: 'پیاده‌سازی CTranslate2؛ تا ۴ برابر سریع‌تر از Whisper اصلی و اجرای روان large-v3 زیر ۳ گیگابایت VRAM روی RTX 4050.',
  },
  {
    id: 'whisperx',
    layer: 'تایمینگ کلمه',
    repo: 'm-bain/whisperX',
    url: 'https://github.com/m-bain/whisperX',
    verdict: 'primary',
    verdictLabel: 'انتخاب اصلی',
    vramFootprint: '1.4 GB (فاز Alignment)',
    g614juNotes: 'پردازش دسته‌ای سریع با VAD، پشتیبانی Context-Aware Batching و Forced Alignment دقیق تا ~۴۰ میلی‌ثانیه روی لب گوینده.',
  },
  {
    id: 'wav2vec2-fa',
    layer: 'مدل Alignment فارسی',
    repo: 'm3hrdadfi/wav2vec2-large-xlsr-persian-v3',
    url: 'https://huggingface.co/m3hrdadfi/wav2vec2-large-xlsr-persian-v3',
    verdict: 'primary',
    verdictLabel: 'انتخاب اصلی',
    vramFootprint: '1.2 GB (16kHz Mono)',
    g614juNotes: 'استانداردترین مدل فاین‌تیون‌شده فارسی روی Common Voice برای قفل کردن دقیق تایم‌استمپ‌ها در WhisperX.',
  },
  {
    id: 'silero-vad',
    layer: 'پاک‌سازی سکوت',
    repo: 'snakers4/silero-vad',
    url: 'https://github.com/snakers4/silero-vad',
    verdict: 'primary',
    verdictLabel: 'انتخاب اصلی',
    vramFootprint: '< 0.1 GB (CPU/GPU)',
    g614juNotes: 'مدل ۲ مگابایتی با لایسنس MIT؛ حذف سکوت و جلوگیری از توهم متنی Whisper در بخش‌های بی‌کلام و موزیک.',
  },
  {
    id: 'audio-separator',
    layer: 'جداسازی وکال',
    repo: 'nomadkaraoke/python-audio-separator',
    url: 'https://github.com/nomadkaraoke/python-audio-separator',
    verdict: 'primary',
    verdictLabel: 'انتخاب اصلی',
    vramFootprint: '1.6 GB (Chunked)',
    g614juNotes: 'اجرای مدل‌های UVR/MDX/Demucs با پارامتر حیاتی chunk_duration برای جلوگیری از خطای OOM روی کارت ۶ گیگابایتی.',
  },
  {
    id: 'hazm',
    layer: 'نرمال‌سازی فارسی',
    repo: 'roshan-research/hazm',
    url: 'https://github.com/roshan-research/hazm',
    verdict: 'primary',
    verdictLabel: 'انتخاب اصلی',
    vramFootprint: '0 GB (CPU)',
    g614juNotes: 'اصلاح خودکار نیم‌فاصله (ZWNJ)، یکسان‌سازی ی/ک عربی و فارسی و پاک‌سازی اعراب پیش از ارسال به موتور موشن.',
  },
  {
    id: 'remotion',
    layer: 'موتور موشن‌گرافیک',
    repo: 'remotion-dev/remotion',
    url: 'https://github.com/remotion-dev/remotion',
    verdict: 'primary',
    verdictLabel: 'انتخاب اصلی',
    vramFootprint: '1.5 GB (NVENC)',
    g614juNotes: 'رندر با React و Chromium (پشتیبانی بی‌نقص از RTL، فونت Vazirmatn و ترکیب انگلیسی)؛ روی ۱۶GB رم concurrency روی ۲ تا ۳ قفل شود.',
  },
  {
    id: 'remotion-skills',
    layer: 'اسکیل‌های ایجنت',
    repo: 'remotion-dev/skills',
    url: 'https://github.com/remotion-dev/skills',
    verdict: 'primary',
    verdictLabel: 'انتخاب اصلی',
    vramFootprint: '0 GB (Dev Tool)',
    g614juNotes: 'اسکیل‌های رسمی /remotion-captions و /remotion-markup برای تولید کدهای استاندارد انیمیشن بدون خطای تایمینگ.',
  },
  {
    id: 'stable-ts',
    layer: 'هم‌ترازی مجدد',
    repo: 'jianfch/stable-ts',
    url: 'https://github.com/jianfch/stable-ts',
    verdict: 'complement',
    verdictLabel: 'مکمل کلیدی',
    vramFootprint: '2.2 GB',
    g614juNotes: 'مزیت کلیدی دستور --align text.txt: پس از اصلاح دستی متن فارسی، تایم‌استمپ‌ها بدون نیاز به مدل جداگانه دوباره قفل می‌شوند.',
  },
  {
    id: 'template-tiktok',
    layer: 'قالب پایه کینتیک',
    repo: 'remotion-dev/template-tiktok',
    url: 'https://github.com/remotion-dev/template-tiktok',
    verdict: 'complement',
    verdictLabel: 'مکمل کلیدی',
    vramFootprint: '0 GB (Boilerplate)',
    g614juNotes: 'الگوی رسمی صفحه‌بندی کلمه‌به‌کلمه؛ باید اتصال پیش‌فرض whisper.cpp آن حذف شده و مستقیم JSON خروجی پایتون را بخواند.',
  },
  {
    id: 'pycaps',
    layer: 'جایگزین پایتونی',
    repo: 'francozanardi/pycaps',
    url: 'https://github.com/francozanardi/pycaps',
    verdict: 'alternative',
    verdictLabel: 'جایگزین',
    vramFootprint: '0.8 GB (Playwright)',
    g614juNotes: 'رندر زیرنویس با پایتون و CSS/Playwright؛ گزینه مناسب اگر نخواهید وارد اکوسیستم React/Node شوید (هنوز در فاز آلفا).',
  },
  {
    id: 'whisper-standalone',
    layer: 'تست سریع ویندوز',
    repo: 'Purfview/whisper-standalone-win',
    url: 'https://github.com/Purfview/whisper-standalone-win',
    verdict: 'alternative',
    verdictLabel: 'جایگزین',
    vramFootprint: '2.8 GB',
    g614juNotes: 'فایل اجرایی آماده Faster-Whisper-XXL همراه با MDX23 داخلی برای تست سریع بدون درگیری با نصب پایتون و CUDA.',
  },
  {
    id: 'rejected-repos',
    layer: 'ریپوهای نامناسب',
    repo: 'whisper.cpp / KillerSubtitles / VideoCaptioner',
    url: 'https://github.com/ggml-org/whisper.cpp',
    verdict: 'rejected',
    verdictLabel: 'ردشده',
    vramFootprint: 'نامتناسب با این معماری',
    g614juNotes: 'whisper.cpp برای Apple Silicon بهینه است نه RTX 4050؛ KillerSubtitles به API کلود وابسته است؛ VideoCaptioner موشن محدودی دارد.',
  },
];

export const ROADMAP_STEPS: RoadmapStep[] = [
  {
    stepNumber: 1,
    title: 'راه‌اندازی زیرساخت GPU و تفکیک محیط‌ها',
    subtitle: 'پیش‌نیاز: درایور جدید انویدیا و CUDA 12.8',
    description:
      'نصب درایور گرافیک، CUDA Toolkit 12.8، FFmpeg با پشتیبانی NVENC، ابزار uv و Node.js LTS. جداسازی کامل پروژه به دو سرویس ایزوله asr-engine (پایتون) و motion-studio (Remotion) برای جلوگیری از تداخل وابستگی‌ها.',
    deliverables: ['CUDA 12.8 + cuDNN 9', 'FFmpeg h264_nvenc', 'ایزوله‌سازی uv و pnpm'],
  },
  {
    stepNumber: 2,
    title: 'ساخت هسته استخراج صدا، ASR و Alignment دقیق',
    subtitle: 'سقف مصرف مجاز: زیر ۴.۵ گیگابایت VRAM',
    description:
      'اجرای ترتیبی: تبدیل به WAV مونو ۱۶ کیلوهرتز با FFmpeg، فیلتر Silero VAD، جداسازی وکال تکه‌تکه در صورت موزیک بلند، اجرای faster-whisper (large-v3 · int8_float16)، تخلیه اجباری VRAM و سپس هم‌ترازی دقیق فارسی با WhisperX.',
    deliverables: ['تخلیه اجباری torch.cuda.empty_cache()', 'مدل wav2vec2 فارسی', 'خروجی JSON سازگار با @remotion/captions'],
  },
  {
    stepNumber: 3,
    title: 'لایه نرمال‌سازی فارسی و دروازه کنترل کیفیت (QA Gate)',
    subtitle: 'ارتقای دقت متن از ~۹۲٪ به ۱۰۰٪',
    description:
      'عبور JSON از Hazm برای اصلاح نیم‌فاصله‌ها و حروف عربی، سپس بازبینی ۱۵ تا ۲۰ ثانیه‌ای غلط‌های املایی و اصطلاحات انگلیسی در ادیتور وب (همین استودیو!) بدون بر هم زدن تایم‌استمپ‌ها.',
    deliverables: ['قواعد Hazm و نیم‌فاصله', 'بازبینی ۱۵ ثانیه‌ای Human-in-the-Loop', 'قفل مجدد تایمینگ با stable-ts'],
  },
  {
    stepNumber: 4,
    title: 'نصب اسکیل‌های Remotion و کتابخانه موشن فارسی',
    subtitle: 'محدودیت رم ۱۶ گیگ: concurrency بین ۲ تا ۳',
    description:
      'نصب پکیج رسمی remotion-dev/skills به‌همراه ۳ اسکیل اختصاصی فارسی و مدیریت VRAM، و پیاده‌سازی ۵ تمپلیت کینتیک آماده با فونت Vazirmatn/Peyda و فیزیک Spring.',
    deliverables: ['persian-rtl-captions skill', 'vram-6gb-orchestrator skill', 'g614ju-render-profile skill'],
  },
  {
    stepNumber: 5,
    title: 'یکپارچه‌سازی Watch Folder و انکود سخت‌افزاری NVENC',
    subtitle: 'تست استرس روی ویدیوی ۱ و ۵ دقیقه‌ای',
    description:
      'اسکریپت Orchestrator روی پوشه input/ که به‌محض انداختن ویدیو، استخراج و سینک را انجام داده، صفحه تایید متن را باز می‌کند و پس از تایید، خروجی نهایی را با انکودر نسل هشتم h264_nvenc ذخیره می‌نماید.',
    deliverables: ['رصد خودکار پوشه input/', 'انکود سخت‌افزاری h264_nvenc', 'پایش رم و سینک لب گوینده'],
  },
];
