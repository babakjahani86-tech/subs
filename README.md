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
├── desktop/                      # پوسته دسکتاپ امن Electron (KineticStudio.exe) و Provisioner ایزوله
│   ├── main.mjs                  # پورت آزاد 127.0.0.1، توکن ۲۵۶ بیتی، CSP/Sandbox و بستن درخت پروسس‌ها
│   ├── preload.cjs               # پل حداقلی contextBridge بدون دسترسی Node.js
│   ├── provisioner.mjs           # دانلودر ایزوله با Resume، پروکسی، آینه HF و تایید SHA-256
│   ├── runtime-manifest.json     # فهرست رسمی HTTPS و SHA-256 ابزارهای runtime/
│   ├── electron-builder.json     # تنظیمات بیلد خروجی dist-installer/KineticStudio-Setup.exe
│   └── package.json
├── installer/                    # نصب‌کننده ویندوز NSIS
│   └── kinetic-studio.nsi        # نصب بدون Admin در %LOCALAPPDATA%\KineticStudio + ساخت uninstall.exe
├── public/fonts/                 # فونت‌های ۱۰۰٪ آفلاین فارسی (.woff2: Vazirmatn, Lalezar, JetBrains Mono)
├── scripts/                      # اسکریپت‌های چک سخت‌افزار، نصب و بیلد .exe
│   ├── build-exe.mjs             # بیلد کامل dist/ + dist-server/server.mjs + KineticStudio-Setup.exe
│   ├── check-env.ps1             # تست CUDA 12.8, torch.cuda, NVENC, libass, Python/uv, Node/pnpm در ویندوز ۱۱
│   ├── check-env.sh              # تست محیط در لینوکس / WSL2
│   └── setup-g614ju.ps1          # نصب یک‌مرحله‌ای با Python 3.11 + گیت تایید اجباری CUDA
├── input/                        # پوشه ورودی Watch Folder (ویدیوها در gitignore)
├── output/                       # پوشه خروجی ویدیوهای نهایی MP4 (ویدیوها در gitignore)
├── server.ts                     # سرور Express سخت‌سازی‌شده (فقط 127.0.0.1 + X-Kinetic-Token + ffprobe)
└── src/                          # رابط Apple Liquid Glass، ویرایشگر QA Gate و جادوگر نصب/تست خودکار
```

---

## پیش‌نیازهای سخت‌افزاری و نرم‌افزاری (G614JU)

1. **درایور جدید NVIDIA** + **CUDA Toolkit 12.8** (توصیه رسمی WhisperX) و `cuDNN 9`
2. **FFmpeg (Full Build)** با پشتیبانی از `h264_nvenc` / `hevc_nvenc` و `libass` (HarfBuzz RTL)
3. **Python 3.11** (توصیه‌شده برای سازگاری کامل با چرخ‌های ویندوز) + مدیر محیط **[uv](https://docs.astral.sh/uv/)**
4. **Node.js 20/22 LTS** + **pnpm**

---

## ۱. بیلد نسخه دسکتاپ ویندوز (`KineticStudio-Setup.exe`) و `uninstall.exe`

برای ساخت نصب‌کننده آماده ویندوز ۱۱ (خروجی در `dist-installer/KineticStudio-Setup.exe`):

```powershell
# ۱. نصب وابستگی‌های ریشه
pnpm install

