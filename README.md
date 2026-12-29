# کینتیک استودیو — پایپ‌لاین ۱۰۰٪ لوکال استخراج و موشن زیرنویس فارسی (ASUS ROG Strix G16 G614JU)

معماری تفکیک‌شده و ۱۰۰٪ لوکال برای استخراج دقیق زیرنویس فارسی، هم‌ترازی کلمه‌به‌کلمه (~۴۰ms)، بازبینی ۱۵ ثانیه‌ای (QA Gate) و رندر موشن کینتیک با انکود سخت‌افزاری **NVIDIA NVENC**؛ بهینه‌شده برای سخت‌افزار **ASUS ROG Strix G16 (G614JU · RTX 4050 6GB VRAM · 16GB RAM)**.

---

## ساختار مخزن (Multi-Service Local Architecture)

```text
.
├── asr-engine/                   # سرویس پایتون 3.11 ایزوله (CUDA 12.8 + uv)
│   ├── pyproject.toml            # وابستگی‌های faster-whisper, whisperx[fast], silero-vad, stable-ts (hazm اختیاری)
│   ├── requirements.txt          # نسخه pip/uv همراه با --extra-index-url cu128 (ضد بازنویسی PyTorch CPU)
│   ├── vram_guard.py             # تخلیه اجباری VRAM بین مراحل (سقف زیر ۴.۵ گیگابایت)
│   ├── persian_normalizer.py     # نرمال‌ساز فارسی بدون وابستگی (Regex + ZWNJ برای می/نمی/ها) + پشتیبانی اختیاری Hazm
│   ├── pipeline.py               # پایپ‌لاین ترتیبی CLI + حالت --realign-text با stable-ts
│   └── watch_folder.py           # رصد خودکار پوشه input/ و ارسال خروجی به output/
├── motion-studio/                # سرویس ایزوله رندر Remotion (Node + pnpm)
│   ├── package.json              # remotion + @remotion/captions
│   ├── remotion.config.ts        # قفل concurrency=2 برای رم ۱۶ گیگابایتی + ANGLE
│   ├── render-nvenc.mjs          # سرور HTTP محلی (Range 206) + رندر بدون Double Encoding (Lossless -> NVENC یا تک‌پاس)
│   └── src/
│       ├── index.ts
│       ├── Root.tsx              # calculateMetadata پویا + کامپوزیشن‌های PersianReel (9:16), PersianSquare (1:1), PersianWide (16:9)
│       └── PersianCaptionComposition.tsx
├── .claude/skills/               # ۳ اسکیل اختصاصی ایجنت در ریشه مخزن
│   ├── persian-rtl-captions/SKILL.md
│   ├── vram-6gb-orchestrator/SKILL.md
│   └── g614ju-render-profile/SKILL.md
├── scripts/                      # اسکریپت‌های چک سخت‌افزار و نصب خودکار
│   ├── check-env.ps1             # تست CUDA 12.8, torch.cuda, NVENC, libass, Python/uv, Node/pnpm در ویندوز ۱۱
│   ├── check-env.sh              # تست محیط در لینوکس / WSL2
│   └── setup-g614ju.ps1          # نصب یک‌مرحله‌ای با Python 3.11 + گیت تایید اجباری CUDA
├── input/                        # پوشه ورودی Watch Folder (ویدیوها در gitignore)
├── output/                       # پوشه خروجی ویدیوهای نهایی MP4 (ویدیوها در gitignore)
├── server.ts                     # سرور Express: پل اجرای لوکال asr-engine، رندر سرور-ساید FFmpeg NVENC/libass و Remotion
└── src/                          # رابط وب لوکال QA Gate، پیش‌نمایش زنده کینتیک و داشبورد بودجه VRAM
```

---

## پیش‌نیازهای سخت‌افزاری و نرم‌افزاری (G614JU)

