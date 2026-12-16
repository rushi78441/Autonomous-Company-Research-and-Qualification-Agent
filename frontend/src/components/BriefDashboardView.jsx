import { useEffect, useRef, useState } from 'react';
import {
  Building2,
  Check,
  ChevronDown,
  ChevronUp,
  Copy,
  Download,
  ExternalLink,
  Globe,
  Link2,
  MessageSquare,
  Newspaper,
  Phone,
  ShieldCheck,
  Sparkles,
  Users,
} from 'lucide-react';
import { getExportUrl } from '../api';
import { BusinessModelBadge, ConfidenceBadge, SourceLink } from './ConfidenceBadge';

function formatBriefForWhatsAppText(brief) {
  const topEvidence =
    brief.classification?.evidence?.[0]?.value || brief.classification?.rationale || '';
  const overview = (brief.profile?.summary?.value || 'Not found').split('\n')[0].trim();
  const turnover = brief.profile?.turnover;
  const turnoverText = turnover?.value
    ? `${turnover.value} (${turnover.confidence || 'Not found'})`
    : 'Not found';
  const turnoverCr =
    brief.profile?.turnover_inr_crore !== null &&
    brief.profile?.turnover_inr_crore !== undefined
      ? ` · ~${brief.profile.turnover_inr_crore} Cr INR`
      : '';
  const probability =
    brief.profile?.client_probability || brief.turnover_qualification || 'Unknown';

  const lines = [
    `*${brief.company_name}*`,
    `• *Model:* ${brief.classification?.business_model || 'Unknown'} (${brief.classification?.confidence || 'Not found'})${topEvidence ? ` — ${topEvidence}` : ''}`,
    `• *Revenue / Turnover:* ${turnoverText}${turnoverCr}`,
    `• *Client Probability:* *${probability}*`,
    `• *Overview:* ${overview}`,
  ];

  const questions = brief.meeting_prep?.discovery_questions || [];
  if (questions.length > 0) {
    lines.push('', '*Discovery Questions:*');
    questions.slice(0, 3).forEach((dq, idx) => {
      lines.push(`• ${idx + 1}. ${dq.question}`);
    });
  }

  const objections = brief.meeting_prep?.objections || [];
  if (objections.length > 0) {
    lines.push('', '*Objections & Suggested Responses:*');
    objections.slice(0, 2).forEach((obj, idx) => {
      lines.push(`• *Obj ${idx + 1}:* ${obj.objection}`);
      lines.push(`  *Resp:* ${obj.suggested_response}`);
    });
  }

  return lines.join('\n');
}

function computeCitationStats(brief) {
  const tags = [
    brief.classification?.confidence,
    ...(brief.classification?.evidence || []).map((item) => item.confidence),
    brief.profile?.summary?.confidence,
    brief.profile?.size?.confidence,
    brief.profile?.locations?.confidence,
    brief.profile?.turnover?.confidence,
    ...(brief.profile?.recent_news || []).map((item) => item.confidence),
    ...(brief.profile?.competitors || []).map((item) => item.confidence),
    ...(brief.profile?.decision_makers || []).map((item) => item.confidence),
  ].filter(Boolean);

  return tags.reduce(
    (acc, tag) => {
      if (tag === 'Verified') acc.verified += 1;
      else if (tag === 'Inferred') acc.inferred += 1;
      else acc.notFound += 1;
      return acc;
    },
    { verified: 0, inferred: 0, notFound: 0 }
  );
}

