# کینتیک استودیو — پایپ‌لاین ۱۰۰٪ لوکال استخراج و موشن زیرنویس فارسی (ASUS ROG Strix G16 G614JU)

معماری تفکیک‌شده و ۱۰۰٪ لوکال برای استخراج دقیق زیرنویس فارسی، هم‌ترازی کلمه‌به‌کلمه (~۴۰ms)، بازبینی ۱۵ ثانیه‌ای (QA Gate) و رندر موشن کینتیک با انکود سخت‌افزاری **NVIDIA NVENC**؛ بهینه‌شده برای سخت‌افزار **ASUS ROG Strix G16 (G614JU · RTX 4050 6GB VRAM · 16GB RAM)**.

---

## ساختار مخزن (Multi-Service Local Architecture)

```text
.
├── asr-engine/                   # سرویس پایتون ایزوله (CUDA 12.8 + uv)
│   ├── pyproject.toml            # وابستگی‌های faster-whisper, whisperx[fast], silero-vad, hazm, stable-ts
│   ├── requirements.txt          # نسخه pip/uv
│   ├── vram_guard.py             # تخلیه اجباری VRAM بین مراحل (سقف زیر ۴.۵ گیگابایت)
│   ├── persian_normalizer.py     # نرمال‌سازی Hazm، نیم‌فاصله (ZWNJ) و اسکیمای @remotion/captions
│   ├── pipeline.py               # پایپ‌لاین ترتیبی CLI + حالت --realign-text با stable-ts
│   └── watch_folder.py           # رصد خودکار پوشه input/ و ارسال خروجی به output/
├── motion-studio/                # سرویس ایزوله رندر Remotion (Node + pnpm)
│   ├── package.json              # remotion + @remotion/captions
│   ├── remotion.config.ts        # قفل concurrency=2 برای رم ۱۶ گیگابایتی + ANGLE
│   ├── render-nvenc.mjs          # رندر Remotion + پاس نهایی h264_nvenc انویدیا
│   └── src/
│       ├── index.ts
│       ├── Root.tsx              # کامپوزیشن‌های PersianReel (9:16), PersianSquare (1:1), PersianWide (16:9)
│       └── PersianCaptionComposition.tsx
├── .claude/skills/               # ۳ اسکیل اختصاصی ایجنت برای توسعه بدون خطا
│   ├── persian-rtl-captions/SKILL.md
│   ├── vram-6gb-orchestrator/SKILL.md
│   └── g614ju-render-profile/SKILL.md
├── scripts/                      # اسکریپت‌های چک سخت‌افزار و نصب خودکار
│   ├── check-env.ps1             # تست CUDA 12.8, NVENC, libass, Python/uv, Node/pnpm در ویندوز ۱۱
│   ├── check-env.sh              # تست محیط در لینوکس / WSL2
│   └── setup-g614ju.ps1          # نصب یک‌مرحله‌ای asr-engine و motion-studio روی G614JU
├── input/                        # پوشه ورودی Watch Folder
├── output/                       # پوشه خروجی ویدیوهای نهایی MP4
├── server.ts                     # سرور Express: پل اجرای لوکال asr-engine، رندر سرور-ساید FFmpeg NVENC/libass و Remotion
└── src/                          # رابط وب لوکال QA Gate، پیش‌نمایش زنده کینتیک و داشبورد بودجه VRAM
```

---

## پیش‌نیازهای سخت‌افزاری و نرم‌افزاری (G614JU)