1. **درایور جدید NVIDIA** + **CUDA Toolkit 12.8** (توصیه رسمی WhisperX) و `cuDNN 9`
2. **FFmpeg (Full Build)** با پشتیبانی از `h264_nvenc` / `hevc_nvenc` و `libass` (HarfBuzz RTL)
3. **Python 3.11** (توصیه‌شده برای سازگاری کامل با چرخ‌های ویندوز) + مدیر محیط **[uv](https://docs.astral.sh/uv/)**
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

اجرای اسکریپت نصب کامل در PowerShell (همراه با گیت تایید `torch.cuda.is_available()`):
```powershell
.\scripts\setup-g614ju.ps1
```

یا نصب دستی مرحله‌به‌مرحله:

### الف) نصب سرویس پایتون `asr-engine/` (ضد بازنویسی PyTorch CPU)
```powershell
cd asr-engine
uv venv --python 3.11
.\.venv\Scripts\Activate.ps1
uv pip install torch torchaudio --index-url https://download.pytorch.org/whl/cu128
uv pip install -r requirements.txt --extra-index-url https://download.pytorch.org/whl/cu128 --index-strategy unsafe-best-match

# تست اجباری: باید حتماً True برگرداند
.\.venv\Scripts\python.exe -c "import torch; print(torch.__version__, torch.cuda.is_available())"

# اختیاری (در صورت نبود، نرمال‌ساز داخلی فارسی ZWNJ به‌طور کامل عمل می‌کند):
# uv pip install hazm --extra-index-url https://download.pytorch.org/whl/cu128 --index-strategy unsafe-best-match

# اختیاری برای ویدیوهای دارای موزیک بلند:
# uv pip install "audio-separator[gpu]" --extra-index-url https://download.pytorch.org/whl/cu128 --index-strategy unsafe-best-match
```

### ب) نصب سرویس رندر `motion-studio/` و اسکیل‌های رسمی Remotion (در ریشه مخزن)
```powershell
cd motion-studio
pnpm install
cd ..

# نصب اسکیل رسمی Remotion در ریشه مخزن (کنار ۳ اسکیل اختصاصی .claude/skills/)
npx skills add remotion-dev/skills
```

### ج) اجرای وب‌استودیو لوکال (QA Gate + رندر سرور-ساید)
```powershell
npm install    # در ریشه ریپو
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

### رندر نهایی Remotion + انکود سخت‌افزاری NVENC (بدون Double Encoding و بدون کپی فایل ویدیو):
```powershell
node motion-studio\render-nvenc.mjs `
  --video input\reel.mp4 `
  --captions motion-studio\public\captions.json `
  --output output\reel-kinetic.mp4 `
  --composition PersianReel `
  --concurrency 2
```
- **استریم بدون کپی (HTTP Range 206):** اسکریپت `render-nvenc.mjs` ویدیوی محلی را از طریق یک سرور HTTP موقت روی `127.0.0.1` به `<OffthreadVideo>` تحویل می‌دهد (بدون خطای امنیتی `file://` و بدون کپی کردن فایل‌های چند گیگابایتی در `public/`).
- **بدون Double Encoding:** در صورت وجود GPU انویدیا، Remotion خروجی میانی **بدون افت (Lossless CRF 0 / ultrafast)** تولید کرده و فقط یک بار با `h264_nvenc` (و `-c:a copy`) انکود نهایی انجام می‌شود. برای رندر تک‌پاس مستقیم نیز می‌توان فلگ `--single-pass` را اضافه کرد.

### حالت خودکار Watch Folder (`input/` -> `output/`):
```powershell
.\asr-engine\.venv\Scripts\python.exe asr-engine\watch_folder.py --auto-render --concurrency 2
```

---

## ۴. تست دود سریع (Smoke Test روی G614JU)

یک ویدیوی ۱۵ تا ۳۰ ثانیه‌ای فارسی (شامل ۱–۲ کلمه انگلیسی و کمی موزیک) را در `input/reel.mp4` قرار دهید:
1. `.\scripts\check-env.ps1` را اجرا کنید و از سبز بودن GPU، CUDA، NVENC و `libass` مطمئن شوید.
2. `.\scripts\setup-g614ju.ps1` را اجرا کنید و مطمئن شوید گیت `CUDA available: True` با موفقیت رد می‌شود.
3. `pipeline.py` را روی `input\reel.mp4` اجرا کرده و هم‌زمان در **Task Manager → GPU** ببینید پیک VRAM زیر ۴.۵ گیگابایت می‌ماند و بین مراحل تخلیه می‌شود.
4. `render-nvenc.mjs` را اجرا کنید و هم‌گامی لب گوینده و نمایش صحیح حروف فارسی/انگلیسی (BiDi) را در `output\reel-kinetic.mp4` بررسی کنید.

---

## نکات حیاتی معماری ۱۰۰٪ لوکال

- **تخلیه اجباری VRAM:** ماژول `asr-engine/vram_guard.py` بین مراحل جداسازی وکال، `faster-whisper` و `WhisperX` به‌صورت خودکار مدل قبلی را آزاد و `torch.cuda.empty_cache()` را اجرا می‌کند.
- **سقف رم ۱۶ گیگابایت در Remotion:** فایل `motion-studio/remotion.config.ts` پارامتر `concurrency` را روی **۲** قفل کرده است.
- **موتورهای رندر سرور-ساید در `server.ts`:**
  - `POST /api/local/transcribe`: اجرای مستقیم `asr-engine/pipeline.py` روی فایل ویدیوی آپلودشده
  - `POST /api/local/render`: رندر واقعی MP4 روی سرور با **FFmpeg (`libass` + `h264_nvenc` / `libx264`)** یا **Remotion CLI (`render-nvenc.mjs`)**
  - `GET /api/system/preflight`: تشخیص زنده GPU، CUDA، NVENC، `libass`، پایتون و Remotion
- **عدم وابستگی اجباری به کلود:** هیچ فراخوانی اجباری به Gemini API وجود ندارد و تنظیم `GEMINI_API_KEY` در `.env` کاملاً اختیاری است.
