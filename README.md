# کینتیک استودیو — پایپ‌لاین ۱۰۰٪ لوکال استخراج و موشن زیرنویس فارسی (ASUS ROG Strix G16 G614JU)

معماری تفکیک‌شده و ۱۰۰٪ لوکال برای استخراج دقیق زیرنویس فارسی، هم‌ترازی کلمه‌به‌کلمه (~۴۰ms)، بازبینی ۱۵ ثانیه‌ای (QA Gate)، **آپلود فونت دلخواه فارسی (`.ttf` / `.otf` / `.woff2`)** و رندر موشن کینتیک با انکود سخت‌افزاری **NVIDIA NVENC**؛ بهینه‌شده برای **ASUS ROG Strix G16 (G614JU · RTX 4050 6GB VRAM · 16GB RAM)** و مجهز به **دیزاین‌سیستم Pink Astryx** (حالت روشن `Rose Porcelain`، حالت تاریک `Velvet Rose` و ۳ پالت صورتی قابل تعویض با یک کلیک).

---

## ساختار مخزن (Multi-Service Local Architecture)

```text
.
├── asr-engine/                   # سرویس پایتون 3.11 ایزوله (CUDA 12.8 + uv + Ruff)
│   ├── pyproject.toml            # وابستگی‌های faster-whisper, whisperx[fast], silero-vad, stable-ts + تنظیمات Ruff
│   ├── uv.lock                   # قفل نسخه تکرارپذیر وابستگی‌های پایتون (uv sync)
│   ├── requirements.txt          # نسخه pip/uv همراه با --extra-index-url cu128 (ضد بازنویسی PyTorch CPU)
│   ├── vram_guard.py             # تخلیه اجباری VRAM بین مراحل (سقف زیر ۴.۵ گیگابایت)
│   ├── persian_normalizer.py     # نرمال‌ساز فارسی بدون وابستگی (Regex + ZWNJ برای می/نمی/ها) + پشتیبانی اختیاری Hazm
│   ├── pipeline.py               # پایپ‌لاین ترتیبی CLI + حالت --realign-text با stable-ts
│   └── watch_folder.py           # رصد خودکار پوشه input/ و ارسال خروجی به output/
├── motion-studio/                # سرویس ایزوله رندر Remotion (Node 22/24 LTS + pnpm 10+)
│   ├── package.json              # remotion + @remotion/captions
│   ├── remotion.config.ts        # قفل concurrency=2 برای رم ۱۶ گیگابایتی + ANGLE
│   ├── render-nvenc.mjs          # سرور HTTP محلی (Range 206 + سرو فونت‌های کاربر روی 127.0.0.1) + رندر بدون Double Encoding
│   └── src/
│       ├── index.ts
│       ├── Root.tsx              # calculateMetadata پویا + PersianReel (9:16), PersianSquare (1:1), PersianWide (16:9)
│       └── PersianCaptionComposition.tsx  # لود پویا فونت دلخواه با delayRender + FontFace
├── .claude/skills/               # ۴ اسکیل اختصاصی ایجنت در ریشه مخزن
│   ├── persian-rtl-captions/SKILL.md
│   ├── vram-6gb-orchestrator/SKILL.md
│   ├── g614ju-render-profile/SKILL.md
│   └── pink-astryx-design/SKILL.md        # قرارداد دیزاین‌سیستم Pink Astryx (Zero-Hardcode + Dual Theme + 3 Pink Palettes)
├── desktop/                      # پوسته دسکتاپ امن Electron 35+ (KineticStudio.exe) و Provisioner ایزوله
│   ├── main.mjs                  # پورت آزاد 127.0.0.1، توکن ۲۵۶ بیتی، CSP/Sandbox و بستن درخت پروسس‌ها
│   ├── preload.cjs               # پل حداقلی contextBridge بدون دسترسی Node.js
│   ├── after-pack-fuses.mjs      # فعال‌سازی Electron Fuses (RunAsNode: false, OnlyLoadAppFromAsar: true)
│   ├── provisioner.mjs           # دانلودر ایزوله با Resume، پروکسی، آینه HF و تایید SHA-256
│   ├── runtime-manifest.json     # فهرست رسمی HTTPS و SHA-256 ابزارهای runtime/ (Node 22 LTS)
│   ├── electron-builder.json     # تنظیمات بیلد خروجی dist-installer/KineticStudio-Setup.exe + afterPack Fuses
│   └── package.json
├── installer/                    # نصب‌کننده ویندوز NSIS
│   └── kinetic-studio.nsi        # نصب بدون Admin در %LOCALAPPDATA%\KineticStudio + ساخت uninstall.exe
├── public/fonts/                 # فونت‌های ۱۰۰٪ آفلاین فارسی (.woff2: Vazirmatn, Lalezar, JetBrains Mono)
├── scripts/                      # اسکریپت‌های چک سخت‌افزار، نصب و بیلد .exe
│   ├── build-exe.mjs             # بیلد کامل dist/ + dist-server/server.mjs + چک Node 22+ & Fuses + KineticStudio-Setup.exe
│   ├── check-env.ps1             # تست CUDA 12.8, torch.cuda, NVENC, libass, Python/uv, Node 22+/pnpm در ویندوز ۱۱
│   ├── check-env.sh              # تست محیط در لینوکس / WSL2
│   └── setup-g614ju.ps1          # نصب یک‌مرحله‌ای با Python 3.11 + گیت تایید اجباری CUDA
├── input/                        # پوشه ورودی Watch Folder (ویدیوها در gitignore)
├── output/                       # پوشه خروجی ویدیوهای نهایی MP4 (ویدیوها در gitignore)
├── server.ts                     # سرور Express سخت‌سازی‌شده (127.0.0.1 + X-Kinetic-Token + Zod + Streaming Uploads + Custom Fonts)
└── src/                          # رابط Pink Astryx (TypeScript Strict)، آپلود فونت دلخواه، ویرایشگر QA Gate و جادوگر نصب
```

