import React, { useMemo, useState } from 'react';
import {
  AlertTriangle,
  CheckCircle2,
  Loader2,
  Plus,
  Search,
  Sparkles,
  Star,
  Trash2,
  Wand2,
} from 'lucide-react';
import type {
  CaptionPage,
  NormalizationReport,
  QualityIssue,
  WordToken,
} from '../types/subtitle';
import { formatTimecode } from '../utils/captionChunker';

interface WordQAEditorProps {
  words: WordToken[];
  pages: CaptionPage[];
  issues: QualityIssue[];
  currentTimeMs: number;
  onSeek: (ms: number) => void;
  onUpdateWord: (id: string, patch: Partial<WordToken>) => void;
  onDeleteWord: (id: string) => void;
  onAddWordAfter: (id: string) => void;
  onRunLocalNormalize: () => NormalizationReport;
  onRunAiProofread: () => Promise<void>;
  isProofreading: boolean;
  proofreadError: string | null;
  lastReport: NormalizationReport | null;
}

export const WordQAEditor: React.FC<WordQAEditorProps> = ({
  words,
  pages,
  issues,
  currentTimeMs,
  onSeek,
  onUpdateWord,
  onDeleteWord,
  onAddWordAfter,
  onRunLocalNormalize,
  onRunAiProofread,
  isProofreading,
  proofreadError,
  lastReport,
}) => {
  const [searchQuery, setSearchQuery] = useState('');
  const [selectedWordId, setSelectedWordId] = useState<string | null>(null);
  const [filterMode, setFilterMode] = useState<'all' | 'issues' | 'highlights'>('all');

  const issueWordIds = useMemo(
    () => new Set(issues.map((i) => i.wordId).filter(Boolean)),
    [issues]
  );

  const filteredWords = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return words.filter((w) => {
      if (filterMode === 'issues' && !issueWordIds.has(w.id)) return false;
      if (filterMode === 'highlights' && !w.highlight) return false;
      if (q && !w.text.toLowerCase().includes(q)) return false;
      return true;
    });
  }, [filterMode, issueWordIds, searchQuery, words]);

  const selectedWord = useMemo(
    () => words.find((w) => w.id === selectedWordId) ?? null,
    [selectedWordId, words]
  );

  return (
    <section
      aria-label="دروازه کنترل کیفیت و ویرایش کلمات فارسی"
      className="flex flex-col bg-[#0F141E] lg:max-h-[650px]"
    >
      {/* Header */}
      <div className="border-b border-slate-800/80 px-4 py-3">
        <div className="flex items-center justify-between gap-2">
          <h2 className="text-sm font-bold text-slate-100">
            دروازه کنترل کیفیت فارسی (QA Gate)
          </h2>
          <div className="flex items-center gap-2 text-xs text-slate-400">
            <span className="font-mono-tabular">{words.length} کلمه</span>
            <span aria-hidden="true">·</span>
            <span className="font-mono-tabular">{pages.length} صفحه</span>
          </div>
        </div>

        {/* One-click normalization actions */}
        <div className="mt-3 flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={onRunLocalNormalize}
            className="inline-flex flex-1 items-center justify-center gap-1.5 whitespace-nowrap rounded-lg border border-amber-400/50 bg-amber-400/12 px-3 py-2 text-xs font-semibold text-amber-300 transition-colors hover:bg-amber-400/20"
          >
            <Wand2 className="h-3.5 w-3.5" aria-hidden="true" />
            تصحیح خودکار فارسی (Hazm)
          </button>

          <button
            type="button"
            disabled={isProofreading || words.length === 0}
            onClick={onRunAiProofread}
            className="inline-flex items-center justify-center gap-1.5 whitespace-nowrap rounded-lg border border-slate-700 bg-[#151D2B] px-3 py-2 text-xs font-medium text-slate-200 transition-colors hover:border-slate-600 hover:bg-slate-800 disabled:opacity-50"
          >
            {isProofreading ? (
              <>
                <Loader2 className="h-3.5 w-3.5 animate-spin" aria-hidden="true" />
                در حال بازبینی...
              </>
            ) : (
              <>
                <Sparkles className="h-3.5 w-3.5 text-amber-400" aria-hidden="true" />
                بازبینی املایی هوشمند
              </>
            )}
          </button>
        </div>

        {/* QA summary status line (clean unboxed text with icon + label) */}
        <div className="mt-2.5 flex items-center justify-between gap-2 text-xs">
          {issues.length === 0 ? (
            <span className="inline-flex items-center gap-1.5 text-emerald-400">
              <CheckCircle2 className="h-3.5 w-3.5" aria-hidden="true" />
              متن، نیم‌فاصله‌ها و تایمینگ‌ها کاملاً سالم است
            </span>
          ) : (
            <span className="inline-flex items-center gap-1.5 text-amber-300">
              <AlertTriangle className="h-3.5 w-3.5" aria-hidden="true" />
              {issues.length} مورد نیازمند بررسی فارسی یا تایمینگ
            </span>
          )}
        </div>

        {lastReport && (
          <p className="mt-1.5 text-[11px] text-emerald-300/90">
            اصلاح انجام شد: {lastReport.wordsChanged} کلمه به‌روزرسانی · {lastReport.arabicCharsFixed}{' '}
            حرف عربی و {lastReport.zwnjFixed} نیم‌فاصله اصلاح شد.
          </p>
        )}

        {proofreadError && (
          <p
            role="alert"
            className="mt-2 rounded-md border border-red-500/30 bg-red-950/40 px-2.5 py-1.5 text-[11px] text-red-200"
          >
            {proofreadError}
          </p>
        )}

        {/* Search & Filter Segmented Bar */}
        <div className="mt-3 flex items-center gap-2">
          <div className="relative flex-1">
            <Search
              className="pointer-events-none absolute right-2.5 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-slate-500"
              aria-hidden="true"
            />
            <input
              type="search"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder="جستجو در کلمات..."
              aria-label="جستجو در کلمات زیرنویس"
              className="w-full rounded-lg border border-slate-800 bg-[#0B0E14] py-1.5 pr-8 pl-2.5 text-xs text-slate-100 placeholder:text-slate-500 focus:border-amber-400/60 focus:outline-none"
            />
          </div>

          <div
            role="group"
            aria-label="فیلتر کلمات"
            className="inline-flex rounded-lg border border-slate-800 bg-[#0B0E14] p-0.5 text-[11px]"
          >
            {(
              [
                { id: 'all', label: 'همه' },
                { id: 'issues', label: `هشدار (${issueWordIds.size})` },
                { id: 'highlights', label: 'کلیدی' },
              ] as const
            ).map((tab) => (
              <button
                key={tab.id}
                type="button"
                onClick={() => setFilterMode(tab.id)}
                className={`whitespace-nowrap rounded-md px-2 py-1 font-medium transition-colors ${
                  filterMode === tab.id
                    ? 'bg-slate-700/80 text-slate-50'
                    : 'text-slate-400 hover:text-slate-200'
                }`}
              >
                {tab.label}
              </button>
            ))}
          </div>
        </div>
      </div>

      {/* Selected Word Precision Timing Bar */}
      {selectedWord && (
        <div className="border-b border-slate-800/80 bg-[#131A26] px-4 py-2.5">
          <div className="flex items-center justify-between gap-2 text-xs">
            <span className="font-semibold text-slate-200">
              تنظیم دقیق کلمه: <span className="text-amber-300">{selectedWord.text}</span>
            </span>
            <div className="flex items-center gap-1.5">
              <button
                type="button"
                onClick={() => onAddWordAfter(selectedWord.id)}
                aria-label={`افزودن کلمه جدید بعد از ${selectedWord.text}`}
                className="inline-flex items-center gap-1 rounded border border-slate-700 px-2 py-1 text-[11px] text-slate-300 hover:bg-slate-800"
              >
                <Plus className="h-3 w-3" aria-hidden="true" />
                کلمه بعدی
              </button>
              <button
                type="button"
                onClick={() => {
                  onDeleteWord(selectedWord.id);
                  setSelectedWordId(null);
                }}
                aria-label={`حذف کلمه ${selectedWord.text}`}
                className="inline-flex items-center gap-1 rounded border border-red-900/60 px-2 py-1 text-[11px] text-red-300 hover:bg-red-950/60"
              >
                <Trash2 className="h-3 w-3" aria-hidden="true" />
                حذف
              </button>
            </div>
          </div>

          <div className="mt-2 grid grid-cols-2 gap-2">
            <label className="flex items-center justify-between rounded border border-slate-800 bg-[#0B0E14] px-2 py-1 text-[11px] text-slate-400">
              <span>شروع (ms)</span>
              <input
                type="number"
                dir="ltr"
                step={20}
                value={selectedWord.startMs}
                onChange={(e) => {
                  const nextStart = Math.max(0, Number(e.target.value));
                  onUpdateWord(selectedWord.id, {
                    startMs: nextStart,
                    endMs: Math.max(nextStart + 60, selectedWord.endMs),
                  });
                }}
                className="font-mono-tabular w-20 bg-transparent text-left text-slate-100 focus:outline-none"
              />
            </label>

            <label className="flex items-center justify-between rounded border border-slate-800 bg-[#0B0E14] px-2 py-1 text-[11px] text-slate-400">
              <span>پایان (ms)</span>
              <input
                type="number"
                dir="ltr"
                step={20}
                value={selectedWord.endMs}
                onChange={(e) => {
                  const nextEnd = Math.max(selectedWord.startMs + 60, Number(e.target.value));
                  onUpdateWord(selectedWord.id, { endMs: nextEnd });
                }}
                className="font-mono-tabular w-20 bg-transparent text-left text-slate-100 focus:outline-none"
              />
            </label>
          </div>
        </div>
      )}

      {/* Scrollable Compact Word Rows */}
      <div className="flex-1 overflow-y-auto divide-y divide-slate-800/60">
        {filteredWords.length === 0 ? (
          <div className="p-8 text-center text-xs text-slate-500">
            کلمه‌ای با این فیلتر یافت نشد.
          </div>
        ) : (
          filteredWords.map((word) => {
            const isSpeaking =
              currentTimeMs >= word.startMs && currentTimeMs <= word.endMs + 40;
            const hasIssue = issueWordIds.has(word.id);
            const isSelected = selectedWordId === word.id;

            return (
              <div
                key={word.id}
                onClick={() => {
                  setSelectedWordId(word.id);
                  onSeek(word.startMs + 10);
                }}
                className={`flex items-center gap-2 px-3 py-2 transition-colors cursor-pointer ${
                  isSpeaking
                    ? 'bg-amber-400/12'
                    : isSelected
                    ? 'bg-slate-800/70'
                    : 'hover:bg-slate-800/40'
                }`}
              >
                <button
                  type="button"
                  onClick={(e) => {
                    e.stopPropagation();
                    onUpdateWord(word.id, { highlight: !word.highlight });
                  }}
                  aria-label={`تاکید روی کلمه ${word.text}`}
                  aria-pressed={Boolean(word.highlight)}
                  className={`shrink-0 rounded p-1 transition-colors ${
                    word.highlight
                      ? 'text-amber-400'
                      : 'text-slate-600 hover:text-slate-300'
                  }`}
                >
                  <Star
                    className="h-3.5 w-3.5"
                    fill={word.highlight ? 'currentColor' : 'none'}
                    aria-hidden="true"
                  />
                </button>

                <input
                  type="text"
                  value={word.text}
                  aria-label={`ویرایش متن کلمه در ${formatTimecode(word.startMs)}`}
                  onClick={(e) => {
                    e.stopPropagation();
                    setSelectedWordId(word.id);
                  }}
                  onChange={(e) => onUpdateWord(word.id, { text: e.target.value })}
                  style={{ unicodeBidi: 'plaintext' }}
                  className={`min-w-0 flex-1 rounded bg-transparent px-1.5 py-0.5 text-right text-sm font-medium focus:bg-[#0B0E14] focus:outline-none focus:ring-1 focus:ring-amber-400/60 ${
                    isSpeaking ? 'text-amber-200 font-bold' : 'text-slate-100'
                  }`}
                />

                {hasIssue && (
                  <AlertTriangle
                    className="h-3.5 w-3.5 shrink-0 text-amber-400"
                    aria-label="نیازمند بازبینی"
                  />
                )}

                <span
                  dir="ltr"
                  className="font-mono-tabular shrink-0 text-[11px] text-slate-500"
                >
                  {formatTimecode(word.startMs)}
                </span>
              </div>
            );
          })
        )}
      </div>
    </section>
  );
};
