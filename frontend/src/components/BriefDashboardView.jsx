import { useEffect, useRef, useState } from 'react';
import {
  Building2,
  Check,
  ChevronDown,
  Copy,
  Download,
  Globe,
  MessageSquare,
  Newspaper,
  ShieldCheck,
  Sparkles,
  Users,
} from 'lucide-react';
import { getExportUrl } from '../api';
import { BusinessModelBadge, ConfidenceBadge, SourceLink } from './ConfidenceBadge';

function ProfileFieldRow({ label, fact }) {
  return (
    <div className="rounded-lg border border-[#E2E8F0] bg-[#F8FAFC] p-3">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <span className="text-xs font-semibold uppercase tracking-wide text-[#64748B]">
          {label}
        </span>
        <div className="flex items-center gap-1.5">
          <ConfidenceBadge confidence={fact?.confidence || 'Not found'} />
          <SourceLink url={fact?.source_url} />
        </div>
      </div>
      <p className="mt-1.5 text-sm leading-relaxed text-[#0F172A]">
        {fact?.value || 'Not found'}
      </p>
    </div>
  );
}

export function BriefDashboardView({
  brief,
  onSendToWhatsApp,
  sendingWhatsApp,
}) {
  const [exportOpen, setExportOpen] = useState(false);
  const [waModalOpen, setWaModalOpen] = useState(false);
  const [phoneInput, setPhoneInput] = useState('919876543210');
  const [copiedQuestionIdx, setCopiedQuestionIdx] = useState(null);
  const exportMenuRef = useRef(null);

  useEffect(() => {
    function handleOutsideClick(event) {
      if (exportMenuRef.current && !exportMenuRef.current.contains(event.target)) {
        setExportOpen(false);
      }
    }
    function handleEscape(event) {
      if (event.key === 'Escape') {
        setExportOpen(false);
        setWaModalOpen(false);
      }
    }
    document.addEventListener('mousedown', handleOutsideClick);
    document.addEventListener('keydown', handleEscape);
    return () => {
      document.removeEventListener('mousedown', handleOutsideClick);
      document.removeEventListener('keydown', handleEscape);
    };
  }, []);

  if (!brief) {
    return null;
  }

  async function handleCopyQuestion(text, idx) {
    try {
      await navigator.clipboard.writeText(text);
      setCopiedQuestionIdx(idx);
      setTimeout(() => setCopiedQuestionIdx(null), 1800);
    } catch {
      // Clipboard API unavailable
    }
  }

  async function handleWhatsAppSubmit(e) {
    e.preventDefault();
    const cleaned = phoneInput.trim();
    if (!cleaned || sendingWhatsApp) {
      return;
    }
    await onSendToWhatsApp(brief.id, cleaned);
    setWaModalOpen(false);
  }

  const { classification, profile, meeting_prep: meetingPrep } = brief;

  return (
    <div className="mx-auto max-w-6xl space-y-5">
      {/* Header Action Bar */}
      <header className="rounded-xl border border-[#E2E8F0] bg-white p-5 shadow-xs">
        <div className="flex flex-col gap-4 lg:flex-row lg:items-center lg:justify-between">
          <div className="space-y-1.5">
            <div className="flex flex-wrap items-center gap-2.5">
              <h1 className="text-xl font-semibold text-[#0F172A]">
                {brief.company_name}
              </h1>
              <BusinessModelBadge model={classification.business_model} />
              <ConfidenceBadge confidence={classification.confidence} />
            </div>
            <div className="flex flex-wrap items-center gap-3 text-xs text-[#64748B]">
              <span>Input: {brief.company_input}</span>
              {brief.website_url && (
                <a
                  href={brief.website_url}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="inline-flex items-center gap-1 font-medium text-[#2563EB] hover:underline"
                >
                  <Globe className="h-3.5 w-3.5" aria-hidden="true" />
                  <span>{brief.website_url}</span>
                </a>
              )}
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2.5">
            <button
              type="button"
              onClick={() => setWaModalOpen((prev) => !prev)}
              disabled={sendingWhatsApp}
              className="inline-flex items-center gap-2 rounded-lg bg-[#075E54] px-4 py-2 text-sm font-semibold text-white transition hover:bg-[#064E46] disabled:opacity-60"
            >
              <MessageSquare className="h-4 w-4" aria-hidden="true" />
              <span>{sendingWhatsApp ? 'Sending...' : 'Send to WhatsApp'}</span>
            </button>

            <div className="relative" ref={exportMenuRef}>
              <button
                type="button"
                aria-haspopup="menu"
                aria-expanded={exportOpen}
                onClick={() => setExportOpen((prev) => !prev)}
                className="inline-flex items-center gap-1.5 rounded-lg border border-[#E2E8F0] bg-white px-3.5 py-2 text-sm font-medium text-[#0F172A] transition hover:bg-[#F8FAFC]"
              >
                <Download className="h-4 w-4 text-[#475569]" aria-hidden="true" />
                <span>Export</span>
                <ChevronDown className="h-3.5 w-3.5 text-[#64748B]" aria-hidden="true" />
              </button>

              {exportOpen && (
                <div
                  role="menu"
                  className="absolute right-0 z-20 mt-1.5 w-40 rounded-lg border border-[#E2E8F0] bg-white p-1 shadow-lg"
                >
                  {['pdf', 'csv', 'json'].map((fmt) => (
                    <a
                      key={fmt}
                      role="menuitem"
                      href={getExportUrl(brief.id, fmt)}
                      download
                      onClick={() => setExportOpen(false)}
                      className="flex items-center justify-between rounded-md px-3 py-2 text-sm font-medium text-[#0F172A] hover:bg-[#F8FAFC]"
                    >
                      <span>Export {fmt.toUpperCase()}</span>
                      <Download className="h-3.5 w-3.5 text-[#64748B]" aria-hidden="true" />
                    </a>
                  ))}
                </div>
              )}
            </div>
          </div>
        </div>

        {waModalOpen && (
          <form
            onSubmit={handleWhatsAppSubmit}
            className="mt-4 flex flex-col gap-2.5 rounded-lg border border-[#BBF7D0] bg-[#F0FDF4] p-3 sm:flex-row sm:items-center"
          >
            <label htmlFor="wa-target-number" className="text-xs font-semibold text-[#166534]">
              Recipient WhatsApp Number:
            </label>
            <input
              id="wa-target-number"
              type="text"
              value={phoneInput}
              onChange={(e) => setPhoneInput(e.target.value)}
              placeholder="919876543210"
              className="flex-1 rounded-md border border-[#86EFAC] bg-white px-3 py-1.5 text-sm text-[#0F172A] outline-none focus:border-[#075E54]"
            />
            <div className="flex items-center gap-2">
              <button
                type="submit"
                disabled={sendingWhatsApp || !phoneInput.trim()}
                className="rounded-md bg-[#075E54] px-3.5 py-1.5 text-xs font-semibold text-white hover:bg-[#064E46] disabled:opacity-50"
              >
                {sendingWhatsApp ? 'Sending...' : 'Send & Open Simulator'}
              </button>
              <button
                type="button"
                onClick={() => setWaModalOpen(false)}
                className="rounded-md px-2.5 py-1.5 text-xs font-medium text-[#475569] hover:bg-white"
              >
                Cancel
              </button>
            </div>
          </form>
        )}
      </header>

      {/* Row 1: Classification Evidence & Company Profile */}
      <div className="grid grid-cols-1 gap-5 lg:grid-cols-2">
        <section className="rounded-xl border border-[#E2E8F0] bg-white p-5 shadow-xs">
          <div className="flex items-center justify-between gap-2">
            <div className="flex items-center gap-2">
              <ShieldCheck className="h-4 w-4 text-[#2563EB]" aria-hidden="true" />
              <h2 className="text-base font-semibold text-[#0F172A]">
                B2B / B2C Classification Verdict
              </h2>
            </div>
            <BusinessModelBadge model={classification.business_model} />
          </div>

          <p className="mt-3 text-sm leading-relaxed text-[#334155]">
            {classification.rationale}
          </p>

          <div className="mt-4 space-y-2.5">
            <h3 className="text-xs font-semibold uppercase tracking-wide text-[#64748B]">
              Supporting Evidence
            </h3>
            {classification.evidence?.length > 0 ? (
              <ul className="space-y-2">
                {classification.evidence.map((ev, idx) => (
                  <li
                    key={`${ev.value}-${idx}`}
                    className="rounded-lg border border-[#E2E8F0] bg-[#F8FAFC] p-3"
                  >
                    <p className="text-sm text-[#0F172A]">{ev.value}</p>
                    <div className="mt-2 flex flex-wrap items-center gap-2">
                      <ConfidenceBadge confidence={ev.confidence} />
                      <SourceLink url={ev.source_url} />
                    </div>
                  </li>
                ))}
              </ul>
            ) : (
              <p className="rounded-lg border border-dashed border-[#E2E8F0] bg-[#F8FAFC] p-3 text-sm text-[#64748B]">
                No direct pricing or customer-type evidence verified in live search.
              </p>
            )}
          </div>
        </section>

        <section className="rounded-xl border border-[#E2E8F0] bg-white p-5 shadow-xs">
          <div className="flex items-center gap-2">
            <Building2 className="h-4 w-4 text-[#2563EB]" aria-hidden="true" />
            <h2 className="text-base font-semibold text-[#0F172A]">Company Profile</h2>
          </div>

          <div className="mt-3 space-y-3">
            <ProfileFieldRow label="What They Do" fact={profile.summary} />
            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
              <ProfileFieldRow label="Company Size" fact={profile.size} />
              <ProfileFieldRow label="Locations" fact={profile.locations} />
            </div>

            <div className="rounded-lg border border-[#E2E8F0] bg-[#F8FAFC] p-3">
              <div className="flex items-center gap-1.5">
                <Newspaper className="h-3.5 w-3.5 text-[#64748B]" aria-hidden="true" />
                <span className="text-xs font-semibold uppercase tracking-wide text-[#64748B]">
                  Recent News
                </span>
              </div>
              {profile.recent_news?.length > 0 ? (
                <ul className="mt-2 space-y-2">
                  {profile.recent_news.map((item, idx) => (
                    <li
                      key={`${item.value}-${idx}`}
                      className="rounded-md border border-[#E2E8F0] bg-white p-2.5"
                    >
                      <p className="text-sm text-[#0F172A]">{item.value}</p>
                      <div className="mt-1.5 flex flex-wrap items-center gap-2">
                        <ConfidenceBadge confidence={item.confidence} />
                        <SourceLink url={item.source_url} />
                      </div>
                    </li>
                  ))}
                </ul>
              ) : (
                <div className="mt-2 flex items-center justify-between">
                  <span className="text-sm text-[#475569]">Not found</span>
                  <ConfidenceBadge confidence="Not found" />
                </div>
              )}
            </div>
          </div>
        </section>
      </div>

      {/* Row 2: Competitors & Decision-Makers */}
      <div className="grid grid-cols-1 gap-5 lg:grid-cols-2">
        <section className="rounded-xl border border-[#E2E8F0] bg-white p-5 shadow-xs">
          <h2 className="text-base font-semibold text-[#0F172A]">Key Competitors</h2>
          {profile.competitors?.length > 0 ? (
            <div className="mt-3 space-y-2.5">
              {profile.competitors.map((comp, idx) => (
                <div
                  key={`${comp.name}-${idx}`}
                  className="rounded-lg border border-[#E2E8F0] bg-[#F8FAFC] p-3"
                >
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <span className="text-sm font-semibold text-[#0F172A]">{comp.name}</span>
                    <div className="flex items-center gap-1.5">
                      <ConfidenceBadge confidence={comp.confidence} />
                      <SourceLink url={comp.source_url} />
                    </div>
                  </div>
                  <p className="mt-1 text-sm text-[#475569]">{comp.reason}</p>
                </div>
              ))}
            </div>
          ) : (
            <p className="mt-3 rounded-lg border border-dashed border-[#E2E8F0] bg-[#F8FAFC] p-4 text-sm text-[#64748B]">
              No competitors verified in live search.
            </p>
          )}
        </section>

        <section className="rounded-xl border border-[#E2E8F0] bg-white p-5 shadow-xs">
          <div className="flex items-center gap-2">
            <Users className="h-4 w-4 text-[#2563EB]" aria-hidden="true" />
            <h2 className="text-base font-semibold text-[#0F172A]">
              Publicly Listed Decision-Makers
            </h2>
          </div>
          {profile.decision_makers?.length > 0 ? (
            <ul className="mt-3 space-y-2.5">
              {profile.decision_makers.map((dm, idx) => (
                <li
                  key={`${dm.name}-${idx}`}
                  className="rounded-lg border border-[#E2E8F0] bg-[#F8FAFC] p-3"
                >
                  <div className="flex flex-wrap items-start justify-between gap-2">
                    <div>
                      <p className="text-sm font-semibold text-[#0F172A]">{dm.name}</p>
                      <p className="text-xs text-[#475569]">{dm.role}</p>
                      {dm.contact_info && (
                        <p className="mt-1 text-xs font-medium text-[#2563EB]">
                          {dm.contact_info}
                        </p>
                      )}
                    </div>
                    <div className="flex items-center gap-1.5">
                      <ConfidenceBadge confidence={dm.confidence} />
                      <SourceLink url={dm.source_url} />
                    </div>
                  </div>
                </li>
              ))}
            </ul>
          ) : (
            <div className="mt-3 rounded-lg border border-dashed border-[#E2E8F0] bg-[#F8FAFC] p-4 text-sm text-[#64748B]">
              No publicly listed contacts verified in live search.
            </div>
          )}
        </section>
      </div>

      {/* Row 3: Tailored Meeting Prep */}
      <section className="rounded-xl border border-[#E2E8F0] bg-white p-5 shadow-xs">
        <div className="flex items-center gap-2">
          <Sparkles className="h-4 w-4 text-[#2563EB]" aria-hidden="true" />
          <h2 className="text-base font-semibold text-[#0F172A]">
            Tailored Meeting Prep (FuelON Bharat Pitch)
          </h2>
        </div>

        <div className="mt-4 grid grid-cols-1 gap-5 lg:grid-cols-2">
          <div>
            <h3 className="text-xs font-semibold uppercase tracking-wide text-[#64748B]">
              3 Discovery Questions
            </h3>
            <ol className="mt-2.5 space-y-2.5">
              {meetingPrep.discovery_questions?.map((dq, idx) => (
                <li
                  key={`${dq.question}-${idx}`}
                  className="rounded-lg border border-[#E2E8F0] bg-[#F8FAFC] p-3.5"
                >
                  <div className="flex items-start justify-between gap-2">
                    <p className="text-sm font-medium text-[#0F172A]">
                      <span className="mr-1.5 font-semibold text-[#2563EB]">{idx + 1}.</span>
                      {dq.question}
                    </p>
                    <button
                      type="button"
                      onClick={() => handleCopyQuestion(dq.question, idx)}
                      title="Copy discovery question"
                      aria-label={`Copy question ${idx + 1}`}
                      className="shrink-0 rounded-md border border-[#E2E8F0] bg-white p-1.5 text-[#64748B] transition hover:text-[#0F172A]"
                    >
                      {copiedQuestionIdx === idx ? (
                        <Check className="h-3.5 w-3.5 text-[#16A34A]" aria-hidden="true" />
                      ) : (
                        <Copy className="h-3.5 w-3.5" aria-hidden="true" />
                      )}
                    </button>
                  </div>
                  <p className="mt-1.5 text-xs text-[#64748B]">Why ask: {dq.rationale}</p>
                </li>
              ))}
            </ol>
          </div>

          <div>
            <h3 className="text-xs font-semibold uppercase tracking-wide text-[#64748B]">
              2 Likely Objections & Suggested Responses
            </h3>
            <div className="mt-2.5 space-y-3">
              {meetingPrep.objections?.map((obj, idx) => (
                <div
                  key={`${obj.objection}-${idx}`}
                  className="overflow-hidden rounded-lg border border-[#E2E8F0]"
                >
                  <div className="bg-[#FEF3C7]/60 px-3.5 py-2.5">
                    <p className="text-[11px] font-semibold uppercase tracking-wide text-[#92400E]">
                      Objection {idx + 1}
                    </p>
                    <p className="mt-0.5 text-sm font-medium text-[#0F172A]">
                      {obj.objection}
                    </p>
                  </div>
                  <div className="border-t border-[#E2E8F0] bg-[#EFF6FF]/60 px-3.5 py-2.5">
                    <p className="text-[11px] font-semibold uppercase tracking-wide text-[#1E40AF]">
                      Suggested Response
                    </p>
                    <p className="mt-0.5 text-sm text-[#0F172A]">
                      {obj.suggested_response}
                    </p>
                  </div>
                </div>
              ))}
            </div>
          </div>
        </div>
      </section>
    </div>
  );
}
