/** Fetch wrapper for the FastAPI backend. */

const BASE_URL = process.env.NEXT_PUBLIC_API_URL || "http://localhost:8000";
const API_PREFIX = "/api/v1";

export class ApiError extends Error {
  constructor(status, message, body) {
    super(message);
    this.status = status;
    this.body = body;
  }
}

async function request(path, { method = "GET", body, signal } = {}) {
  const res = await fetch(`${BASE_URL}${API_PREFIX}${path}`, {
    method,
    headers: body ? { "Content-Type": "application/json" } : undefined,
    body: body ? JSON.stringify(body) : undefined,
    signal,
    cache: "no-store",
  });
  const data = res.status === 204 ? null : await res.json().catch(() => null);
  if (!res.ok) {
    throw new ApiError(res.status, data?.detail || res.statusText, data);
  }
  return data;
}

export const api = {
  listRepos: () => request("/repos"),
  getRepo: (id) => request(`/repos/${id}`),
  connectRepo: (payload) => request("/repos", { method: "POST", body: payload }),
  triggerAudit: (repoId, branch) =>
    request(`/repos/${repoId}/audits`, { method: "POST", body: { branch } }),
  listAudits: (repoId) => request(`/repos/${repoId}/audits`),
  getAuditReport: (auditId) => request(`/audits/${auditId}`),
  decideFinding: (findingId, decision, feedback) =>
    request(`/findings/${findingId}/decision`, {
      method: "PATCH",
      body: { decision, feedback },
    }),
  createPrs: (auditRunId, strategy = "UNIFIED") =>
    request("/prs", { method: "POST", body: { audit_run_id: auditRunId, strategy, confirm: true } }),
  listPrs: (repoId) => request(repoId ? `/prs?repo_id=${repoId}` : "/prs"),
  getPrDetails: (prId) => request(`/prs/${prId}/details`),
  requestPrRevision: (prId, body, filePath) =>
    request(`/prs/${prId}/comments`, {
      method: "POST",
      body: { body, file_path: filePath || null, trigger_revision: true },
    }),
  listImpact: (repoId) => request(`/repos/${repoId}/impact`),

  // GitHub App onboarding
  getInstallUrl: () => request("/github/install-url"),
  listInstallations: () => request("/github/installations"),
  listInstallationRepos: (installationId, refresh = false) =>
    request(`/github/installations/${installationId}/repositories${refresh ? "?refresh=true" : ""}`),
};
