import { useEffect, useRef, useState } from 'react';
import { CheckCheck, Code2, ExternalLink, Loader2, Send } from 'lucide-react';

const SIMULATOR_QUICK_PROMPTS = ['Razorpay', 'Porter', 'Zomato'];

function renderFormattedLine(line, lineIndex) {
  const parts = line.split(/(\*[^*]+\*)/g);
  return (
    <span key={lineIndex}>
      {parts.map((part, idx) => {
        if (part.startsWith('*') && part.endsWith('*') && part.length > 2) {
          return (
            <strong key={idx} className="font-semibold">
              {part.slice(1, -1)}
            </strong>
          );
        }
        return <span key={idx}>{part}</span>;
      })}
    </span>
  );
}

function WhatsAppText({ text }) {
  const lines = String(text || '').split('\n');
  return (
    <div className="space-y-1 text-sm leading-relaxed text-[#0F172A] break-words">
      {lines.map((line, idx) =>
        line.trim() === '' ? (
          <div key={idx} className="h-1.5" />
        ) : (
          <p key={idx}>{renderFormattedLine(line, idx)}</p>
        )
      )}
    </div>
  );
}

function formatTime(isoString) {
  if (!isoString) {
    return '';
  }
  const parsed = new Date(isoString);
  if (Number.isNaN(parsed.getTime())) {
    return '';
  }
  return parsed.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });
}

function parseMetaPayload(rawJson) {
  if (!rawJson) {
    return null;
  }
  if (typeof rawJson === 'object') {
    return rawJson;
  }
  try {
    return JSON.parse(rawJson);
  } catch {
    return { raw: rawJson };
  }
}