# ۲. بیلد فرانت‌اند (dist/)، سرور Production (dist-server/server.mjs) و نصب‌کننده NSIS
pnpm run build:exe
```

### ویژگی‌های نصب‌کننده و حذف کامل (`uninstall.exe`)
- **نصب بدون نیاز به Administrator:** در مسیر `%LOCALAPPDATA%\KineticStudio` نصب می‌شود (امنیت بالاتر و بدون خطای دسترسی ویندوز ۱۱).
- **حجم بهینه نصب‌کننده (~۱۰۰ تا ۲۵۰ مگابایت):** پوشه‌های `asr-engine/.venv`، `runtime/`، `input/` و `output/` در فایل نصب بسته‌بندی نمی‌شوند و پس از نصب توسط جادوگر ایزوله دانلود می‌گردند (کاملاً زیر سقف ۲ گیگابایتی NSIS).
- **ساخت خودکار `uninstall.exe` در ریشه پوشه نصب** + ثبت در `Windows Settings → Apps` + شورتکات دسکتاپ و Start Menu.
- **حذف تمیز و واقعی:** هنگام اجرای `uninstall.exe` ابتدا تمام پروسس‌های باز (`KineticStudio.exe`، `node`، `python`، `ffmpeg`، `chromium`) بسته می‌شوند و از کاربر پرسیده می‌شود آیا **مدل‌های هوش مصنوعی دانلودشده و محیط پایتون (`.venv` و `runtime/`، حدود ۶ گیگابایت)** نیز به‌طور کامل پاک شوند.
- **هشدار عادی Windows SmartScreen:** به دلیل نبود گواهی امضای دیجیتال تجاری (Code Signing)، نمایش پیام `Windows protected your PC` در اولین اجرا طبیعی است و با کلیک روی `More info → Run anyway` اجرا می‌شود.

---

## ۲. حالت دو-فازی اینترنت و جادوگر نصب و تست خودکار

1. **فاز اول (نصب و دانلود یک‌باره با اینترنت):** از طریق **«جادوگر نصب و ۵ تست خودکار»** داخل برنامه (یا اجرای مستقیم `node desktop/provisioner.mjs`) ابزارهای مفقود (`uv`، `Python 3.11 + PyTorch CUDA 12.8`، `Node.js Portable`، `FFmpeg NVENC+libass`) و مدل‌های فارسی داخل پوشه ایزوله `runtime/` دانلود می‌شوند.
   - پشتیبانی کامل از **پروکسی سیستم (`HTTPS_PROXY`)**، **آینه Hugging Face (`HF_ENDPOINT`)**، **ادامه دانلود (Resume)** و **تایید SHA-256** قبل از استخراج.
2. **فاز دوم (استفاده روزمره ۱۰۰٪ آفلاین):** پس از نصب یک‌باره، تمام فونت‌های `.woff2` (`Vazirmatn` و `Lalezar` در `public/fonts/` و `motion-studio/public/fonts/`)، استخراج زیرنویس و رندر موشن بدون نیاز به اینترنت و بدون ارسال هیچ داده‌ای به خارج از لپ‌تاپ اجرا می‌شوند.
3. **گیت ۵ تست خودکار پایان نصب (`POST /api/system/selftest`):**
   - تست `torch.cuda.is_available()` و لود `cuDNN 9`
   - تست انکود ۱ ثانیه‌ای واقعی FFmpeg با `h264_nvenc` (یا `libx264`) و فیلتر `libass`
   - تست آزادسازی حافظه گرافیکی `asr-engine/vram_guard.py`
   - تست سلامت سرور `127.0.0.1` و تایید مسدودسازی ۴۰۳ بدون هدر `X-Kinetic-Token`
   - تست رندر ۱ فریم نمونه با `Remotion`

---

## ۳. لایه‌های امنیتی پیاده‌سازی‌شده

- **محدودسازی مطلق شبکه روی `127.0.0.1`:** هم `server.ts` و هم سرور موقت Range 206 در `motion-studio/render-nvenc.mjs` صرفاً روی `127.0.0.1` با پورت آزاد بالا می‌آیند (هرگز `0.0.0.0`).
- **محافظت در برابر CSRF و DNS Rebinding:** تولید توکن ۲۵۶ بیتی تصادفی در هر اجرا (`X-Kinetic-Token`) با مقایسه Constant-Time روی تمام مسیرهای `/api/*` و اعتبارسنجی دقیق هدرهای `Host` و `Origin` (بدون Wildcard CORS).
- **جلوگیری از Command Injection:** حذف کامل `exec()`، `execSync()` و `shell: true` در کل سرور، اسکریپت رندر و دسکتاپ؛ تمامی فراخوانی‌ها صرفاً با `spawn`/`execFile` و آرایه آرگومان (`shell: false`).
- **جلوگیری از Path Traversal:** قفل کردن تمام مسیرهای آپلود، دانلود و سرور Range 206 با `path.resolve` و `fs.realpathSync` در پوشه‌های مجاز.
- **اعتبارسنجی فایل‌های ویدیو/صوت با `ffprobe`** و Escape کامل مسیر `.ass` در فیلتر FFmpeg.
- **تایید HTTPS + SHA-256** برای تمامی دانلودهای Bootstrapper.
- **سخت‌سازی Electron:** فعال بودن `contextIsolation: true`، `nodeIntegration: false`، `sandbox: true`، `Content-Security-Policy` سخت‌گیرانه و بستن کامل درخت پروسس‌های فرزند (`taskkill /T /F`) هنگام خروج.

---

## ۴. بررسی پیش‌نیازها و اجرای خط فرمان (PowerShell)

```powershell
# بررسی سریع سخت‌افزار
.\scripts\check-env.ps1

# نصب سریع محیط GPU روی ویندوز ۱۱
.\scripts\setup-g614ju.ps1

# اجرای حالت پوشه خودکار (Watch Folder)
.\asr-engine\.venv\Scripts\python.exe asr-engine\watch_folder.py --auto-render --concurrency 2
```

