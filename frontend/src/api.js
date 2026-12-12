const API_BASE_URL = (import.meta.env.VITE_API_URL || 'https://autonomous-company-research-and.onrender.com').replace(/\/+$/, '');

async function request(path, options = {}) {
  const response = await fetch(`${API_BASE_URL}${path}`, options);
  if (!response.ok) {
    let message = `Request failed (${response.status})`;
    try {
      const data = await response.json();
      if (data?.detail) {
        message = typeof data.detail === 'string' ? data.detail : JSON.stringify(data.detail);
      }
    } catch {
      // Ignore JSON parse failure on non-JSON error responses
    }
    throw new Error(message);
  }
  return response.json();
}

export function checkHealth() {
  return request('/health');
}

export function fetchHistory(limit = 50) {
  return request(`/api/history?limit=${limit}`);
}

export function fetchBriefDetail(briefId) {
  return request(`/api/history/${encodeURIComponent(briefId)}`);
}

export function deleteBriefItem(briefId) {
  return request(`/api/history/${encodeURIComponent(briefId)}`, {
    method: 'DELETE',
  });
}

export function researchCompany(company) {
  return request('/api/research', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ company }),
  });
}

export function researchBatchCsv(file) {
  const formData = new FormData();
  formData.append('file', file);
  return request('/api/research/batch', {
    method: 'POST',
    body: formData,
  });
}

export function getExportUrl(briefId, format = 'pdf') {
  return `${API_BASE_URL}/api/export/${encodeURIComponent(briefId)}?format=${encodeURIComponent(format)}`;
}

export function fetchWhatsAppMessages(limit = 200) {
  return request(`/api/whatsapp/messages?limit=${limit}`);
}

export function sendBriefToWhatsApp(briefId, toNumber) {
  return request(`/api/whatsapp/send/${encodeURIComponent(briefId)}`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ to_number: toNumber }),
  });
}

export function triggerWhatsAppWebhook(fromNumber, companyName) {
  return request('/api/whatsapp/webhook', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ from: fromNumber, company_name: companyName }),
  });
}