export function WhatsAppSimulatorView({
  messages,
  loadingMessages,
  onTriggerLookup,
  onOpenBriefById,
}) {
  const [companyInput, setCompanyInput] = useState('');
  const [fromNumber, setFromNumber] = useState('919999999999');
  const [submitting, setSubmitting] = useState(false);
  const [pendingCompany, setPendingCompany] = useState('');
  const [error, setError] = useState('');
  const [expandedIds, setExpandedIds] = useState(() => new Set());
  const bottomRef = useRef(null);

  useEffect(() => {
    bottomRef.current?.scrollIntoView({ behavior: 'smooth' });
  }, [messages.length, pendingCompany]);

  function togglePayload(id) {
    setExpandedIds((prev) => {
      const next = new Set(prev);
      if (next.has(id)) {
        next.delete(id);
      } else {
        next.add(id);
      }
      return next;
    });
  }

  async function handleSubmit(e) {
    e.preventDefault();
    const cleaned = companyInput.trim();
    if (!cleaned || submitting) {
      return;
    }
    setError('');
    setSubmitting(true);
    setPendingCompany(cleaned);
    setCompanyInput('');

    try {
      await onTriggerLookup(fromNumber.trim() || '919999999999', cleaned);
    } catch (err) {
      setError(err.message || 'Webhook lookup failed.');
    } finally {
      setPendingCompany('');
      setSubmitting(false);
    }
  }

  return (
    <div className="mx-auto max-w-lg">
      <div className="overflow-hidden rounded-2xl border border-[#CBD5E1] bg-white shadow-sm">
        {/* Authentic WhatsApp Header */}
        <div className="flex items-center justify-between bg-[#075E54] px-4 py-3 text-white">
          <div className="flex items-center gap-3">
            <div className="flex h-9 w-9 items-center justify-center rounded-full bg-[#128C7E] text-sm font-bold">
              FO
            </div>
            <div>
              <h1 className="text-sm font-semibold leading-tight">Autonomous Company Research & Qualification Agent</h1>
              <p className="text-xs text-[#DCF8C6]">
                {submitting ? 'Researching...' : 'Online · Meta v21.0 Webhook Simulator'}
              </p>
            </div>
          </div>
          <span className="rounded-full bg-white/15 px-2.5 py-0.5 text-[11px] font-medium">
            Simulator
          </span>
        </div>

        {/* Sender Phone Bar */}
        <div className="flex items-center justify-between gap-2 border-b border-[#E2E8F0] bg-[#F8FAFC] px-3.5 py-2 text-xs">
          <label htmlFor="wa-sender-phone" className="font-medium text-[#475569]">
            Simulated Sender:
          </label>
          <input
            id="wa-sender-phone"
            type="text"
            value={fromNumber}
            onChange={(e) => setFromNumber(e.target.value)}
            className="w-40 rounded border border-[#E2E8F0] bg-white px-2 py-1 font-mono text-xs text-[#0F172A] outline-none focus:border-[#075E54]"
          />
        </div>

        {/* Chat Thread */}
        <div className="h-[460px] space-y-3 overflow-y-auto bg-[#ECE5DD] p-4">
          {loadingMessages ? (
            <p className="text-center text-xs text-[#475569]">Loading chat history...</p>
          ) : messages.length === 0 && !pendingCompany ? (
            <div className="mx-auto max-w-xs rounded-xl bg-white/90 p-4 text-center text-xs text-[#475569] shadow-xs">
              Send any company name below (e.g. <strong>Razorpay</strong> or{' '}
              <strong>Porter</strong>) to trigger a live <code>POST /api/whatsapp/webhook</code>{' '}
              lookup, or click <strong>Send to WhatsApp</strong> on any brief.
            </div>
          ) : null}

          {messages.map((msg) => {
            const isOutbound = msg.direction === 'outbound';
            const parsedPayload = parseMetaPayload(msg.meta_payload_json);
            const isExpanded = expandedIds.has(msg.id);

            return (
              <div
                key={msg.id}
                className={`flex flex-col ${isOutbound ? 'items-end' : 'items-start'}`}
              >
                <div
                  className={`max-w-[88%] rounded-xl px-3.5 py-2.5 shadow-xs ${
                    isOutbound
                      ? 'rounded-tr-none bg-[#DCF8C6]'
                      : 'rounded-tl-none bg-white'
                  }`}
                >
                  {msg.phone && (
                    <p className="mb-1 font-mono text-[10px] font-medium text-[#475569]">
                      {isOutbound ? `To: ${msg.phone}` : `From: ${msg.phone}`}
                    </p>
                  )}
                  <WhatsAppText text={msg.message} />

                  <div className="mt-1.5 flex items-center justify-end gap-2 text-[10px] text-[#64748B]">
                    {msg.brief_id && (
                      <button
                        type="button"
                        onClick={() => onOpenBriefById(msg.brief_id)}
                        className="inline-flex items-center gap-0.5 font-semibold text-[#075E54] hover:underline"
                      >
                        <span>Open Brief</span>
                        <ExternalLink className="h-2.5 w-2.5" aria-hidden="true" />
                      </button>
                    )}
                    <span>{formatTime(msg.timestamp)}</span>
                    {isOutbound && (
                      <CheckCheck className="h-3.5 w-3.5 text-[#2563EB]" aria-hidden="true" />
                    )}
                  </div>
                </div>

                {parsedPayload && (
                  <div className="mt-1 max-w-[88%]">
                    <button
                      type="button"
                      onClick={() => togglePayload(msg.id)}
                      className="inline-flex items-center gap-1 rounded px-1.5 py-0.5 text-[11px] font-medium text-[#475569] hover:bg-black/5 hover:text-[#0F172A]"
                    >
                      <Code2 className="h-3 w-3" aria-hidden="true" />
                      <span>
                        {isExpanded ? 'Hide Meta v21.0 Payload' : '{ } View Meta v21.0 Payload'}
                      </span>
                    </button>

                    {isExpanded && (
                      <pre
                        tabIndex={0}
                        className="mt-1 max-h-56 overflow-auto rounded-lg border border-[#CBD5E1] bg-[#0F172A] p-2.5 font-mono text-xs text-[#E2E8F0]"
                      >
                        <code>{JSON.stringify(parsedPayload, null, 2)}</code>
                      </pre>
                    )}
                  </div>
                )}
              </div>
            );
          })}

          {pendingCompany && (
            <>
              <div className="flex justify-start">
                <div className="max-w-[85%] rounded-xl rounded-tl-none bg-white px-3.5 py-2 shadow-xs">
                  <p className="text-sm text-[#0F172A]">{pendingCompany}</p>
                </div>
              </div>
              <div className="flex justify-end">
                <div className="inline-flex items-center gap-2 rounded-xl rounded-tr-none bg-[#DCF8C6] px-3.5 py-2 text-xs font-medium text-[#075E54] shadow-xs">
                  <Loader2 className="h-3.5 w-3.5 animate-spin" aria-hidden="true" />
                  <span>Researching {pendingCompany}...</span>
                </div>
              </div>
            </>
          )}

          <div ref={bottomRef} />
        </div>

        {error && (
          <div className="border-t border-[#FECACA] bg-[#FEF2F2] px-3.5 py-2 text-xs text-[#991B1B]">
            {error}
          </div>
        )}

        {/* Quick Prompt Chips */}
        <div className="flex flex-wrap items-center gap-1.5 border-t border-[#E2E8F0] bg-white px-3 py-2">
          <span className="text-[11px] font-medium text-[#64748B]">Try:</span>
          {SIMULATOR_QUICK_PROMPTS.map((company) => (
            <button
              key={company}
              type="button"
              disabled={submitting}
              onClick={() => setCompanyInput(company)}
              className="rounded-full border border-[#E2E8F0] bg-[#F8FAFC] px-2.5 py-0.5 text-[11px] font-medium text-[#334155] transition hover:border-[#075E54] hover:text-[#075E54] disabled:opacity-50"
            >
              {company}
            </button>
          ))}
        </div>

        {/* Bottom Chat Input */}
        <form
          onSubmit={handleSubmit}
          className="flex items-center gap-2 border-t border-[#E2E8F0] bg-[#F8FAFC] p-3"
        >
          <input
            type="text"
            value={companyInput}
            onChange={(e) => setCompanyInput(e.target.value)}
            disabled={submitting}
            placeholder="Send company name (e.g., Razorpay)..."
            aria-label="Send company name to WhatsApp simulator"
            className="flex-1 rounded-full border border-[#E2E8F0] bg-white px-4 py-2 text-sm text-[#0F172A] placeholder-[#94A3B8] outline-none focus:border-[#075E54] disabled:bg-[#F1F5F9]"
          />
          <button
            type="submit"
            disabled={submitting || !companyInput.trim()}
            aria-label="Send message"
            className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full bg-[#075E54] text-white transition hover:bg-[#064E46] disabled:opacity-50"
          >
            {submitting ? (
              <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />
            ) : (
              <Send className="h-4 w-4" aria-hidden="true" />
            )}
          </button>
        </form>
      </div>
    </div>
  );
}
