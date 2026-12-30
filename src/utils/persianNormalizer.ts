import type { CaptionPage, NormalizationReport, QualityIssue, WordToken } from '../types/subtitle';

const ZWNJ = '\u200C';

const COMPOUND_FIXES: Array<[RegExp, string]> = [
  [/لپ\s+تاپ/g, `لپ${ZWNJ}تاپ`],
  [/کلمه\s+به\s+کلمه/g, `کلمه${ZWNJ}به${ZWNJ}کلمه`],
  [/سه\s+فنه/g, `سه${ZWNJ}فنه`],
  [/پایپ\s+لاین/g, `پایپ${ZWNJ}لاین`],
  [/نرم\s+افزار/g, `نرم${ZWNJ}افزار`],
  [/سخت\s+افزار/g, `سخت${ZWNJ}افزار`],
  [/موشن\s+گرافیک/g, `موشن${ZWNJ}گرافیک`],
  [/تایم\s+استمپ/g, `تایم${ZWNJ}استمپ`],
  [/فریم\s+ریت/g, `فریم${ZWNJ}ریت`],
  [/هم\s+زمان/g, `هم${ZWNJ}زمان`],
  [/هم\s+ترازی/g, `هم${ZWNJ}ترازی`],
  [/پاک\s+سازی/g, `پاک${ZWNJ}سازی`],
  [/خنک\s+سازی/g, `خنک${ZWNJ}سازی`],
  [/نیم\s+فاصله/g, `نیم${ZWNJ}فاصله`],
  [/کارت\s+خوان/g, `کارت${ZWNJ}خوان`],
  [/وات\s+ساعت/g, `وات${ZWNJ}ساعت`],
  [/پس\s+زمینه/g, `پس${ZWNJ}زمینه`],
  [/پیش\s+نمایش/g, `پیش${ZWNJ}نمایش`],
  [/یک\s+بار/g, `یک${ZWNJ}بار`],
  [/مرحله\s+به\s+مرحله/g, `مرحله${ZWNJ}به${ZWNJ}مرحله`],
];

const SUFFIX_FIXES: Array<[RegExp, string]> = [
  // Verb prefixes: می / نمی + space + Persian verb stem
  [/\b(ن?می)\s+([\u0600-\u06FF]{2,})/g, `$1${ZWNJ}$2`],
  // Plural suffixes: word + space + ها / های / هایی / هاش / هات
  [/([\u0600-\u06FF]{2,})\s+(ها(?:ی(?:ی|ش|ت|م|شان|تان|مان)?|ش|ت|م)?)\b/g, `$1${ZWNJ}$2`],
  // Comparative suffixes: تر / ترین
  [/([\u0600-\u06FF]{2,})\s+(تر(?:ین)?)\b/g, `$1${ZWNJ}$2`],
];

const SINGLE_TOKEN_ZWNJ_MAP: Record<string, string> = {
  میخواهم: `می${ZWNJ}خواهم`,
  میخوام: `می${ZWNJ}خوام`,
  میشود: `می${ZWNJ}شود`,
  میشه: `می${ZWNJ}شه`,
  میتواند: `می${ZWNJ}تواند`,
  میتونه: `می${ZWNJ}تونه`,
  میتونید: `می${ZWNJ}تونید`,
  میدهد: `می${ZWNJ}دهد`,
  میده: `می${ZWNJ}ده`,
  میکند: `می${ZWNJ}کند`,
  میکنه: `می${ZWNJ}کنه`,
  میگیره: `می${ZWNJ}گیره`,
  میگیرد: `می${ZWNJ}گیرد`,
  میاره: `می${ZWNJ}آره`,
  نمیخوام: `نمی${ZWNJ}خوام`,
  نمیشود: `نمی${ZWNJ}شود`,
  نمیشه: `نمی${ZWNJ}شه`,
  نمیتونه: `نمی${ZWNJ}تونه`,
  لپتاپ: `لپ${ZWNJ}تاپ`,
  نرمافزار: `نرم${ZWNJ}افزار`,
  سختافزار: `سخت${ZWNJ}افزار`,
  پایپلاین: `پایپ${ZWNJ}لاین`,
  پیشنمایش: `پیش${ZWNJ}نمایش`,
  همزمان: `هم${ZWNJ}زمان`,
  نیمفاصله: `نیم${ZWNJ}فاصله`,
  ویدیوها: `ویدیو${ZWNJ}ها`,
  ویدیوهای: `ویدیو${ZWNJ}های`,
  کلمهها: `کلمه${ZWNJ}ها`,
  کلمههای: `کلمه${ZWNJ}های`,
  فایلها: `فایل${ZWNJ}ها`,
  فایلهای: `فایل${ZWNJ}های`,
  مدلها: `مدل${ZWNJ}ها`,
  مدلهای: `مدل${ZWNJ}های`,
  ابزارها: `ابزار${ZWNJ}ها`,
  ابزارهای: `ابزار${ZWNJ}های`,
};

