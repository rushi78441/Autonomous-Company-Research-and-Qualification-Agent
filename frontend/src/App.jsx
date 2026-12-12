import { useCallback, useEffect, useState } from 'react';
import { CheckCircle2, Menu, MessageSquare, Plus } from 'lucide-react';
import {
  checkHealth,
  deleteBriefItem,
  fetchBriefDetail,
  fetchHistory,
  fetchWhatsAppMessages,
  researchBatchCsv,
  researchCompany,
  sendBriefToWhatsApp,
  triggerWhatsAppWebhook,
} from './api';
import { BriefDashboardView } from './components/BriefDashboardView';
import { ResearchInputView } from './components/ResearchInputView';
import { Sidebar } from './components/Sidebar';
import { WhatsAppSimulatorView } from './components/WhatsAppSimulatorView';

export function App() {
  const [activeView, setActiveView] = useState('research');
  const [history, setHistory] = useState([]);
  const [loadingHistory, setLoadingHistory] = useState(true);
  const [activeBrief, setActiveBrief] = useState(null);

  const [researchLoading, setResearchLoading] = useState(false);
  const [researchError, setResearchError] = useState('');
  const [batchResult, setBatchResult] = useState(null);

  const [whatsappMessages, setWhatsappMessages] = useState([]);
  const [loadingMessages, setLoadingMessages] = useState(false);
  const [sendingWhatsApp, setSendingWhatsApp] = useState(false);

  const [backendOnline, setBackendOnline] = useState(null);
  const [mobileSidebarOpen, setMobileSidebarOpen] = useState(false);
  const [toastMessage, setToastMessage] = useState('');

  function showToast(message) {
    setToastMessage(message);
    setTimeout(() => {
      setToastMessage((prev) => (prev === message ? '' : prev));
    }, 2600);
  }

  const refreshHistory = useCallback(async () => {
    try {
      const items = await fetchHistory();
      setHistory(items);
    } catch {
      // Handled by backendOnline indicator
    } finally {
      setLoadingHistory(false);
    }
  }, []);

  const refreshMessages = useCallback(async () => {
    setLoadingMessages(true);
    try {
      const msgs = await fetchWhatsAppMessages();
      setWhatsappMessages(msgs);
    } catch {
      // Ignore if backend is offline
    } finally {
      setLoadingMessages(false);
    }
  }, []);

  useEffect(() => {
    let cancelled = false;
    checkHealth()
      .then(() => {
        if (!cancelled) setBackendOnline(true);
      })
      .catch(() => {
        if (!cancelled) setBackendOnline(false);
      });

    fetchHistory()
      .then((items) => {
        if (!cancelled) setHistory(items);
      })
      .catch(() => {})
      .finally(() => {
        if (!cancelled) setLoadingHistory(false);
      });

    fetchWhatsAppMessages()
      .then((msgs) => {
        if (!cancelled) setWhatsappMessages(msgs);
      })
      .catch(() => {});

    return () => {
      cancelled = true;
    };
  }, []);

  async function handleSelectBrief(briefId) {
    setResearchError('');
    try {
      const detail = await fetchBriefDetail(briefId);
      setActiveBrief(detail);
      setActiveView('brief');
    } catch (err) {
      setResearchError(err.message || 'Unable to load saved brief.');
      setActiveView('research');
    }
  }

  async function handleDeleteBrief(briefId) {
    try {
      await deleteBriefItem(briefId);
      setHistory((prev) => prev.filter((item) => item.id !== briefId));
      if (activeBrief?.id === briefId) {
        setActiveBrief(null);
        setActiveView('research');
      }
      showToast('Removed brief from history');
    } catch {
      // Ignore deletion error
    }
  }

  async function handleRunSingle(company) {
    setResearchLoading(true);
    setResearchError('');
    setBatchResult(null);
    try {
      const brief = await researchCompany(company);
      setBackendOnline(true);
      setActiveBrief(brief);
      setActiveView('brief');
      await refreshHistory();
    } catch (err) {
      setResearchError(err.message || 'Company research failed.');
    } finally {
      setResearchLoading(false);
    }
  }

  async function handleRunBatch(file) {
    setResearchLoading(true);
    setResearchError('');
    setBatchResult(null);
    try {
      const res = await researchBatchCsv(file);
      setBackendOnline(true);
      setBatchResult(res);
      await refreshHistory();
    } catch (err) {
      setResearchError(err.message || 'Batch CSV research failed.');
    } finally {
      setResearchLoading(false);
    }
  }

  async function handleSendToWhatsApp(briefId, toNumber) {
    setSendingWhatsApp(true);
    try {
      await sendBriefToWhatsApp(briefId, toNumber);
      await refreshMessages();
      setActiveView('whatsapp');
      showToast(`Sent brief summary to WhatsApp Simulator (${toNumber})`);
    } finally {
      setSendingWhatsApp(false);
    }
  }

  async function handleTriggerWhatsAppLookup(fromNumber, companyName) {
    await triggerWhatsAppWebhook(fromNumber, companyName);
    await Promise.all([refreshMessages(), refreshHistory()]);
  }

  return (
    <div className="flex h-screen overflow-hidden bg-[#F8FAFC] text-[#0F172A]">
      <Sidebar
        history={history}
        activeBriefId={activeView === 'brief' ? activeBrief?.id : null}
        onSelectBrief={handleSelectBrief}
        onDeleteBrief={handleDeleteBrief}
        loadingHistory={loadingHistory}
        mobileOpen={mobileSidebarOpen}
        onCloseMobile={() => setMobileSidebarOpen(false)}
      />

      <div className="flex min-w-0 flex-1 flex-col">
        {/* Top Bar */}
        <header className="flex items-center justify-between border-b border-[#E2E8F0] bg-white px-4 py-2.5 sm:px-6">
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={() => setMobileSidebarOpen(true)}
              aria-label="Open history sidebar"
              className="rounded-lg border border-[#E2E8F0] p-1.5 text-[#475569] hover:bg-[#F8FAFC] lg:hidden"
            >
              <Menu className="h-4 w-4" aria-hidden="true" />
            </button>

            <nav className="flex items-center gap-2" aria-label="Primary workspace views">
              <button
                type="button"
                onClick={() => setActiveView('research')}
                aria-current={activeView === 'research' ? 'page' : undefined}
                className={`inline-flex items-center gap-1.5 rounded-lg px-3 py-1.5 text-sm font-medium transition ${
                  activeView === 'research'
                    ? 'bg-[#0F172A] text-white'
                    : 'text-[#475569] hover:bg-[#F1F5F9] hover:text-[#0F172A]'
                }`}
              >
                <Plus className="h-4 w-4" aria-hidden="true" />
                <span>New Research</span>
              </button>

              <button
                type="button"
                onClick={() => {
                  setActiveView('whatsapp');
                  refreshMessages();
                }}
                aria-current={activeView === 'whatsapp' ? 'page' : undefined}
                className={`inline-flex items-center gap-1.5 rounded-lg px-3 py-1.5 text-sm font-medium transition ${
                  activeView === 'whatsapp'
                    ? 'bg-[#075E54] text-white'
                    : 'text-[#475569] hover:bg-[#F1F5F9] hover:text-[#0F172A]'
                }`}
              >
                <MessageSquare className="h-4 w-4" aria-hidden="true" />
                <span>WhatsApp Simulator</span>
              </button>
            </nav>
          </div>

          <div className="hidden items-center gap-2 sm:flex">
            {activeView === 'brief' && activeBrief && (
              <span className="max-w-[200px] truncate text-xs font-medium text-[#64748B]">
                Brief · {activeBrief.company_name}
              </span>
            )}
            <span
              className={`inline-flex items-center gap-1.5 rounded-full border px-2.5 py-0.5 text-xs font-medium ${
                backendOnline === true
                  ? 'border-[#BBF7D0] bg-[#DCFCE7] text-[#166534]'
                  : backendOnline === false
                    ? 'border-[#FECACA] bg-[#FEF2F2] text-[#991B1B]'
                    : 'border-[#E2E8F0] bg-[#F8FAFC] text-[#64748B]'
              }`}
            >
              <span
                className={`h-1.5 w-1.5 rounded-full ${
                  backendOnline === true
                    ? 'bg-[#16A34A]'
                    : backendOnline === false
                      ? 'bg-[#DC2626]'
                      : 'bg-[#94A3B8]'
                }`}
              />
              <span>
                {backendOnline === true
                  ? 'API Connected'
                  : backendOnline === false
                    ? 'API Offline'
                    : 'Checking API...'}
              </span>
            </span>
          </div>
        </header>

        {/* Main Workspace */}
        <main className="flex-1 overflow-y-auto p-4 sm:p-6">
          {activeView === 'research' && (
            <ResearchInputView
              onRunSingle={handleRunSingle}
              onRunBatch={handleRunBatch}
              onOpenBrief={(brief) => {
                setActiveBrief(brief);
                setActiveView('brief');
              }}
              isLoading={researchLoading}
              error={researchError}
              batchResult={batchResult}
            />
          )}

          {activeView === 'brief' && (
            <BriefDashboardView
              brief={activeBrief}
              onSendToWhatsApp={handleSendToWhatsApp}
              sendingWhatsApp={sendingWhatsApp}
            />
          )}

          {activeView === 'whatsapp' && (
            <WhatsAppSimulatorView
              messages={whatsappMessages}
              loadingMessages={loadingMessages}
              onTriggerLookup={handleTriggerWhatsAppLookup}
              onOpenBriefById={handleSelectBrief}
            />
          )}
        </main>

        {toastMessage && (
          <div
            role="status"
            aria-live="polite"
            className="fixed bottom-4 right-4 z-50 inline-flex items-center gap-2 rounded-lg border border-[#BBF7D0] bg-[#0F172A] px-3.5 py-2.5 text-xs font-medium text-white shadow-lg"
          >
            <CheckCircle2 className="h-4 w-4 text-[#4ADE80]" aria-hidden="true" />
            <span>{toastMessage}</span>
          </div>
        )}
      </div>
    </div>
  );
}

export default App;
