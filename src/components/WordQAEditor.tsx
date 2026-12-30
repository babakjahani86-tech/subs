import React, { useCallback, useMemo, useState } from 'react';
import { RefreshCw, Undo2, Wand2 } from 'lucide-react';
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

/**
 * Memoized word token button so active playback highlight updates strictly
 * the previous & current word without re-rendering the entire transcript list.
 */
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

  const issueWordIds = useMemo(() => {
    const set = new Set<string>();
    issues.forEach((iss) => {
      if (iss.wordId) set.add(iss.wordId);
    });
    return set;
  }, [issues]);

  // Compute active word ID once so React.memo prevents re-renders on untouched words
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
        <div className="flex items-center gap-1.5 text-[11px] text-[var(--text-muted)] tabular-nums-fa">
          <span>{words.length} کلمه</span>
          <span aria-hidden="true">·</span>
          <span>{pages.length} بسته</span>
        </div>
      </div>

      {/* Flowing Inline Transcript */}
      <div className="flex-1 overflow-y-auto px-3 py-3 space-y-2">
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

        {lastReport && lastReport.wordsChanged > 0 && (
          <p className="px-2 pt-1 text-[11px] font-medium text-[var(--status-ok)]">
            {lastReport.wordsChanged} واژه فارسی و نیم‌فاصله با موفقیت اصلاح شد.
          </p>
        )}

        {realignError && (
          <p role="alert" className="px-2 pt-1 text-[11px] font-medium text-[var(--status-err)]">
            {realignError}
          </p>
        )}
      </div>

      {/* Minimal Footer — Strictly 2 Buttons */}
      <div className="grid grid-cols-2 gap-2 border-t border-[var(--border-subtle)] px-3 py-3">
        <button
          type="button"
          onClick={onRunLocalNormalize}
          className="inline-flex h-9 items-center justify-center gap-1.5 whitespace-nowrap rounded-[var(--radius-control)] border border-[var(--border-strong)] bg-[var(--bg-surface)] px-3 text-[12px] font-medium text-[var(--text-primary)] hover:bg-[var(--bg-hover)]"
        >
          <Wand2 className="h-3.5 w-3.5 text-[var(--accent-primary)]" aria-hidden="true" />
          اصلاح نیم‌فاصله
        </button>

        <button
          type="button"
          disabled={!hasManualEdits || isRealigning}
          onClick={onRunRealign}
          className={`inline-flex h-9 items-center justify-center gap-1.5 whitespace-nowrap rounded-[var(--radius-control)] px-3 text-[12px] font-medium ${
            hasManualEdits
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
