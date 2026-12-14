import { useEffect, useRef, useState } from 'react';
import {
  AlertCircle,
  Check,
  CheckCircle2,
  Download,
  FileSpreadsheet,
  Globe,
  Loader2,
  Search,
  ShieldCheck,
  Sparkles,
  Upload,
} from 'lucide-react';
import { BusinessModelBadge } from './ConfidenceBadge';

const QUICK_TEST_COMPANIES = [
  'Google',
  'Microsoft',
  'Apple',
  'Facebook',
  'Tesla',
  'Razorpay',
  'Zomato',
  'Amazon'
];

const PIPELINE_STEPS = [
  { node: 'plan_queries', label: 'Planning targeted search queries...' },
  { node: 'web_search', label: 'Searching live web sources (Tavily)...' },
  { node: 'extract_and_classify', label: 'Extracting & classifying B2B/B2C evidence...' },
  { node: 'verify_and_guard', label: 'Running hallucination guard & URL verification...' },
  { node: 'generate_meeting_prep', label: 'Generating tailored meeting prep...' },
];

const SAMPLE_CSV_CONTENT = [
  'company',
  'Razorpay',
  'Porter',
  'Zomato',
  'hflkshfkdsb',
].join('\n');

function ResearchProgressIndicator() {
  const [stepIndex, setStepIndex] = useState(0);
  const [elapsedSeconds, setElapsedSeconds] = useState(0);

  useEffect(() => {
    const stepTimer = setInterval(() => {
      setStepIndex((prev) => (prev < PIPELINE_STEPS.length - 1 ? prev + 1 : prev));
    }, 2600);

    const clockTimer = setInterval(() => {
      setElapsedSeconds((prev) => prev + 1);
    }, 1000);

    return () => {
      clearInterval(stepTimer);
      clearInterval(clockTimer);
    };
  }, []);

  return (
    <div
      role="status"
      aria-live="polite"
      className="mt-5 rounded-xl border border-[#BFDBFE] bg-[#EFF6FF]/70 p-4"
    >
      <div className="flex items-center justify-between gap-3">
        <div className="flex items-center gap-2.5 min-w-0">
          <Loader2
            className="h-4 w-4 shrink-0 animate-spin text-[#2563EB]"
            aria-hidden="true"
          />
          <p className="truncate text-sm font-semibold text-[#1E3A8A]">
            {PIPELINE_STEPS[stepIndex].label}
          </p>
        </div>
        <span className="shrink-0 rounded-full bg-white px-2.5 py-0.5 font-mono text-xs font-medium text-[#2563EB] border border-[#BFDBFE]">
          {elapsedSeconds}s
        </span>
      </div>

      <ol className="mt-3.5 grid grid-cols-1 gap-2 sm:grid-cols-5">
        {PIPELINE_STEPS.map((step, idx) => {
          const isDone = idx < stepIndex;
          const isCurrent = idx === stepIndex;
          return (
            <li
              key={step.node}
              className={`flex items-center gap-1.5 rounded-lg border px-2.5 py-1.5 text-xs transition ${
                isDone
                  ? 'border-[#BBF7D0] bg-[#DCFCE7] text-[#166534]'
                  : isCurrent
                    ? 'border-[#93C5FD] bg-white font-semibold text-[#1E40AF] shadow-2xs'
                    : 'border-[#E2E8F0] bg-white/60 text-[#64748B]'
              }`}
            >
              {isDone ? (
                <Check className="h-3 w-3 shrink-0" aria-hidden="true" />
              ) : isCurrent ? (
                <Loader2 className="h-3 w-3 shrink-0 animate-spin" aria-hidden="true" />
              ) : (
                <span className="h-1.5 w-1.5 shrink-0 rounded-full bg-[#CBD5E1]" />
              )}
              <span className="truncate font-mono text-[11px]">{step.node}</span>
            </li>
          );
        })}
      </ol>

      {elapsedSeconds >= 12 && (
        <p className="mt-2.5 text-xs text-[#1D4ED8]">
          Live search + LLM synthesis in progress (free-tier cold starts may take ~45s).
        </p>
      )}
    </div>
  );
}

