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
├── .github/workflows/            # بیلد خودکار نصب‌کننده ویندوز ۱۱ روی سرورهای گیت‌هاب
│   └── build-windows-exe.yml     # تست ۱۲ مرحله‌ای + ساخت KineticStudio-Setup.exe + SHA-256 + Release
├── desktop/                      # پوسته دسکتاپ امن Electron 35+ (KineticStudio.exe) و Provisioner ایزوله
│   ├── main.mjs                  # پورت آزاد 127.0.0.1، توکن ۲۵۶ بیتی، CSP/Sandbox و بستن درخت پروسس‌ها
│   ├── paths.mjs                 # تفکیک کامل مسیرهای اجرایی/قابل‌نوشتن خارج از app.asar (%LOCALAPPDATA%)
│   ├── preload.cjs               # پل حداقلی contextBridge بدون دسترسی Node.js
│   ├── after-pack-fuses.mjs      # فعال‌سازی ۶ Electron Fuse (RunAsNode: false, OnlyLoadAppFromAsar: true)
│   ├── provisioner.mjs           # دانلودر ایزوله موازی (حداکثر ۳ رشته)، Smart Skip، پروفایل Express/Full و SHA-256
│   ├── runtime-manifest.json     # فهرست رسمی HTTPS، SHA-256 و پروفایل‌های Express/Full ابزارهای runtime/
│   ├── electron-builder.json     # تنظیمات بیلد خروجی dist-installer/KineticStudio-Setup.exe + runAfterFinish + Fuses
│   └── package.json
├── installer/                    # نصب‌کننده ویندوز NSIS
│   └── kinetic-studio.nsi        # نصب بدون Admin و بی‌صدا (/S) در %LOCALAPPDATA%\KineticStudio + uninstall.exe
├── public/fonts/                 # فونت‌های ۱۰۰٪ آفلاین فارسی (.woff2: Vazirmatn, Lalezar, JetBrains Mono)
├── scripts/                      # اسکریپت‌های نصب سریع، خودآزمایی و بیلد .exe
│   ├── quick-install.ps1         # نصب تک‌دستوره ویندوز ۱۱ (winget Node 22 + NSIS + audit:all + build:exe)
│   ├── self-audit.mjs            # موتور خودآزمایی و باگ‌یاب خودکار ۱۲ مرحله‌ای (npm run audit:all)
│   ├── build-exe.mjs             # بیلد کامل dist/ + dist-server/server.mjs + Fuses + KineticStudio-Setup.exe
│   ├── check-env.ps1             # تست CUDA 12.8, torch.cuda, NVENC, libass, Python/uv, Node 22+/pnpm در ویندوز ۱۱
│   ├── check-env.sh              # تست محیط در لینوکس / WSL2
│   └── setup-g614ju.ps1          # نصب یک‌مرحله‌ای با Python 3.11 + گیت تایید اجباری CUDA
├── input/                        # پوشه ورودی Watch Folder (ویدیوها در gitignore)
├── output/                       # پوشه خروجی ویدیوهای نهایی MP4 (ویدیوها در gitignore)
├── server.ts                     # سرور Express سخت‌سازی‌شده (127.0.0.1 + X-Kinetic-Token + Zod + Streaming Uploads + Custom Fonts)
└── src/                          # رابط Pink Astryx (TypeScript Strict)، آپلود فونت دلخواه، ویرایشگر QA Gate و جادوگر نصب سریع
```

---

## نصب سریع با ۱ کلیک (ویندوز ۱۱ · بدون نیاز به ابزارهای برنامه‌نویسی)

برای نصب مستقیم روی ویندوز ۱۱ (از جمله لپ‌تاپ ASUS ROG Strix G16 با کارت RTX 4050) دو مسیر آماده وجود دارد:

### روش اول (پیشنهادی): دانلود مستقیم `KineticStudio-Setup.exe` از GitHub Actions / Releases
1. هر بار که کد روی `main` یا تگ نسخه (`v*`) قرار می‌گیرد، ورک‌فلو `.github/workflows/build-windows-exe.yml` به‌صورت خودکار تست ۱۲ مرحله‌ای (`npm run audit:all`) را اجرا کرده و فایل‌های **`KineticStudio-Setup.exe`** و **`KineticStudio-Setup.exe.sha256`** را می‌سازد و در بخش **Actions Artifacts** (و برای تگ‌های `v*` در **GitHub Releases**) منتشر می‌کند.
2. فایل `KineticStudio-Setup.exe` را دانلود و با دابل‌کلیک (یا نصب بی‌صدا `KineticStudio-Setup.exe /S`) بدون نیاز به دسترسی Administrator در `%LOCALAPPDATA%\KineticStudio` نصب کنید.
3. پس از پایان نصب، اپلیکیشن به‌صورت خودکار باز می‌شود (`runAfterFinish`) و جادوگر نصب سریع با **۲ پروفایل** پیش رویتان است:
   - **نصب سریع — Express (پیش‌فرض و پیشنهادی):** مدل پرسرعت `faster-whisper-large-v3-turbo` (~۱.۶GB) + هم‌تراز فارسی `wav2vec2` + `FFmpeg NVENC` + پایتون CUDA 12.8 + Remotion با **دانلود موازی (حداکثر ۳ رشته)** و **Smart Skip** (عبور خودکار از ابزارهای سالم موجود).
   - **نصب کامل استودیویی — Full Pro:** مدل دقیق `faster-whisper-large-v3` (~۳GB) + تمام ماژول‌ها.
4. با کلیک روی دکمه **«نصب سریع تک‌کلیک + تست سلامت ۱۲ مرحله‌ای»**، کل پلان آماده شده و موتور خودآزمایی ۱۲ مرحله‌ای گزارش نهایی سلامت (سبز/هشدار/باگ) را نمایش می‌دهد.

### روش دوم: نصب و ساخت تک‌دستوره در PowerShell ویندوز ۱۱
اگر مخزن را مستقیم روی ویندوز ۱۱ کلون کرده‌اید، تنها با اجرای یک دستور زیر، **Node.js 22 LTS** و **NSIS** (از طریق `winget` رسمی مایکروسافت) بررسی و نصب می‌شوند، تست ۱۲ مرحله‌ای اجرا شده و نصب‌کننده `.exe` + فایل `SHA-256` و ابزارهای محلی ساخته می‌شوند:

```powershell
# ساخت و آماده‌سازی کامل (پروفایل پیش‌فرض Express)
powershell -ExecutionPolicy Bypass -File .\scripts\quick-install.ps1

