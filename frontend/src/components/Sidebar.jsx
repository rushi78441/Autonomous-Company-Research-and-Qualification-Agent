import { useMemo, useState } from 'react';
import { Building2, Search, ShieldCheck, Trash2, X } from 'lucide-react';
import { BusinessModelBadge } from './ConfidenceBadge';

function formatRelativeTime(isoString) {
  if (!isoString) {
    return '';
  }
  const timestamp = Date.parse(isoString);
  if (Number.isNaN(timestamp)) {
    return '';
  }
  const diffSeconds = Math.max(0, Math.floor((Date.now() - timestamp) / 1000));
  if (diffSeconds < 60) {
    return `${diffSeconds}s ago`;
  }
  const diffMinutes = Math.floor(diffSeconds / 60);
  if (diffMinutes < 60) {
    return `${diffMinutes}m ago`;
  }
  const diffHours = Math.floor(diffMinutes / 60);
  if (diffHours < 24) {
    return `${diffHours}h ago`;
  }
  return `${Math.floor(diffHours / 24)}d ago`;
}

export function Sidebar({
  history,
  activeBriefId,
  onSelectBrief,
  onDeleteBrief,
  loadingHistory,
  mobileOpen,
  onCloseMobile,
}) {
  const [query, setQuery] = useState('');

  const filtered = useMemo(() => {
    const term = query.trim().toLowerCase();
    if (!term) {
      return history;
    }
    return history.filter(
      (item) =>
        item.company_name.toLowerCase().includes(term) ||
        item.company_input.toLowerCase().includes(term) ||
        item.business_model.toLowerCase().includes(term)
    );
  }, [history, query]);

  const sidebarBody = (
    <div className="flex h-full flex-col bg-white border-r border-[#E2E8F0]">
      <div className="flex items-center justify-between border-b border-[#E2E8F0] px-4 py-3.5">
        <div className="flex items-center gap-2.5">
          <div className="flex h-8 w-8 items-center justify-center rounded-lg bg-[#0F172A] text-white">
            <Building2 className="h-4 w-4" aria-hidden="true" />
          </div>
          <div>
            <p className="text-sm font-semibold leading-tight text-[#0F172A]">Autonomous Company Research & Qualification Agent</p>
            <p className="text-[11px] text-[#64748B]">Sales Research Agent</p>
          </div>
        </div>
        <button
          type="button"
          onClick={onCloseMobile}
          className="rounded-md p-1 text-[#64748B] hover:bg-[#F1F5F9] lg:hidden"
          aria-label="Close history sidebar"
        >
          <X className="h-4 w-4" aria-hidden="true" />
        </button>
      </div>

      <div className="p-3 border-b border-[#E2E8F0]">
        <search>
          <label htmlFor="history-search" className="sr-only">
            Search History
          </label>
          <div className="relative">
            <Search
              className="pointer-events-none absolute left-2.5 top-2.5 h-4 w-4 text-[#94A3B8]"
              aria-hidden="true"
            />
            <input
              id="history-search"
              type="search"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder="Search History..."
              className="w-full rounded-lg border border-[#E2E8F0] bg-[#F8FAFC] py-2 pl-8 pr-3 text-sm text-[#0F172A] placeholder-[#94A3B8] outline-none transition focus:border-[#2563EB] focus:bg-white"
            />
          </div>
        </search>
      </div>

      <div className="flex-1 overflow-y-auto px-3 py-3">
        <div className="mb-2 flex items-center justify-between px-1">
          <span className="text-xs font-semibold uppercase tracking-wide text-[#64748B]">
            Past Briefs
          </span>
          <span className="text-xs text-[#94A3B8]">{filtered.length}</span>
        </div>

        {loadingHistory ? (
          <p className="px-2 py-4 text-xs text-[#64748B]">Loading saved briefs...</p>
        ) : filtered.length === 0 ? (
          <div className="rounded-lg border border-dashed border-[#E2E8F0] bg-[#F8FAFC] p-3 text-center text-xs text-[#64748B]">
            {history.length === 0
              ? 'No briefs yet. Run your first company lookup.'
              : 'No matching briefs.'}
          </div>
        ) : (
          <ul className="space-y-1">
            {filtered.map((item) => {
              const isActive = item.id === activeBriefId;
              return (
                <li key={item.id} className="group relative">
                  <button
                    type="button"
                    onClick={() => {
                      onSelectBrief(item.id);
                      onCloseMobile();
                    }}
                    className={`w-full rounded-lg border px-2.5 py-2 pr-8 text-left transition ${
                      isActive
                        ? 'border-[#BFDBFE] border-l-[3px] border-l-[#2563EB] bg-[#EFF6FF]'
                        : 'border-transparent hover:border-[#E2E8F0] hover:bg-[#F8FAFC]'
                    }`}
                  >
                    <p className="truncate text-sm font-medium text-[#0F172A]">
                      {item.company_name}
                    </p>
                    <div className="mt-1 flex items-center gap-1.5 text-xs text-[#64748B]">
                      <BusinessModelBadge model={item.business_model} size="sm" />
                      <span>·</span>
                      <span>{formatRelativeTime(item.created_at)}</span>
                    </div>
                  </button>
                  <button
                    type="button"
                    onClick={(e) => {
                      e.stopPropagation();
                      onDeleteBrief(item.id);
                    }}
                    title="Delete brief"
                    aria-label={`Delete ${item.company_name}`}
                    className="absolute right-1.5 top-2 rounded p-1 text-[#94A3B8] opacity-0 transition hover:bg-[#FEE2E2] hover:text-[#B91C1C] group-hover:opacity-100 focus:opacity-100"
                  >
                    <Trash2 className="h-3.5 w-3.5" aria-hidden="true" />
                  </button>
                </li>
              );
            })}
          </ul>
        )}
      </div>

      <div className="border-t border-[#E2E8F0] bg-[#F8FAFC] px-3.5 py-2.5">
        <div className="flex items-center gap-2 text-xs text-[#475569]">
          <ShieldCheck className="h-4 w-4 shrink-0 text-[#16A34A]" aria-hidden="true" />
          <div className="min-w-0">
            <p className="truncate font-semibold text-[#0F172A]">Hallucination Guard On</p>
            <p className="truncate text-[11px] text-[#64748B]">5-node LangGraph · URL Whitelist</p>
          </div>
        </div>
      </div>
    </div>
  );

  return (
    <>
      <aside className="hidden w-[260px] shrink-0 lg:block">{sidebarBody}</aside>
      {mobileOpen && (
        <div className="fixed inset-0 z-40 flex lg:hidden">
          <div
            className="fixed inset-0 bg-[#0F172A]/40"
            onClick={onCloseMobile}
            aria-hidden="true"
          />
          <aside className="relative z-50 h-full w-[260px]">{sidebarBody}</aside>
        </div>
      )}
    </>
  );
}
