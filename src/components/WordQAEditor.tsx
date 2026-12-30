import React, { useCallback, useMemo, useState } from 'react';
import { FileText, Plus, RefreshCw, Trash2, Undo2, Upload, Wand2 } from 'lucide-react';
import type {
  CaptionPage,
  NormalizationReport,
  QualityIssue,
  WordToken,
} from '../types/subtitle';
import { SonicPulseLoader } from './SonicPulseLoader';

interface WordQAEditorProps {
  words: WordToken[];
  pages: CaptionPage[];
  issues: QualityIssue[];
  currentTimeMs: number;
  onSeek: (ms: number) => void;
  onUpdateWord: (id: string, patch: Partial<WordToken>) => void;
  onAddManualText: (rawText: string) => void;
  onClearWords: () => void;
  onOpenFilePicker: () => void;
  canUndo: boolean;
  onUndo: () => void;
  onRunLocalNormalize: () => NormalizationReport;
  onRunRealign: () => Promise<void>;
  isRealigning: boolean;
  hasManualEdits: boolean;
  realignError: string | null;
  lastReport: NormalizationReport | null;
}

interface TranscriptWordItemProps {
  word: WordToken;
  isActive: boolean;
  needsFix: boolean;
  isEditing: boolean;
  draftText: string;
  onDraftChange: (value: string) => void;
  onSeekWord: (startMs: number) => void;
  onStartEdit: (word: WordToken) => void;
  onCommitEdit: (word: WordToken) => void;
  onCancelEdit: () => void;
}

const TranscriptWordItem: React.FC<TranscriptWordItemProps> = React.memo(
  ({
    word,
    isActive,
    needsFix,
    isEditing,
    draftText,
    onDraftChange,
    onSeekWord,
    onStartEdit,
    onCommitEdit,
    onCancelEdit,
  }) => {
    if (isEditing) {
      return (
        <input
          type="text"
          autoFocus
          value={draftText}
          aria-label={`ویرایش کلمه ${word.text}`}
          onChange={(e) => onDraftChange(e.target.value)}
          onBlur={() => onCommitEdit(word)}
          onKeyDown={(e) => {
            if (e.key === 'Enter') onCommitEdit(word);
            if (e.key === 'Escape') onCancelEdit();
          }}
          className="w-28 rounded-[var(--radius-control)] border border-[var(--accent-primary)] bg-[var(--accent-soft)] px-2 py-0.5 text-right text-[15px] font-medium text-[var(--text-primary)]"
        />
      );
    }

    return (
      <button
        type="button"
        data-active-word={isActive ? 'true' : undefined}
        onClick={() => onSeekWord(word.startMs + 20)}
        onDoubleClick={() => onStartEdit(word)}
        title={
          needsFix
            ? 'پیشنهاد اصلاح نیم‌فاصله یا حروف فارسی (دابل‌کلیک برای ویرایش)'
            : 'کلیک: پرش زمان · دابل‌کلیک: ویرایش درجا'
        }
        className={`inline-block rounded-[var(--radius-control)] px-1.5 py-0.5 transition-transform duration-[var(--motion-instant)] ease-[var(--ease-snappy)] active:scale-95 ${
          isActive
            ? 'bg-[var(--sonic-peak-soft)] text-[var(--sonic-peak)] font-semibold'
            : 'text-[var(--text-primary)] hover:bg-[var(--bg-hover)]'
        } ${
          needsFix
            ? 'underline decoration-[var(--status-warn)] decoration-dotted underline-offset-[5px]'
            : ''
        }`}
        style={{ unicodeBidi: 'isolate' }}
      >
        {word.text}
      </button>
    );
  }
);

TranscriptWordItem.displayName = 'TranscriptWordItem';