export function ResearchInputView({
  onRunSingle,
  onRunBatch,
  onOpenBrief,
  isLoading,
  error,
  batchResult,
}) {
  const [mode, setMode] = useState('single');
  const [companyInput, setCompanyInput] = useState('');
  const [selectedFile, setSelectedFile] = useState(null);
  const [isDragging, setIsDragging] = useState(false);
  const fileInputRef = useRef(null);

  function handleSingleSubmit(e) {
    e.preventDefault();
    const cleaned = companyInput.trim();
    if (!cleaned || isLoading) {
      return;
    }
    onRunSingle(cleaned);
  }

  function handleQuickTest(name) {
    if (isLoading) {
      return;
    }
    setCompanyInput(name);
    onRunSingle(name);
  }

  function handleFileSelected(file) {
    if (!file) {
      return;
    }
    setSelectedFile(file);
  }

  function handleDrop(e) {
    e.preventDefault();
    setIsDragging(false);
    const dropped = e.dataTransfer.files?.[0];
    if (dropped) {
      handleFileSelected(dropped);
    }
  }

  function handleBatchSubmit(e) {
    e.preventDefault();
    if (!selectedFile || isLoading) {
      return;
    }
    onRunBatch(selectedFile);
  }

  function handleDownloadSampleCsv() {
    const blob = new Blob([SAMPLE_CSV_CONTENT], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.download = 'sample_companies.csv';
    link.click();
    URL.revokeObjectURL(url);
  }

  return (
    <div className="mx-auto max-w-3xl space-y-6">
      <div className="flex flex-col gap-3 sm:flex-row sm:items-end sm:justify-between">
        <div>
          <span className="inline-flex items-center gap-1.5 rounded-full border border-[#BFDBFE] bg-[#EFF6FF] px-2.5 py-0.5 text-xs font-semibold text-[#1E40AF]">
            <Sparkles className="h-3 w-3" aria-hidden="true" />
            <span>Autonomous Sales Qualification Agent</span>
          </span>
          <h1 className="mt-2 text-2xl font-semibold tracking-tight text-[#0F172A]">
            Company Research & Qualification
          </h1>
          <p className="mt-1 text-sm text-[#475569]">
            Live web intelligence with B2B/B2C evidence, URL-verified citations, and Meeting Prep (discovery questions & objection handling) for your sales outreach.
          </p>
        </div>
      </div>

      <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-3">
        <div className="flex items-center gap-2.5 rounded-lg border border-[#E2E8F0] bg-white px-3.5 py-2.5">
          <Globe className="h-4 w-4 shrink-0 text-[#2563EB]" aria-hidden="true" />
          <div>
            <p className="text-xs font-semibold text-[#0F172A]">Live Web Search</p>
            <p className="text-[11px] text-[#64748B]">Tavily + DuckDuckGo fallback</p>
          </div>
        </div>
        <div className="flex items-center gap-2.5 rounded-lg border border-[#E2E8F0] bg-white px-3.5 py-2.5">
          <ShieldCheck className="h-4 w-4 shrink-0 text-[#16A34A]" aria-hidden="true" />
          <div>
            <p className="text-xs font-semibold text-[#0F172A]">Zero Hallucination Guard</p>
            <p className="text-[11px] text-[#64748B]">URL whitelist + Verified tags</p>
          </div>
        </div>
        <div className="flex items-center gap-2.5 rounded-lg border border-[#E2E8F0] bg-white px-3.5 py-2.5">
          <FileSpreadsheet className="h-4 w-4 shrink-0 text-[#0F172A]" aria-hidden="true" />
          <div>
            <p className="text-xs font-semibold text-[#0F172A]">Batch & Multi-Export</p>
            <p className="text-[11px] text-[#64748B]">CSV batch (5) · PDF / CSV / JSON</p>
          </div>
        </div>
      </div>

      <section className="rounded-xl border border-[#E2E8F0] bg-white p-6 shadow-xs">
        <div
          className="inline-flex rounded-lg border border-[#E2E8F0] bg-[#F8FAFC] p-1"
          role="tablist"
          aria-label="Research input mode"
        >
          <button
            type="button"
            role="tab"
            aria-selected={mode === 'single'}
            onClick={() => setMode('single')}
            className={`rounded-md px-3.5 py-1.5 text-sm font-medium transition ${
              mode === 'single'
                ? 'bg-[#0F172A] text-white shadow-xs'
                : 'text-[#475569] hover:text-[#0F172A]'
            }`}
          >
            Single Company
          </button>
          <button
            type="button"
            role="tab"
            aria-selected={mode === 'batch'}
            onClick={() => setMode('batch')}
            className={`rounded-md px-3.5 py-1.5 text-sm font-medium transition ${
              mode === 'batch'
                ? 'bg-[#0F172A] text-white shadow-xs'
                : 'text-[#475569] hover:text-[#0F172A]'
            }`}
          >
            Batch CSV (Max 5)
          </button>
        </div>

        {mode === 'single' ? (
          <form onSubmit={handleSingleSubmit} className="mt-5 space-y-4">
            <div>
              <label
                htmlFor="company-input"
                className="block text-sm font-medium text-[#0F172A]"
              >
                Company Name or Website URL
              </label>
              <div className="mt-1.5 flex flex-col gap-2.5 sm:flex-row">
                <div className="relative flex-1">
                  <Search
                    className="pointer-events-none absolute left-3 top-3 h-4 w-4 text-[#94A3B8]"
                    aria-hidden="true"
                  />
                  <input
                    id="company-input"
                    type="text"
                    value={companyInput}
                    onChange={(e) => setCompanyInput(e.target.value)}
                    disabled={isLoading}
                    placeholder="Enter company name or URL, e.g., Razorpay"
                    className="w-full rounded-lg border border-[#E2E8F0] bg-white py-2.5 pl-9 pr-3 text-sm text-[#0F172A] placeholder-[#94A3B8] outline-none transition focus:border-[#2563EB] disabled:bg-[#F8FAFC]"
                  />
                </div>
                <button
                  type="submit"
                  disabled={isLoading || !companyInput.trim()}
                  className="inline-flex items-center justify-center gap-2 rounded-lg bg-[#2563EB] px-5 py-2.5 text-sm font-semibold text-white transition hover:bg-[#1D4ED8] disabled:cursor-not-allowed disabled:opacity-50"
                >
                  {isLoading ? (
                    <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />
                  ) : (
                    <Sparkles className="h-4 w-4" aria-hidden="true" />
                  )}
                  <span>Research Company</span>
                </button>
              </div>
            </div>

            <div className="flex flex-wrap items-center gap-2 pt-1">
              <span className="text-xs font-medium text-[#64748B]">Quick test:</span>
              {QUICK_TEST_COMPANIES.map((sample) => (
                <button
                  key={sample}
                  type="button"
                  disabled={isLoading}
                  onClick={() => handleQuickTest(sample)}
                  className="rounded-full border border-[#E2E8F0] bg-[#F8FAFC] px-3 py-1 text-xs font-medium text-[#334155] transition hover:border-[#BFDBFE] hover:bg-[#EFF6FF] hover:text-[#2563EB] disabled:opacity-50"
                >
                  {sample}
                </button>
              ))}
            </div>
          </form>
        ) : (
          <form onSubmit={handleBatchSubmit} className="mt-5 space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <p className="text-sm font-medium text-[#0F172A]">
                Upload CSV File{' '}
                <span className="ml-1 rounded bg-[#F1F5F9] px-2 py-0.5 text-xs font-medium text-[#475569]">
                  Max 5 companies
                </span>
              </p>
              <button
                type="button"
                onClick={handleDownloadSampleCsv}
                className="inline-flex items-center gap-1.5 text-xs font-medium text-[#2563EB] hover:underline"
              >
                <Download className="h-3.5 w-3.5" aria-hidden="true" />
                <span>Download Sample CSV</span>
              </button>
            </div>

            <div
              onDragOver={(e) => {
                e.preventDefault();
                setIsDragging(true);
              }}
              onDragLeave={() => setIsDragging(false)}
              onDrop={handleDrop}
              onClick={() => fileInputRef.current?.click()}
              className={`cursor-pointer rounded-xl border-2 border-dashed p-6 text-center transition ${
                isDragging
                  ? 'border-[#2563EB] bg-[#EFF6FF]'
                  : 'border-[#CBD5E1] bg-[#F8FAFC] hover:border-[#94A3B8]'
              }`}
            >
              <input
                ref={fileInputRef}
                type="file"
                accept=".csv,text/csv"
                className="hidden"
                onChange={(e) => handleFileSelected(e.target.files?.[0])}
              />
              <Upload
                className="mx-auto h-7 w-7 text-[#64748B]"
                aria-hidden="true"
              />
              {selectedFile ? (
                <div className="mt-2 inline-flex items-center gap-2 rounded-lg border border-[#E2E8F0] bg-white px-3 py-1.5 text-sm font-medium text-[#0F172A]">
                  <FileSpreadsheet className="h-4 w-4 text-[#2563EB]" aria-hidden="true" />
                  <span>{selectedFile.name}</span>
                </div>
              ) : (
                <>
                  <p className="mt-2 text-sm font-medium text-[#0F172A]">
                    Drag and drop your CSV here, or click to browse
                  </p>
                  <p className="mt-1 text-xs text-[#64748B]">
                    One company name or URL per row · Maximum 5 companies per batch
                  </p>
                </>
              )}
            </div>

            <div className="flex justify-end">
              <button
                type="submit"
                disabled={isLoading || !selectedFile}
                className="inline-flex items-center gap-2 rounded-lg bg-[#2563EB] px-5 py-2.5 text-sm font-semibold text-white transition hover:bg-[#1D4ED8] disabled:cursor-not-allowed disabled:opacity-50"
              >
                {isLoading ? (
                  <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />
                ) : (
                  <Upload className="h-4 w-4" aria-hidden="true" />
                )}
                <span>Run Batch Research</span>
              </button>
            </div>
          </form>
        )}

        {isLoading && <ResearchProgressIndicator />}

        {error && (
          <div
            role="alert"
            className="mt-5 flex items-start gap-2.5 rounded-lg border border-[#FECACA] bg-[#FEF2F2] p-3.5 text-sm text-[#991B1B]"
          >
            <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" aria-hidden="true" />
            <span>{error}</span>
          </div>
        )}
      </section>

      {batchResult && (
        <section className="rounded-xl border border-[#E2E8F0] bg-white p-5 shadow-xs">
          <div className="flex items-center justify-between">
            <h2 className="text-sm font-semibold text-[#0F172A]">
              Batch Results ({batchResult.succeeded}/{batchResult.total} completed)
            </h2>
            {batchResult.failed > 0 && (
              <span className="text-xs font-medium text-[#B91C1C]">
                {batchResult.failed} failed
              </span>
            )}
          </div>
          <ul className="mt-3 divide-y divide-[#E2E8F0]">
            {batchResult.results.map((item) => (
              <li
                key={item.company_input}
                className="flex flex-wrap items-center justify-between gap-3 py-2.5"
              >
                <div className="flex items-center gap-2.5">
                  {item.status === 'success' ? (
                    <CheckCircle2 className="h-4 w-4 text-[#16A34A]" aria-hidden="true" />
                  ) : (
                    <AlertCircle className="h-4 w-4 text-[#DC2626]" aria-hidden="true" />
                  )}
                  <div>
                    <p className="text-sm font-medium text-[#0F172A]">
                      {item.brief?.company_name || item.company_input}
                    </p>
                    {item.error && (
                      <p className="text-xs text-[#B91C1C]">{item.error}</p>
                    )}
                  </div>
                </div>
                {item.brief && (
                  <div className="flex items-center gap-2">
                    <BusinessModelBadge
                      model={item.brief.classification.business_model}
                      size="sm"
                    />
                    <button
                      type="button"
                      onClick={() => onOpenBrief(item.brief)}
                      className="rounded-lg border border-[#E2E8F0] bg-[#F8FAFC] px-3 py-1 text-xs font-semibold text-[#2563EB] hover:bg-[#EFF6FF]"
                    >
                      View Brief
                    </button>
                  </div>
                )}
              </li>
            ))}
          </ul>
        </section>
      )}
    </div>
  );
}