# یا نصب کاملاً بی‌صدا در %LOCALAPPDATA%\KineticStudio
powershell -ExecutionPolicy Bypass -File .\scripts\quick-install.ps1 -SilentInstall -Profile express
```

---

## پیش‌نیازهای سخت‌افزاری و نرم‌افزاری (G614JU · استاندارد ۲۰۲۶)

1. **درایور جدید NVIDIA** + **CUDA Toolkit 12.8** (توصیه رسمی WhisperX) و `cuDNN 9`
2. **FFmpeg (Full Build)** با پشتیبانی از `h264_nvenc` / `hevc_nvenc` و `libass` (HarfBuzz RTL + `fontsdir`)
3. **Python 3.11** + مدیر محیط **[uv](https://docs.astral.sh/uv/)** (با `uv.lock` و **Ruff**)
4. **Node.js 22 یا 24 LTS** + **pnpm 10+** (یا `npm`)

---

## ۱. دیزاین‌سیستم Pink Astryx و آپلود فونت دلخواه

- **دو تم هماهنگ + ۳ پالت صورتی قابل تعویض با یک کلیک:**
  - حالت روشن پیش‌فرض **Rose Porcelain** (`#FDF8FA` / `#FFFFFF`) و حالت تاریک **Velvet Rose** (`#0F0A0E` / `#181117`) با تعویض فوری (`Ctrl+Shift+T`) و صفر چشمک (Zero-FOUC via `public/theme-init.js`).
  - ۳ پالت صورتی حرفه‌ای در هدر بالا: **رزِ بری (`rose-berry`)**، **ساکورا (`sakura`)** و **مگنتای مخملی (`velvet-magenta`)** — صفر رنگ هاردکدشده در کامپوننت‌های `.tsx`.
- **آپلود و مدیریت فونت دلخواه (`.ttf` / `.otf` / `.woff2` تا ۱۵ مگابایت):**
  - اعتبارسنجی امنیتی با **Magic Bytes واقعی** (`00 01 00 00` / `true` / `OTTO` / `wOF2`) و استخراج خودکار نام واقعی فونت از جدول باینری SFNT `name`.
  - پیش‌نمایش آنی روی ویدیو با Browser `FontFace` API، سرو روی `127.0.0.1` برای **Remotion** و ارسال مسیر `fontsdir=` ایمن‌شده به **FFmpeg `libass`**.