/**
 * Normalizes a single Persian text string following Hazm-compatible typography rules:
 * - Unifies Arabic ی/ک/ه variants to standard Persian codepoints
 * - Removes stray diacritics/tatweel
 * - Applies ZWNJ (نیم‌فاصله) rules on common prefixes, suffixes, and compounds
 * - Preserves embedded Latin/English terms cleanly
 */
export function normalizePersianText(input: string): {
  text: string;
  arabicFixed: number;
  zwnjFixed: number;
} {
  let arabicFixed = 0;
  let zwnjFixed = 0;

  let text = input.trim();

  // 1. Arabic character unification (ي -> ی, ك -> ک, ى -> ی, ة -> ه, remove tatweel ـ)
  const arabicMatches = text.match(/[يكىةـ]/g);
  if (arabicMatches) {
    arabicFixed += arabicMatches.length;
    text = text
      .replace(/[يى]/g, 'ی')
      .replace(/ك/g, 'ک')
      .replace(/ة/g, 'ه')
      .replace(/ـ+/g, '');
  }

  // 2. Remove unnecessary Arabic diacritics (harakat) while preserving Persian tanwin (ـً / \u064B in کاملاً)
  text = text.replace(/[\u064C-\u0652\u0670]/g, '');

  // 3. Collapse repeated whitespace or stray spaces around ZWNJ
  text = text.replace(/\s*\u200C\s*/g, ZWNJ).replace(/\s{2,}/g, ' ');

  // 4. Compound word ZWNJ fixes
  for (const [pattern, replacement] of COMPOUND_FIXES) {
    const next = text.replace(pattern, replacement);
    if (next !== text) {
      zwnjFixed += 1;
      text = next;
    }
  }

  // 5. Prefix/Suffix ZWNJ fixes across spaces
  for (const [pattern, replacement] of SUFFIX_FIXES) {
    const next = text.replace(pattern, replacement);
    if (next !== text) {
      zwnjFixed += 1;
      text = next;
    }
  }

  // 6. Single-word attached ZWNJ dictionary lookup
  const exactMapped = SINGLE_TOKEN_ZWNJ_MAP[text];
  if (exactMapped && exactMapped !== text) {
    zwnjFixed += 1;
    text = exactMapped;
  }

  // 7. Normalize Latin punctuation spacing cleanly
  text = text.replace(/\s+([،؛؟.!,:])/g, '$1');

  return { text, arabicFixed, zwnjFixed };
}

/**
 * Checks whether a token contains Latin characters or digits (BiDi mixed segment).
 */
export function hasLatinOrDigits(text: string): boolean {
  return /[A-Za-z0-9]/.test(text);
}

/**
 * Checks whether a token contains a ZWNJ half-space.
 */
export function hasZwnj(text: string): boolean {
  return text.includes(ZWNJ);
}

/**
 * Normalizes an entire array of WordTokens while keeping all timestamps locked.
 * Also merges split two-token ZWNJ pairs like ["می", "خواهم"] -> ["می‌خواهم"]
 * preserving startMs of first and endMs of second.
 */