const PROBABILITY_STYLES = {
  High: 'bg-[#DCFCE7] text-[#166534] border-[#BBF7D0]',
  Medium: 'bg-[#FEF3C7] text-[#92400E] border-[#FDE68A]',
  Low: 'bg-[#FEE2E2] text-[#991B1B] border-[#FECACA]',
  Unknown: 'bg-[#F1F5F9] text-[#475569] border-[#E2E8F0]',
};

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
  const [sourcesOpen, setSourcesOpen] = useState(false);
  const [phoneInput, setPhoneInput] = useState('919999999999');
  const [copiedQuestionIdx, setCopiedQuestionIdx] = useState(null);
  const [copiedBrief, setCopiedBrief] = useState(false);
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

  async function handleCopyBrief() {
    try {
      await navigator.clipboard.writeText(formattedWhatsAppText);
      setCopiedBrief(true);
      setTimeout(() => setCopiedBrief(false), 1800);
    } catch {
      // Clipboard API unavailable
    }
  }

  async function handleSimulatorSend() {
    const target = phoneInput.trim() || '919999999999';
    if (sendingWhatsApp) {
      return;
    }
    await onSendToWhatsApp(brief.id, target);
  }

  const cleanNumber = phoneInput.replace(/\D/g, '');
  const formattedWhatsAppText = formatBriefForWhatsAppText(brief);
  const realWhatsAppUrl = cleanNumber
    ? `https://wa.me/${cleanNumber}?text=${encodeURIComponent(formattedWhatsAppText)}`
    : `https://wa.me/?text=${encodeURIComponent(formattedWhatsAppText)}`;
  const citationStats = computeCitationStats(brief);
  const sourceCount = brief.sources?.length || 0;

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

          <div className="flex flex-wrap items-center gap-2">
            <div className="relative">
              <label htmlFor="brief-wa-phone" className="sr-only">
                Recipient WhatsApp number
              </label>
              <Phone
                className="pointer-events-none absolute left-2.5 top-2.5 h-3.5 w-3.5 text-[#64748B]"
                aria-hidden="true"
              />
              <input
                id="brief-wa-phone"
                type="text"
                value={phoneInput}
                onChange={(e) => setPhoneInput(e.target.value)}
                placeholder="919999999999"
                className="w-36 rounded-lg border border-[#E2E8F0] bg-[#F8FAFC] py-2 pl-8 pr-2.5 font-mono text-xs text-[#0F172A] placeholder-[#94A3B8] outline-none transition focus:border-[#075E54] focus:bg-white"
              />
            </div>

            <button
              type="button"
              onClick={handleSimulatorSend}
              disabled={sendingWhatsApp}
              className="inline-flex items-center gap-1.5 rounded-lg bg-[#075E54] px-3.5 py-2 text-xs font-semibold text-white transition hover:bg-[#064E46] disabled:opacity-60 sm:text-sm"
            >
              <MessageSquare className="h-4 w-4 shrink-0" aria-hidden="true" />
              <span>
                {sendingWhatsApp ? 'Sending...' : 'Send to WhatsApp (Simulator)'}
              </span>
            </button>

            <a
              href={realWhatsAppUrl}
              target="_blank"
              rel="noopener noreferrer"
              className="inline-flex items-center gap-1.5 rounded-lg border border-[#BBF7D0] bg-[#F0FDF4] px-3.5 py-2 text-xs font-semibold text-[#166534] transition hover:bg-[#DCFCE7] sm:text-sm"
            >
              <span>Open in Real WhatsApp</span>
              <ExternalLink className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
            </a>

            <button
              type="button"
              onClick={handleCopyBrief}
              className="inline-flex items-center gap-1.5 rounded-lg border border-[#E2E8F0] bg-white px-3 py-2 text-xs font-medium text-[#0F172A] transition hover:bg-[#F8FAFC] sm:text-sm"
            >
              {copiedBrief ? (
                <Check className="h-4 w-4 text-[#16A34A]" aria-hidden="true" />
              ) : (
                <Copy className="h-4 w-4 text-[#475569]" aria-hidden="true" />
              )}
              <span>{copiedBrief ? 'Copied' : 'Copy'}</span>
            </button>

            <div className="relative" ref={exportMenuRef}>
              <button
                type="button"
                aria-haspopup="menu"
                aria-expanded={exportOpen}
                onClick={() => setExportOpen((prev) => !prev)}
                className="inline-flex items-center gap-1.5 rounded-lg border border-[#E2E8F0] bg-white px-3.5 py-2 text-xs font-medium text-[#0F172A] transition hover:bg-[#F8FAFC] sm:text-sm"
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

        {/* Citation & Hallucination Guard Audit Bar */}
        <div className="mt-4 flex flex-wrap items-center justify-between gap-2.5 border-t border-[#E2E8F0] pt-3.5 text-xs">
          <div className="flex flex-wrap items-center gap-2">
            <span className="font-semibold text-[#475569]">Hallucination Guard Audit:</span>
            <span className="rounded-full bg-[#DCFCE7] px-2.5 py-0.5 font-medium text-[#166534]">
              {citationStats.verified} Verified
            </span>
            <span className="rounded-full bg-[#FEF3C7] px-2.5 py-0.5 font-medium text-[#92400E]">
              {citationStats.inferred} Inferred
            </span>
            <span className="rounded-full bg-[#F1F5F9] px-2.5 py-0.5 font-medium text-[#475569]">
              {citationStats.notFound} Not found
            </span>
          </div>

          <button
            type="button"
            onClick={() => setSourcesOpen((prev) => !prev)}
            className="inline-flex items-center gap-1.5 rounded-md border border-[#E2E8F0] bg-[#F8FAFC] px-2.5 py-1 font-medium text-[#2563EB] transition hover:bg-[#EFF6FF]"
          >
            <Link2 className="h-3.5 w-3.5" aria-hidden="true" />
            <span>{sourceCount} Audited Web Sources</span>
            {sourcesOpen ? (
              <ChevronUp className="h-3.5 w-3.5" aria-hidden="true" />
            ) : (
              <ChevronDown className="h-3.5 w-3.5" aria-hidden="true" />
            )}
          </button>
        </div>

        {sourcesOpen && (
          <div className="mt-3 rounded-lg border border-[#E2E8F0] bg-[#F8FAFC] p-3">
            {sourceCount > 0 ? (
              <ul className="grid grid-cols-1 gap-2 sm:grid-cols-2">
                {brief.sources.map((src, idx) => (
                  <li
                    key={`${src.source_url}-${idx}`}
                    className="rounded-md border border-[#E2E8F0] bg-white p-2.5 text-xs"
                  >
                    <a
                      href={src.source_url}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="inline-flex items-center gap-1 font-semibold text-[#2563EB] hover:underline break-all"
                    >
                      <span>{src.title || src.source_url}</span>
                      <ExternalLink className="h-3 w-3 shrink-0" aria-hidden="true" />
                    </a>
                    {src.snippet && (
                      <p className="mt-1 line-clamp-2 text-[#475569]">{src.snippet}</p>
                    )}
                  </li>
                ))}
              </ul>
            ) : (
              <p className="text-xs text-[#64748B]">
                No live sources were retrieved for this lookup.
              </p>
            )}
          </div>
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
              <div className="flex flex-wrap items-center justify-between gap-2">
                <span className="text-xs font-semibold uppercase tracking-wide text-[#64748B]">
                  Annual Turnover & Client Probability
                </span>
                <div className="flex flex-wrap items-center gap-1.5">
                  <span
                    className={`inline-flex items-center rounded-full border px-2 py-0.5 text-xs font-semibold ${
                      PROBABILITY_STYLES[profile.client_probability || 'Unknown'] ||
                      PROBABILITY_STYLES.Unknown
                    }`}
                  >
                    Probability: {profile.client_probability || 'Unknown'}
                  </span>
                  <ConfidenceBadge confidence={profile.turnover?.confidence || 'Not found'} />
                  <SourceLink url={profile.turnover?.source_url} />
                </div>
              </div>
              <p className="mt-1.5 text-sm leading-relaxed text-[#0F172A]">
                {profile.turnover?.value || 'Not found'}
                {profile.turnover_inr_crore !== null &&
                  profile.turnover_inr_crore !== undefined && (
                    <span className="ml-2 text-xs text-[#64748B]">
                      ({profile.turnover_inr_crore} Cr INR)
                    </span>
                  )}
              </p>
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
            Tailored Meeting Prep (Sales Pitch)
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
