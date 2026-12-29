import React from 'react';
import { Download } from 'lucide-react';
import type { AppViewId } from '../types/subtitle';

interface TopNavProps {
  activeView: AppViewId;
  onSelectView: (view: AppViewId) => void;
  onOpenExport: () => void;
}

const NAV_ITEMS: Array<{ id: AppViewId; label: string }> = [
  { id: 'studio', label: 'استودیو زیرنویس' },
  { id: 'pipeline', label: 'پایپ‌لاین لوکال' },
  { id: 'roadmap', label: 'نقشه راه و ریپوها' },
];

export const TopNav: React.FC<TopNavProps> = ({
  activeView,
  onSelectView,
  onOpenExport,
}) => {
  return (
    <header className="sticky top-0 z-30 border-b border-slate-800/90 bg-[#0B0E14]/95 backdrop-blur-sm">
      <div className="mx-auto flex h-14 max-w-[1440px] items-center justify-between gap-4 sm:gap-8 px-4 sm:px-6">
        {/* Zone 1: Single-line brand wordmark */}
        <a
          href="#studio"
          onClick={(e) => {
            e.preventDefault();
            onSelectView('studio');
          }}
          className="whitespace-nowrap shrink-0 text-base font-extrabold tracking-tight text-slate-50 transition-colors hover:text-amber-400"
        >
          کینتیک استودیو
        </a>

        {/* Zone 2: Clean single-line text navigation links (Desktop) */}
        <nav
          aria-label="ناوبری اصلی"
          className="hidden md:flex items-center gap-7"
        >
          {NAV_ITEMS.map((item) => {
            const isActive = activeView === item.id;
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => onSelectView(item.id)}
                aria-current={isActive ? 'page' : undefined}
                className={`relative h-14 whitespace-nowrap shrink-0 px-1 text-sm font-medium transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-amber-400/70 ${
                  isActive
                    ? 'text-slate-50'
                    : 'text-slate-400 hover:text-slate-200'
                }`}
              >
                {item.label}
                {isActive && (
                  <span
                    aria-hidden="true"
                    className="absolute inset-x-0 bottom-0 h-0.5 bg-amber-400"
                  />
                )}
              </button>
            );
          })}
        </nav>

        {/* Zone 3: Single primary action */}
        <div className="shrink-0">
          <button
            type="button"
            onClick={onOpenExport}
            className="inline-flex items-center gap-2 whitespace-nowrap shrink-0 rounded-lg bg-amber-400 px-3.5 sm:px-4 py-2 text-xs font-bold text-slate-950 transition-colors hover:bg-amber-300 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-amber-300 focus-visible:ring-offset-2 focus-visible:ring-offset-[#0B0E14]"
          >
            <Download className="h-3.5 w-3.5" aria-hidden="true" />
            خروجی ویدیو
          </button>
        </div>
      </div>

      {/* Compact mobile navigation row (keeps total sticky height 96px <= 11.4% of 844px) */}
      <nav
        aria-label="ناوبری موبایل"
        className="flex md:hidden items-center justify-around border-t border-slate-800/80 px-2"
      >
        {NAV_ITEMS.map((item) => {
          const isActive = activeView === item.id;
          return (
            <button
              key={item.id}
              type="button"
              onClick={() => onSelectView(item.id)}
              aria-current={isActive ? 'page' : undefined}
              className={`relative h-10 whitespace-nowrap shrink-0 px-2 text-xs font-semibold transition-colors ${
                isActive ? 'text-amber-300' : 'text-slate-400'
              }`}
            >
              {item.label}
              {isActive && (
                <span
                  aria-hidden="true"
                  className="absolute inset-x-1 bottom-0 h-0.5 bg-amber-400"
                />
              )}
            </button>
          );
        })}
      </nav>
    </header>
  );
};