1. **درایور جدید NVIDIA** + **CUDA Toolkit 12.8** (توصیه رسمی WhisperX) و `cuDNN 9`
2. **FFmpeg (Full Build)** با پشتیبانی از `h264_nvenc` / `hevc_nvenc` و `libass` (HarfBuzz RTL)
3. **Python 3.11 یا 3.12** + مدیر محیط **[uv](https://docs.astral.sh/uv/)**
4. **Node.js 20/22 LTS** + **pnpm**

### ۱. بررسی خودکار پیش‌نیازها (Preflight Check)

در ویندوز ۱۱ (PowerShell):
```powershell
.\scripts\check-env.ps1
```

در لینوکس / WSL2:
```bash
chmod +x scripts/check-env.sh && ./scripts/check-env.sh
```

---

## ۲. نصب سریع و تفکیک محیط‌ها روی G614JU

اجرای اسکریپت نصب کامل در PowerShell:
```powershell
.\scripts\setup-g614ju.ps1
```

یا نصب دستی مرحله‌به‌مرحله:

### الف) نصب سرویس پایتون `asr-engine/`
```powershell
cd asr-engine
uv venv --python 3.12
.\.venv\Scripts\Activate.ps1
uv pip install torch torchaudio --index-url https://download.pytorch.org/whl/cu128
uv pip install -r requirements.txt
# اختیاری برای ویدیوهای دارای موزیک بلند:
uv pip install "audio-separator[gpu]"
```

### ب) نصب سرویس رندر `motion-studio/` و اسکیل‌های رسمی Remotion
```powershell
cd motion-studio
pnpm install
npx skills add remotion-dev/skills
```

### ج) اجرای وب‌استودیو لوکال (QA Gate + رندر سرور-ساید)
```powershell
pnpm install   # یا npm install در ریشه ریپو
npm run dev    # باز شدن روی http://localhost:3000
```

---

## ۳. اجرای مستقیم پایپ‌لاین لوکال از خط فرمان

### استخراج و هم‌ترازی دقیق کلمه‌به‌کلمه فارسی:
```powershell
.\asr-engine\.venv\Scripts\python.exe asr-engine\pipeline.py `
  --input input\reel.mp4 `
  --output motion-studio\public\captions.json `
  --model large-v3 `
  --compute-type int8_float16
```

### هم‌ترازی مجدد پس از اصلاح دستی متن فارسی (`stable-ts`):
```powershell
.\asr-engine\.venv\Scripts\python.exe asr-engine\pipeline.py `
  --input input\reel.mp4 `
  --output motion-studio\public\captions.json `
  --realign-text input\corrected.txt
```

### رندر نهایی Remotion + انکود سخت‌افزاری NVENC:
```powershell
node motion-studio\render-nvenc.mjs `
  --video input\reel.mp4 `
  --captions motion-studio\public\captions.json `
  --output output\reel-kinetic.mp4 `
  --composition PersianReel `
  --concurrency 2
```

### حالت خودکار Watch Folder (`input/` -> `output/`):
```powershell
.\asr-engine\.venv\Scripts\python.exe asr-engine\watch_folder.py --auto-render --concurrency 2
```

---

## نکات حیاتی برای پایداری روی ۶ گیگابایت VRAM و ۱۶ گیگابایت رم

- **تخلیه اجباری VRAM:** ماژول `asr-engine/vram_guard.py` بین مراحل جداسازی وکال، `faster-whisper` و `WhisperX` به‌صورت خودکار مدل قبلی را آزاد و `torch.cuda.empty_cache()` را اجرا می‌کند تا مصرف پیک زیر ۴.۵ گیگابایت بماند.
- **سقف رم ۱۶ گیگابایت در Remotion:** فایل `motion-studio/remotion.config.ts` پارامتر `concurrency` را روی **۲** قفل کرده است تا تب‌های Chromium رم را پر نکنند.
- **موتورهای رندر سرور-ساید در `server.ts`:**
  - `POST /api/local/transcribe`: اجرای مستقیم `asr-engine/pipeline.py` روی فایل ویدیوی آپلودشده
  - `POST /api/local/render`: رندر واقعی MP4 روی سرور با **FFmpeg (`libass` + `h264_nvenc` / `libx264`)** یا **Remotion CLI (`render-nvenc.mjs`)**
  - `GET /api/system/preflight`: تشخیص زنده GPU، CUDA، NVENC، `libass`، پایتون و Remotion
- **عدم وابستگی به کلود:** تنظیم `GEMINI_API_KEY` در `.env` کاملاً اختیاری است و برای کار ۱۰۰٪ آفلاین روی RTX 4050 نیازی به هیچ کلید API ابری نیست.
