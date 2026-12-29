import React, { useMemo, useState } from 'react';
import { ExternalLink, GitBranch, Search } from 'lucide-react';
import { REPO_ANALYSIS_DATA, ROADMAP_STEPS } from '../data/demoProject';
import type { RepoEntry } from '../types/subtitle';

type VerdictFilter = 'all' | RepoEntry['verdict'];

const VERDICT_FILTERS: Array<{ id: VerdictFilter; label: string }> = [
  { id: 'all', label: 'همه ریپوها' },
  { id: 'primary', label: 'انتخاب اصلی' },
  { id: 'complement', label: 'مکمل کلیدی' },
  { id: 'alternative', label: 'جایگزین' },
  { id: 'rejected', label: 'ردشده' },
];

export const RoadmapReposView: React.FC = () => {
  const [filter, setFilter] = useState<VerdictFilter>('all');
  const [query, setQuery] = useState('');

  const filteredRepos = useMemo(() => {
    const q = query.trim().toLowerCase();
    return REPO_ANALYSIS_DATA.filter((item) => {
      if (filter !== 'all' && item.verdict !== filter) return false;
      if (
        q &&
        !item.repo.toLowerCase().includes(q) &&
        !item.layer.toLowerCase().includes(q) &&
        !item.g614juNotes.toLowerCase().includes(q)
      ) {
        return false;
      }
      return true;
    });
  }, [filter, query]);

  const verdictTextClass = (verdict: RepoEntry['verdict']) => {
    switch (verdict) {
      case 'primary':
        return 'text-emerald-400';
      case 'complement':
        return 'text-amber-300';
      case 'alternative':
        return 'text-sky-300';
      case 'rejected':
        return 'text-red-400';
    }
  };

  return (
    <main className="mx-auto max-w-[1440px] px-4 py-6 sm:px-6 space-y-8">
      {/* Section 1: 5-Step Implementation Roadmap */}
      <section aria-labelledby="roadmap-heading" className="space-y-4">
        <div className="border-b border-slate-800/90 pb-4">
          <h1 id="roadmap-heading" className="text-xl font-extrabold text-slate-50">
            نقشه راه پیاده‌سازی و آنالیز ریپازیتوری‌های گیت‌هاب
          </h1>
          <p className="mt-1.5 text-sm text-slate-400">
            معماری ۵ مرحله‌ای تست‌شده برای اجرای ۱۰۰٪ لوکال روی ASUS ROG Strix G16 (G614JU · ۶GB VRAM · ۱۶GB RAM)
          </p>
        </div>

        <ol className="grid grid-cols-1 gap-4 md:grid-cols-2 lg:grid-cols-5">
          {ROADMAP_STEPS.map((step) => (
            <li
              key={step.stepNumber}
              className="flex flex-col justify-between rounded-xl border border-slate-800/90 bg-[#0F141E] p-4"
            >
              <div>
                <div className="flex items-center justify-between text-xs text-slate-400">
                  <span className="font-mono-tabular font-bold text-amber-400">
                    ۰{step.stepNumber}.
                  </span>
                  <span className="text-[11px] text-slate-500">{step.subtitle}</span>
                </div>
                <h2 className="mt-2 text-sm font-bold leading-snug text-slate-100">
                  {step.title}
                </h2>
                <p className="mt-2 text-xs leading-relaxed text-slate-400">
                  {step.description}
                </p>
              </div>

              <div className="mt-4 border-t border-slate-800/80 pt-3 space-y-1 text-[11px] text-slate-300">
                {step.deliverables.map((d, i) => (
                  <div key={i} className="truncate">
                    · {d}
                  </div>
                ))}
              </div>
            </li>
          ))}
        </ol>
      </section>

      {/* Section 2: GitHub Repository Analysis Matrix */}
      <section
        aria-labelledby="repos-heading"
        className="overflow-hidden rounded-xl border border-slate-800/90 bg-[#0F141E]"
      >
        <div className="flex flex-wrap items-center justify-between gap-4 border-b border-slate-800 px-5 py-4">
          <div className="flex items-center gap-2">
            <GitBranch className="h-4 w-4 text-amber-400" aria-hidden="true" />
            <h2 id="repos-heading" className="text-sm font-bold text-slate-100">
              ماتریس انتخاب ریپازیتوری‌های معتبر گیت‌هاب ({filteredRepos.length} مورد)
            </h2>
          </div>

          <div className="flex flex-wrap items-center gap-3">
            <div className="relative">
              <Search
                className="pointer-events-none absolute right-2.5 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-slate-500"
                aria-hidden="true"
              />
              <input
                type="search"
                value={query}
                onChange={(e) => setQuery(e.target.value)}
                placeholder="جستجوی ریپو یا لایه..."
                aria-label="جستجو در جدول ریپازیتوری‌ها"
                className="w-52 rounded-lg border border-slate-800 bg-[#0B0E14] py-1.5 pr-8 pl-3 text-xs text-slate-100 placeholder:text-slate-500 focus:border-amber-400/60 focus:outline-none"
              />
            </div>

            <div
              role="group"
              aria-label="فیلتر حکم فنی ریپازیتوری‌ها"
              className="inline-flex flex-wrap items-center gap-1 rounded-lg border border-slate-800 bg-[#0B0E14] p-0.5"
            >
              {VERDICT_FILTERS.map((item) => (
                <button
                  key={item.id}
                  type="button"
                  aria-pressed={filter === item.id}
                  onClick={() => setFilter(item.id)}
                  className={`whitespace-nowrap rounded-md px-2.5 py-1 text-xs font-medium transition-colors ${
                    filter === item.id
                      ? 'bg-slate-700/90 text-slate-50'
                      : 'text-slate-400 hover:text-slate-200'
                  }`}
                >
                  {item.label}
                </button>
              ))}
            </div>
          </div>
        </div>

        <div className="overflow-x-auto">
          <table className="w-full text-right text-xs">
            <thead>
              <tr className="border-b border-slate-800 bg-[#0C1018] text-slate-400">
                <th className="px-4 py-3 font-semibold">لایه</th>
                <th className="px-4 py-3 font-semibold">ریپازیتوری (GitHub / HF)</th>
                <th className="px-4 py-3 font-semibold">مصرف VRAM</th>
                <th className="px-4 py-3 font-semibold">تحلیل فنی روی G614JU</th>
                <th className="px-4 py-3 font-semibold">حکم نهایی</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-800/70">
              {filteredRepos.length === 0 ? (
                <tr>
                  <td colSpan={5} className="px-4 py-8 text-center text-slate-500">
                    هیچ ریپازیتوری با این فیلتر پیدا نشد.
                  </td>
                </tr>
              ) : (
                filteredRepos.map((item) => (
                  <tr key={item.id} className="transition-colors hover:bg-slate-800/30">
                    <td className="px-4 py-3.5 font-semibold text-slate-200 whitespace-nowrap">
                      {item.layer}
                    </td>
                    <td className="px-4 py-3.5 whitespace-nowrap">
                      <a
                        href={item.url}
                        target="_blank"
                        rel="noreferrer"
                        dir="ltr"
                        className="font-mono-tabular inline-flex items-center gap-1.5 text-slate-100 underline-offset-4 hover:text-amber-300 hover:underline"
                      >
                        {item.repo}
                        <ExternalLink className="h-3 w-3 text-slate-500" aria-hidden="true" />
                      </a>
                    </td>
                    <td dir="ltr" className="font-mono-tabular px-4 py-3.5 text-right text-slate-300 whitespace-nowrap">
                      {item.vramFootprint}
                    </td>
                    <td className="px-4 py-3.5 leading-relaxed text-slate-300 min-w-[280px]">
                      {item.g614juNotes}
                    </td>
                    <td className={`px-4 py-3.5 font-bold whitespace-nowrap ${verdictTextClass(item.verdict)}`}>
                      {item.verdictLabel}
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
      </section>
    </main>
  );
};