---

## پیش‌نیازهای سخت‌افزاری و نرم‌افزاری (G614JU · استاندارد ۲۰۲۶)

1. **درایور جدید NVIDIA** + **CUDA Toolkit 12.8** (توصیه رسمی WhisperX) و `cuDNN 9`
2. **FFmpeg (Full Build)** با پشتیبانی از `h264_nvenc` / `hevc_nvenc` و `libass` (HarfBuzz RTL + `fontsdir`)
3. **Python 3.11** + مدیر محیط **[uv](https://docs.astral.sh/uv/)** (با `uv.lock` و **Ruff**)
4. **Node.js 22 یا 24 LTS** + **pnpm 10+**

---

## ۱. دیزاین‌سیستم Pink Astryx و آپلود فونت دلخواه

- **دو تم هماهنگ + ۳ پالت صورتی قابل تعویض با یک کلیک:**
  - حالت روشن پیش‌فرض **Rose Porcelain** (`#FDF8FA` / `#FFFFFF`) و حالت تاریک **Velvet Rose** (`#0F0A0E` / `#181117`) با تعویض فوری (`Ctrl+Shift+T`) و صفر چشمک (Zero-FOUC via `public/theme-init.js`).
  - ۳ پالت صورتی حرفه‌ای در هدر بالا: **رزِ بری (`rose-berry`)**، **ساکورا (`sakura`)** و **مگنتای مخملی (`velvet-magenta`)** — صفر رنگ هاردکدشده در کامپوننت‌های `.tsx`.
- **آپلود و مدیریت فونت دلخواه (`.ttf` / `.otf` / `.woff2` تا ۱۵ مگابایت):**
  - اعتبارسنجی امنیتی با **Magic Bytes واقعی** (`00 01 00 00` / `true` / `OTTO` / `wOF2`) و استخراج خودکار نام واقعی فونت از جدول باینری SFNT `name`.
  - پیش‌نمایش آنی روی ویدیو با Browser `FontFace` API، سرو روی `127.0.0.1` برای **Remotion** و ارسال مسیر `fontsdir=` ایمن‌شده به **FFmpeg `libass`**.

---

## ۲. بیلد نسخه دسکتاپ ویندوز (`KineticStudio-Setup.exe`) و `uninstall.exe`

برای ساخت نصب‌کننده آماده ویندوز ۱۱ (خروجی در `dist-installer/KineticStudio-Setup.exe`):

```powershell
# ۱. نصب وابستگی‌های ریشه (نیازمند Node 22+ و pnpm 10+)
pnpm install

# ۲. بیلد فرانت‌اند (dist/)، سرور Production (dist-server/server.mjs)، اعمال Electron Fuses و نصب‌کننده NSIS
pnpm run build:exe
```

### ویژگی‌های نصب‌کننده و حذف کامل (`uninstall.exe`)
- **نصب بدون نیاز به Administrator:** در مسیر `%LOCALAPPDATA%\KineticStudio` نصب می‌شود (امنیت بالاتر و بدون خطای دسترسی ویندوز ۱۱).
- **سخت‌سازی Electron Fuses (`desktop/after-pack-fuses.mjs`):** غیرفعال‌سازی دائمی `RunAsNode`، `EnableNodeOptionsEnvironmentVariable`، `EnableNodeCliInspectArguments` و فعال‌سازی `OnlyLoadAppFromAsar` و `EnableCookieEncryption`.
- **حجم بهینه نصب‌کننده (~۱۰۰ تا ۲۵۰ مگابایت):** پوشه‌های `asr-engine/.venv`، `runtime/`، `user-fonts/`، `input/` و `output/` در فایل نصب بسته‌بندی نمی‌شوند.
- **ساخت خودکار `uninstall.exe`** + حذف اختیاری مدل‌های هوش مصنوعی و محیط پایتون (~۶ گیگابایت).

---

## ۳. لایه‌های امنیتی و عملکردی پیاده‌سازی‌شده

- **محدودسازی مطلق شبکه روی `127.0.0.1`:** هم `server.ts` و هم سرور موقت Range 206 در `motion-studio/render-nvenc.mjs` صرفاً روی `127.0.0.1` با پورت آزاد بالا می‌آیند (هرگز `0.0.0.0`).
- **اعتبارسنجی Zod و Streaming Uploads:** تمامی مسیرهای `/api/*` با اسکیمای سخت‌گیرانه **Zod** (`src/server/schemas.ts`) و توکن ۲۵۶ بیتی (`X-Kinetic-Token`) محافظت می‌شوند و آپلود فونت و ویدیوهای حجیم بدون اشغال رم (`req` استریم مستقیم به دیسک) انجام می‌شود.
- **TypeScript Strict Mode:** فعال بودن `"strict": true` و `"noUncheckedIndexedAccess": true` در سراسر پروژه.
- **جلوگیری از Command Injection و Path Traversal:** حذف کامل `exec()`/`execSync()`/`shell: true`، قفل مسیرها با `resolveConfinedPath`، اعتبارسنجی فایل‌ها با `ffprobe` و Magic Bytes، و Escape کامل مسیرهای فیلتر FFmpeg.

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
