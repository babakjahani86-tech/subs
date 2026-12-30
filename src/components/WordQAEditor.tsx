import React, { useMemo, useState } from 'react';
import { Loader2, RefreshCw, Wand2 } from 'lucide-react';
import type {
  CaptionPage,
  NormalizationReport,
  QualityIssue,
  WordToken,
} from '../types/subtitle';

interface WordQAEditorProps {
  words: WordToken[];
  pages: CaptionPage[];
  issues: QualityIssue[];
  currentTimeMs: number;
  onSeek: (ms: number) => void;
  onUpdateWord: (id: string, patch: Partial<WordToken>) => void;
  onRunLocalNormalize: () => NormalizationReport;
  onRunRealign: () => Promise<void>;
  isRealigning: boolean;
  hasManualEdits: boolean;
  realignError: string | null;
  lastReport: NormalizationReport | null;
}

export const WordQAEditor: React.FC<WordQAEditorProps> = ({
  words,
  pages,
  issues,
  currentTimeMs,
  onSeek,
  onUpdateWord,
  onRunLocalNormalize,
  onRunRealign,
  isRealigning,
  hasManualEdits,
  realignError,
  lastReport,
}) => {
  const [editingWordId, setEditingWordId] = useState<string | null>(null);
  const [draftText, setDraftText] = useState('');

  const issueWordIds = useMemo(() => {
    const set = new Set<string>();
    issues.forEach((iss) => {
      if (iss.wordId) set.add(iss.wordId);
    });
    return set;
  }, [issues]);

  const startInlineEdit = (word: WordToken) => {
    setEditingWordId(word.id);
    setDraftText(word.text);
  };

  const commitInlineEdit = (word: WordToken) => {
    const trimmed = draftText.trim();
    if (trimmed && trimmed !== word.text) {
      onUpdateWord(word.id, { text: trimmed });
    }
    setEditingWordId(null);
  };

  return (
    <aside
      aria-label="بازبینی متن فارسی"
      data-testid="transcript-qa-panel"
      className="liquid-glass flex h-full flex-col overflow-hidden rounded-[24px]"
    >
      {/* Minimal Header */}
      <div className="flex items-center justify-between border-b border-white/[0.08] px-5 py-4">
        <h2 className="text-[14px] font-medium text-[#F5F5F7]">بازبینی متن</h2>
        <div className="flex items-center gap-1.5 text-[11px] text-[rgba(235,235,245,0.48)] tabular-nums-fa">
          <span>{words.length} کلمه</span>
          <span aria-hidden="true">·</span>
          <span>{pages.length} بسته</span>
        </div>
      </div>

      {/* Natural Flowing Transcript (Apple Podcasts + Descript style — zero backdrop-filter on items) */}
      <div className="flex-1 overflow-y-auto px-4 py-4 space-y-2.5">
        <p className="px-1 text-[11px] text-[rgba(235,235,245,0.42)]">
          کلیک برای پرش به لحظه ویدیو · دابل‌کلیک برای ویرایش درجا
        </p>

        {pages.map((page) => {
          const isPageActive =
            currentTimeMs >= page.startMs && currentTimeMs <= page.endMs + 90;

          return (
            <div
              key={page.id}
              className={`rounded-[16px] px-3.5 py-2.5 transition-colors duration-150 ${
                isPageActive
                  ? 'bg-white/[0.07]'
                  : 'bg-transparent hover:bg-white/[0.035]'
              }`}
            >
              <div
                dir="rtl"
                className="flex flex-wrap items-center gap-x-1.5 gap-y-1.5 text-[15px] leading-[1.85]"
                style={{ unicodeBidi: 'plaintext' }}
              >
                {page.words.map((word) => {
                  const isActiveWord =
                    currentTimeMs >= word.startMs && currentTimeMs <= word.endMs + 60;
                  const needsFix = issueWordIds.has(word.id);
                  const isEditing = editingWordId === word.id;

                  if (isEditing) {
                    return (
                      <input
                        key={word.id}
                        type="text"
                        autoFocus
                        value={draftText}
                        aria-label={`ویرایش کلمه ${word.text}`}
                        onChange={(e) => setDraftText(e.target.value)}
                        onBlur={() => commitInlineEdit(word)}
                        onKeyDown={(e) => {
                          if (e.key === 'Enter') commitInlineEdit(word);
                          if (e.key === 'Escape') setEditingWordId(null);
                        }}
                        className="w-28 rounded-lg border border-[#0A84FF]/70 bg-[#0A84FF]/15 px-2 py-0.5 text-right text-[15px] text-white outline-none"
                      />
                    );
                  }

                  return (
                    <button
                      key={word.id}
                      type="button"
                      onClick={() => onSeek(word.startMs + 20)}
                      onDoubleClick={() => startInlineEdit(word)}
                      title={
                        needsFix
                          ? 'پیشنهاد اصلاح نیم‌فاصله یا حروف فارسی (دابل‌کلیک برای ویرایش)'
                          : 'کلیک: پرش زمان · دابل‌کلیک: ویرایش درجا'
                      }
                      className={`inline-block rounded-lg px-1.5 py-0.5 transition-colors duration-150 ${
                        isActiveWord
                          ? 'bg-[#0A84FF]/28 text-white font-medium'
                          : 'text-[rgba(245,245,247,0.82)] hover:bg-white/[0.08] hover:text-white'
                      } ${
                        needsFix
                          ? 'underline decoration-[#FF9F0A]/75 decoration-dotted underline-offset-[5px]'
                          : ''
                      }`}
                      style={{ unicodeBidi: 'isolate' }}
                    >
                      {word.text}
                    </button>
                  );
                })}
              </div>
            </div>
          );
        })}

        {lastReport && lastReport.wordsChanged > 0 && (
          <p className="px-2 pt-1 text-[11px] text-[#30D158]/90">
            {lastReport.wordsChanged} واژه فارسی و نیم‌فاصله با موفقیت اصلاح شد.
          </p>
        )}

        {realignError && (
          <p role="alert" className="px-2 pt-1 text-[11px] text-[#FF6961]">
            {realignError}
          </p>
        )}
      </div>

      {/* Minimal Glass Footer — Strictly 2 Buttons */}
      <div className="grid grid-cols-2 gap-2 border-t border-white/[0.08] px-4 py-3.5">
        <button
          type="button"
          onClick={onRunLocalNormalize}
          className="inline-flex h-9 items-center justify-center gap-1.5 whitespace-nowrap rounded-full border border-white/[0.12] bg-white/[0.06] px-3 text-[12px] font-medium text-[#F5F5F7] transition-colors hover:bg-white/[0.12]"
        >
          <Wand2 className="h-3.5 w-3.5 opacity-80" aria-hidden="true" />
          اصلاح نیم‌فاصله
        </button>

        <button
          type="button"
          disabled={!hasManualEdits || isRealigning}
          onClick={onRunRealign}
          className={`inline-flex h-9 items-center justify-center gap-1.5 whitespace-nowrap rounded-full px-3 text-[12px] font-medium transition-all ${
            hasManualEdits
              ? 'border border-[#0A84FF]/50 bg-[#0A84FF]/22 text-white hover:bg-[#0A84FF]/32'
              : 'border border-white/[0.06] bg-white/[0.03] text-[rgba(235,235,245,0.34)] cursor-not-allowed'
          }`}
        >
          {isRealigning ? (
            <Loader2 className="h-3.5 w-3.5 animate-spin" aria-hidden="true" />
          ) : (
            <RefreshCw className="h-3.5 w-3.5" aria-hidden="true" />
          )}
          هم‌ترازی مجدد
        </button>
      </div>
    </aside>
  );
};