---

## ۲. بیلد دستی نصب‌کننده ویندوز (`KineticStudio-Setup.exe`) و `uninstall.exe`

برای ساخت نصب‌کننده آماده ویندوز ۱۱ (خروجی در `dist-installer/KineticStudio-Setup.exe`):

```powershell
# ۱. نصب وابستگی‌های ریشه (نیازمند Node 22+)
npm install

# ۲. اجرای موتور خودآزمایی ۱۲ مرحله‌ای (باید 0 FAIL باشد)
npm run audit:all

# ۳. بیلد فرانت‌اند (dist/)، سرور Production (dist-server/server.mjs)، اعمال ۶ Electron Fuse و نصب‌کننده NSIS
npm run build:exe
```

### ویژگی‌های نصب‌کننده و حذف کامل (`uninstall.exe`)
- **نصب بدون نیاز به Administrator:** در مسیر `%LOCALAPPDATA%\KineticStudio` نصب می‌شود (امنیت بالاتر و بدون خطای دسترسی ویندوز ۱۱، پشتیبانی کامل از نصب بی‌صدا `/S` و اجرای خودکار پس از نصب).
- **سخت‌سازی ۶ Electron Fuse (`desktop/after-pack-fuses.mjs`):** غیرفعال‌سازی دائمی `RunAsNode`، `EnableNodeOptionsEnvironmentVariable`، `EnableNodeCliInspectArguments` و فعال‌سازی `OnlyLoadAppFromAsar`، `EnableEmbeddedAsarIntegrityValidation` و `EnableCookieEncryption`.
- **حجم بهینه نصب‌کننده (~۱۰۰ تا ۲۵۰ مگابایت):** پوشه‌های `asr-engine/.venv`، `runtime/`، `user-fonts/`، `input/`، `output/` و `reports/` در فایل نصب بسته‌بندی نمی‌شوند.
- **ساخت خودکار `uninstall.exe`** + حذف اختیاری مدل‌های هوش مصنوعی و محیط پایتون (~۶ گیگابایت).

---

## ۳. لایه‌های امنیتی و موتور خودآزمایی ۱۲ مرحله‌ای

- **محدودسازی مطلق شبکه روی `127.0.0.1`:** هم `server.ts` و هم سرور موقت Range 206 در `motion-studio/render-nvenc.mjs` صرفاً روی `127.0.0.1` با پورت آزاد بالا می‌آیند (هرگز `0.0.0.0`).
- **اعتبارسنجی Zod و Streaming Uploads:** تمامی مسیرهای `/api/*` با اسکیمای سخت‌گیرانه **Zod** (`src/server/schemas.ts`) و توکن ۲۵۶ بیتی (`X-Kinetic-Token`) محافظت می‌شوند و آپلود فونت و ویدیوهای حجیم بدون اشغال رم (`req` استریم مستقیم به دیسک) انجام می‌شود.
- **جلوگیری از Command Injection و Path Traversal:** حذف کامل `exec()`/`execSync()`/`shell: true`، قفل مسیرها با `fs.realpathSync` در `resolveConfinedPath`، اعتبارسنجی فایل‌ها با `ffprobe` و Magic Bytes، و Escape کامل مسیرهای ویندوزی فیلتر FFmpeg.
- **خودآزمایی ۱۲ مرحله‌ای (`npm run audit:all`):** تست خودکار TypeScript/Vite، قفل CUDA 12.8، `vram_guard.py`، انکود واقعی FFmpeg + `libass` + `fontsdir`، API فونت، سرور Range 206، توکن‌های Pink Astryx، امنیت توکن و مسیرها، Electron Fuses و ورک‌فلو نصب‌کننده با خروجی `reports/diagnostic-report.md` و نمایش مستقیم داخل رابط کاربری.

---

## ۴. بررسی پیش‌نیازها و اجرای خط فرمان (PowerShell)

```powershell
# بررسی سریع سخت‌افزار
.\scripts\check-env.ps1

# اجرای موتور خودآزمایی ۱۲ مرحله‌ای
npm run audit:all

# اجرای حالت پوشه خودکار (Watch Folder)
.\asr-engine\.venv\Scripts\python.exe asr-engine\watch_folder.py --auto-render --concurrency 2
```
