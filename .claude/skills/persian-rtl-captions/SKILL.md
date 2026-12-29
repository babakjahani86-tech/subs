---
name: persian-rtl-captions
description: Enforce Persian RTL typography, BiDi isolation, ZWNJ protection, and mobile kinetic chunking in Remotion and FFmpeg libass captions.
---

# Persian RTL Kinetic Captions Rules

1. **RTL + BiDi Container**: Every Persian caption wrapper MUST declare `direction: 'rtl'` and `unicodeBidi: 'plaintext'`.
2. **Embedded English / Model Codes**: Wrap every Latin or alphanumeric token (`RTX 4050`, `G614JU`, `WhisperX`, `VRAM`, `NVENC`) in `unicodeBidi: 'isolate'` so punctuation never flips across RTL boundaries.
3. **ZWNJ (نیم‌فاصله) Integrity**:
   - Unify Arabic `ي`/`ك`/`ة` into Persian `ی`/`ک`/`ه`.
   - Preserve Persian tanwin (`\u064B`, e.g. `کاملاً`).
   - NEVER break inside a single ZWNJ (`\u200C`) compound token (`می‌تونید`, `لپ‌تاپ`, `کلمه‌به‌کلمه`) across caption pages or line breaks.
4. **Mobile Chunking Rhythm**: Group words into pages of **2–4 words** (max **18–22 characters**) and split cleanly on speech pauses (`>= 400ms`) or sentence punctuation.
5. **Typography**: Use variable Persian fonts (`Vazirmatn` weight 700–800 or `Peyda`, plus `Lalezar` for Reels hooks). Never use `MoviePy` or `PIL` for Persian text shaping.
