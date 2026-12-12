import { ExternalLink, ShieldAlert, ShieldCheck, HelpCircle } from 'lucide-react';

const CONFIDENCE_STYLES = {
  Verified: {
    classes: 'bg-[#DCFCE7] text-[#166534] border-[#BBF7D0]',
    Icon: ShieldCheck,
  },
  Inferred: {
    classes: 'bg-[#FEF3C7] text-[#92400E] border-[#FDE68A]',
    Icon: ShieldAlert,
  },
  'Not found': {
    classes: 'bg-[#F1F5F9] text-[#475569] border-[#E2E8F0]',
    Icon: HelpCircle,
  },
};

const MODEL_STYLES = {
  B2B: 'bg-[#DBEAFE] text-[#1E40AF] border-[#BFDBFE]',
  B2C: 'bg-[#F3E8FF] text-[#6B21A8] border-[#E9D5FF]',
  Both: 'bg-[#E0F2FE] text-[#075985] border-[#BAE6FD]',
  Unknown: 'bg-[#F1F5F9] text-[#475569] border-[#E2E8F0]',
};

export function ConfidenceBadge({ confidence = 'Not found' }) {
  const config = CONFIDENCE_STYLES[confidence] || CONFIDENCE_STYLES['Not found'];
  const Icon = config.Icon;

  return (
    <span
      className={`inline-flex items-center gap-1 rounded-full border px-2 py-0.5 text-xs font-medium whitespace-nowrap ${config.classes}`}
    >
      <Icon className="h-3 w-3 shrink-0" aria-hidden="true" />
      <span>{confidence}</span>
    </span>
  );
}

export function BusinessModelBadge({ model = 'Unknown', size = 'md' }) {
  const style = MODEL_STYLES[model] || MODEL_STYLES.Unknown;
  const sizing = size === 'sm' ? 'px-1.5 py-0.5 text-[11px]' : 'px-2.5 py-1 text-xs';

  return (
    <span
      className={`inline-flex items-center rounded-md border font-semibold whitespace-nowrap ${sizing} ${style}`}
    >
      {model}
    </span>
  );
}

export function SourceLink({ url, label = 'Source' }) {
  if (!url) {
    return null;
  }

  return (
    <a
      href={url}
      target="_blank"
      rel="noopener noreferrer"
      title={url}
      className="inline-flex items-center gap-1 rounded border border-[#E2E8F0] bg-[#F8FAFC] px-2 py-0.5 text-xs font-medium text-[#2563EB] transition hover:border-[#BFDBFE] hover:bg-[#EFF6FF]"
    >
      <span>{label}</span>
      <ExternalLink className="h-3 w-3 shrink-0" aria-hidden="true" />
    </a>
  );
}