export const WordQAEditor: React.FC<WordQAEditorProps> = ({
  words,
  pages,
  issues,
  currentTimeMs,
  onSeek,
  onUpdateWord,
  onAddManualText,
  onClearWords,
  onOpenFilePicker,
  canUndo,
  onUndo,
  onRunLocalNormalize,
  onRunRealign,
  isRealigning,
  hasManualEdits,
  realignError,
  lastReport,
}) => {
  const [editingWordId, setEditingWordId] = useState<string | null>(null);
  const [draftText, setDraftText] = useState('');
  const [manualDraft, setManualDraft] = useState('');

  const issueWordIds = useMemo(() => {
    const set = new Set<string>();
    issues.forEach((iss) => {
      if (iss.wordId) set.add(iss.wordId);
    });
    return set;
  }, [issues]);

  const activeWordId = useMemo(() => {
    const found = words.find(
      (w) => currentTimeMs >= w.startMs && currentTimeMs <= w.endMs + 60
    );
    return found?.id ?? null;
  }, [currentTimeMs, words]);

  const activePageId = useMemo(() => {
    const found = pages.find(
      (p) => currentTimeMs >= p.startMs && currentTimeMs <= p.endMs + 90
    );
    return found?.id ?? null;
  }, [currentTimeMs, pages]);

  const startInlineEdit = useCallback((word: WordToken) => {
    setEditingWordId(word.id);
    setDraftText(word.text);
  }, []);

  const commitInlineEdit = useCallback(
    (word: WordToken) => {
      const trimmed = draftText.trim();
      if (trimmed && trimmed !== word.text) {
        onUpdateWord(word.id, { text: trimmed });
      }
      setEditingWordId(null);
    },
    [draftText, onUpdateWord]
  );

  const cancelInlineEdit = useCallback(() => {
    setEditingWordId(null);
  }, []);

  const handleManualSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    const trimmed = manualDraft.trim();
    if (!trimmed) return;
    onAddManualText(trimmed);
    setManualDraft('');
  };

  return (
    <aside
      aria-label="بازبینی متن فارسی"
      data-testid="transcript-qa-panel"
      className="sonic-surface flex h-full flex-col overflow-hidden rounded-[var(--radius-panel)]"
    >
      {/* Clean Header */}
      <div className="flex items-center justify-between border-b border-[var(--border-subtle)] px-4 py-3">
        <div className="flex items-center gap-2">
          <h2 className="text-[14px] font-semibold text-[var(--text-primary)]">بازبینی متن</h2>
          {canUndo && (
            <button
              type="button"
              onClick={onUndo}
              title="بازگشت آخرین ویرایش (Ctrl+Z)"
              aria-label="بازگشت آخرین ویرایش متن"
              className="inline-flex h-6 items-center gap-1 rounded-[var(--radius-control)] bg-[var(--bg-subtle)] px-1.5 text-[11px] font-medium text-[var(--text-secondary)] hover:bg-[var(--bg-hover)] hover:text-[var(--text-primary)]"
            >
              <Undo2 className="h-3 w-3" aria-hidden="true" />
              <span className="hidden sm:inline">برگشت</span>
            </button>
          )}
        </div>
        <div className="flex items-center gap-2 text-[11px] text-[var(--text-muted)] tabular-nums-fa">
          <span>{words.length} کلمه</span>
          <span aria-hidden="true">·</span>
          <span>{pages.length} بسته</span>
          {words.length > 0 && (
            <button
              type="button"
              onClick={onClearWords}
              aria-label="پاک کردن تمام متن"
              title="پاک کردن تمام متن"
              data-testid="clear-transcript-btn"
              className="inline-flex h-6 w-6 items-center justify-center rounded-[var(--radius-control)] text-[var(--text-muted)] hover:bg-[var(--bg-hover)] hover:text-[var(--status-err)]"
            >
              <Trash2 className="h-3.5 w-3.5" aria-hidden="true" />
            </button>
          )}
        </div>
      </div>

      {/* Transcript Body or Clean Empty State */}
      <div className="flex-1 overflow-y-auto px-3 py-3 space-y-2">
        {words.length === 0 ? (
          <div
            data-testid="empty-transcript-state"
            className="flex h-full flex-col justify-center space-y-4 px-2 py-4 text-center"
          >
            <div className="mx-auto flex h-11 w-11 items-center justify-center rounded-[var(--radius-card)] bg-[var(--accent-soft)] text-[var(--accent-primary)]">
              <FileText className="h-5 w-5" aria-hidden="true" />
            </div>
            <div className="space-y-1">
              <h3 className="text-[13px] font-semibold text-[var(--text-primary)]">
                هنوز متنی در پروژه نیست
              </h3>
              <p className="text-[11.5px] leading-relaxed text-[var(--text-secondary)]">
                ویدیو یا فایل زیرنویس (SRT / JSON) وارد کنید، یا متن خود را زیر همین بخش بنویسید.
              </p>
            </div>

            <button
              type="button"
              onClick={onOpenFilePicker}
              className="inline-flex h-9 w-full items-center justify-center gap-1.5 rounded-[var(--radius-control)] border border-[var(--border-strong)] bg-[var(--bg-subtle)] px-3 text-[12px] font-medium text-[var(--text-primary)] hover:bg-[var(--bg-hover)]"
            >
              <Upload className="h-3.5 w-3.5 text-[var(--accent-primary)]" aria-hidden="true" />
              <span>آپلود ویدیو یا زیرنویس</span>
            </button>

            <form
              onSubmit={handleManualSubmit}
              className="space-y-2 border-t border-[var(--border-subtle)] pt-3 text-right"
            >
              <label
                htmlFor="manual-caption-input"
                className="block text-[11px] font-medium text-[var(--text-secondary)]"
              >
                افزودن متن دستی
              </label>
              <textarea
                id="manual-caption-input"
                rows={3}
                value={manualDraft}
                onChange={(e) => setManualDraft(e.target.value)}
                placeholder="متن زیرنویس خود را اینجا بنویسید..."
                data-testid="manual-caption-textarea"
                className="w-full resize-none rounded-[var(--radius-control)] border border-[var(--border-strong)] bg-[var(--bg-subtle)] p-2.5 text-[12.5px] leading-relaxed text-[var(--text-primary)] placeholder:text-[var(--text-muted)] focus:border-[var(--accent-primary)] focus:outline-none"
              />
              <button
                type="submit"
                disabled={!manualDraft.trim()}
                data-testid="manual-caption-submit-btn"
                className="sonic-btn-primary inline-flex h-8 w-full items-center justify-center gap-1.5 rounded-[var(--radius-control)] px-3 text-[12px] font-medium disabled:opacity-45"
              >
                <Plus className="h-3.5 w-3.5" aria-hidden="true" />
                <span>افزودن به استودیو</span>
              </button>
            </form>
          </div>
        ) : (
          <>
            <p className="px-1.5 text-[11px] text-[var(--text-muted)]">
              کلیک برای پرش زمان · دابل‌کلیک برای ویرایش درجا
            </p>

            {pages.map((page) => {
              const isPageActive = activePageId === page.id;

              return (
                <div
                  key={page.id}
                  className={`rounded-[var(--radius-card)] border px-3 py-2.5 ${
                    isPageActive
                      ? 'border-[var(--border-strong)] bg-[var(--bg-subtle)]'
                      : 'border-transparent bg-transparent hover:bg-[var(--bg-subtle)]'
                  }`}
                >
                  <div
                    dir="rtl"
                    className="flex flex-wrap items-center gap-x-1.5 gap-y-1.5 text-[15px] leading-[1.85]"
                    style={{ unicodeBidi: 'plaintext' }}
                  >
                    {page.words.map((word) => (
                      <TranscriptWordItem
                        key={word.id}
                        word={word}
                        isActive={activeWordId === word.id}
                        needsFix={issueWordIds.has(word.id)}
                        isEditing={editingWordId === word.id}
                        draftText={editingWordId === word.id ? draftText : ''}
                        onDraftChange={setDraftText}
                        onSeekWord={onSeek}
                        onStartEdit={startInlineEdit}
                        onCommitEdit={commitInlineEdit}
                        onCancelEdit={cancelInlineEdit}
                      />
                    ))}
                  </div>
                </div>
              );
            })}

            {lastReport && (
              <p
                data-testid="normalize-feedback"
                className={`px-2 pt-1 text-[11px] font-medium ${
                  lastReport.wordsChanged > 0
                    ? 'text-[var(--status-ok)]'
                    : 'text-[var(--text-secondary)]'
                }`}
              >
                {lastReport.wordsChanged > 0
                  ? `${lastReport.wordsChanged} واژه فارسی و نیم‌فاصله با موفقیت اصلاح شد.`
                  : 'متن کاملاً استاندارد است و موردی برای اصلاح پیدا نشد.'}
              </p>
            )}

            {realignError && (
              <p role="alert" className="px-2 pt-1 text-[11px] font-medium text-[var(--status-err)]">
                {realignError}
              </p>
            )}
          </>
        )}
      </div>

      {/* Minimal Footer — Strictly 2 Buttons */}
      <div className="grid grid-cols-2 gap-2 border-t border-[var(--border-subtle)] px-3 py-3">
        <button
          type="button"
          disabled={words.length === 0}
          onClick={onRunLocalNormalize}
          className="inline-flex h-9 items-center justify-center gap-1.5 whitespace-nowrap rounded-[var(--radius-control)] border border-[var(--border-strong)] bg-[var(--bg-surface)] px-3 text-[12px] font-medium text-[var(--text-primary)] hover:bg-[var(--bg-hover)] disabled:cursor-not-allowed disabled:opacity-45"
        >
          <Wand2 className="h-3.5 w-3.5 text-[var(--accent-primary)]" aria-hidden="true" />
          اصلاح نیم‌فاصله
        </button>

        <button
          type="button"
          disabled={!hasManualEdits || isRealigning || words.length === 0}
          onClick={onRunRealign}
          className={`inline-flex h-9 items-center justify-center gap-1.5 whitespace-nowrap rounded-[var(--radius-control)] px-3 text-[12px] font-medium ${
            hasManualEdits && words.length > 0
              ? 'sonic-btn-primary'
              : 'border border-[var(--border-subtle)] bg-[var(--bg-subtle)] text-[var(--text-muted)] cursor-not-allowed'
          }`}
        >
          {isRealigning ? (
            <SonicPulseLoader size="sm" tone="on-accent" label="در حال هم‌ترازی" />
          ) : (
            <RefreshCw className="h-3.5 w-3.5" aria-hidden="true" />
          )}
          هم‌ترازی مجدد
        </button>
      </div>
    </aside>
  );
};