export function normalizeWordTokens(words: WordToken[]): {
  words: WordToken[];
  report: NormalizationReport;
} {
  let wordsChanged = 0;
  let arabicCharsFixed = 0;
  let zwnjFixed = 0;
  let bidiIssuesFound = 0;

  // Step A: merge split Persian prefix tokens like ("می" | "نمی") + next Persian token
  const merged: WordToken[] = [];
  for (let i = 0; i < words.length; i++) {
    const current = words[i];
    if (!current) continue;
    const next = words[i + 1];
    const trimmed = current.text.trim();

    if (
      next &&
      (trimmed === 'می' || trimmed === 'نمی') &&
      /^[\u0600-\u06FF]{2,}/.test(next.text.trim()) &&
      next.startMs - current.endMs < 220
    ) {
      const combinedText = `${trimmed}${ZWNJ}${next.text.trim()}`;
      const norm = normalizePersianText(combinedText);
      merged.push({
        id: current.id,
        text: norm.text,
        startMs: current.startMs,
        endMs: next.endMs,
        confidence: Math.min(current.confidence, next.confidence),
        highlight: Boolean(current.highlight || next.highlight),
      });
      wordsChanged += 1;
      zwnjFixed += 1 + norm.zwnjFixed;
      arabicCharsFixed += norm.arabicFixed;
      i += 1;
      continue;
    }

    // Merge split compound pairs like "لپ" + "تاپ", "پایپ" + "لاین"
    if (next && next.startMs - current.endMs < 220) {
      const joined = `${trimmed} ${next.text.trim()}`;
      const matchedCompound = COMPOUND_FIXES.some(([rx]) => rx.test(joined));
      if (matchedCompound) {
        const norm = normalizePersianText(joined);
        merged.push({
          id: current.id,
          text: norm.text,
          startMs: current.startMs,
          endMs: next.endMs,
          confidence: Math.min(current.confidence, next.confidence),
          highlight: Boolean(current.highlight || next.highlight),
        });
        wordsChanged += 1;
        zwnjFixed += Math.max(1, norm.zwnjFixed);
        arabicCharsFixed += norm.arabicFixed;
        i += 1;
        continue;
      }

      // Merge split plural/comparative suffixes: e.g. "کلمه" + "ها" -> "کلمه‌ها", "زیبا" + "تر" -> "زیباتر"
      const nextTrim = next.text.trim();
      if (
        /^[\u0600-\u06FF]{2,}$/.test(trimmed) &&
        /^(?:ها(?:ی(?:ی|ش|ت|م|شان|تان|مان)?|ش|ت|م)?|تر(?:ین)?)[.!؟،؛]?$/.test(nextTrim)
      ) {
        const combinedSuffix = `${trimmed}${ZWNJ}${nextTrim}`;
        const norm = normalizePersianText(combinedSuffix);
        merged.push({
          id: current.id,
          text: norm.text,
          startMs: current.startMs,
          endMs: next.endMs,
          confidence: Math.min(current.confidence, next.confidence),
          highlight: Boolean(current.highlight || next.highlight),
        });
        wordsChanged += 1;
        zwnjFixed += 1 + norm.zwnjFixed;
        arabicCharsFixed += norm.arabicFixed;
        i += 1;
        continue;
      }
    }

    const norm = normalizePersianText(current.text);
    if (norm.text !== current.text) {
      wordsChanged += 1;
    }
    arabicCharsFixed += norm.arabicFixed;
    zwnjFixed += norm.zwnjFixed;

    if (hasLatinOrDigits(norm.text) && /[\u0600-\u06FF]/.test(norm.text)) {
      bidiIssuesFound += 1;
    }

    merged.push({
      ...current,
      text: norm.text,
    });
  }

  return {
    words: merged,
    report: {
      wordsChanged,
      arabicCharsFixed,
      zwnjFixed,
      bidiIssuesFound,
    },
  };
}

/**
 * Runs a fast QA audit on words and generated pages for the 15-second QA gate.
 */
export function auditCaptionsQuality(
  words: WordToken[],
  pages: CaptionPage[],
  maxCharsPerPage: number
): QualityIssue[] {
  const issues: QualityIssue[] = [];

  for (let i = 0; i < words.length; i++) {
    const w = words[i];
    if (!w) continue;
    if (/[يكىة]/.test(w.text)) {
      issues.push({
        id: `arabic-${w.id}`,
        wordId: w.id,
        severity: 'warning',
        message: `کاراکتر عربی در کلمه «${w.text}» (نیازمند نرمال‌سازی فارسی)`,
      });
    }
    if (SINGLE_TOKEN_ZWNJ_MAP[w.text.trim()]) {
      issues.push({
        id: `zwnj-${w.id}`,
        wordId: w.id,
        severity: 'warning',
        message: `نبود نیم‌فاصله استاندارد در «${w.text}»`,
      });
    }
    if (w.endMs <= w.startMs) {
      issues.push({
        id: `dur-${w.id}`,
        wordId: w.id,
        severity: 'error',
        message: `بازه زمانی نامعتبر برای کلمه «${w.text}»`,
      });
    }
    const prevWord = i > 0 ? words[i - 1] : undefined;
    if (prevWord && w.startMs < prevWord.endMs) {
      issues.push({
        id: `overlap-${w.id}`,
        wordId: w.id,
        severity: 'warning',
        message: `هم‌پوشانی زمانی در کلمه «${w.text}» با کلمه قبلی`,
      });
    }
    if (w.confidence < 0.85) {
      issues.push({
        id: `conf-${w.id}`,
        wordId: w.id,
        severity: 'warning',
        message: `اطمینان پایین (${Math.round(w.confidence * 100)}٪) در «${w.text}» — بازبینی دستی پیشنهاد می‌شود`,
      });
    }
  }

  for (const page of pages) {
    if (page.charCount > maxCharsPerPage + 4) {
      issues.push({
        id: `overflow-${page.id}`,
        pageId: page.id,
        severity: 'warning',
        message: `طول صفحه «${page.fullText}» (${page.charCount} کاراکتر) برای موبایل طولانی است`,
      });
    }
  }

  return issues;
}
