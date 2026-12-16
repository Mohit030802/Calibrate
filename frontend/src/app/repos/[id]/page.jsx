"use client";

import Link from "next/link";
import { useParams } from "next/navigation";
import { useCallback, useEffect, useMemo, useState } from "react";
import { ArrowLeft, CheckCircle2, GitBranch, GitPullRequest, Loader2, Play, X } from "lucide-react";
import CalibrationMeter from "@/components/CalibrationMeter";
import DiffDecisionCard from "@/components/DiffDecisionCard";
import { ErrorBanner, SEVERITY, SeverityBadge } from "@/components/ui";
import { api } from "@/lib/api";

const DECISION_DOT = {
  PENDING: "bg-zinc-300",
  ACCEPTED: "bg-signal",
  REJECTED: "bg-rose-500",
  DEFERRED: "bg-amber-400",
};

export default function RepoTriagePage() {
  const { id } = useParams();
  const [repo, setRepo] = useState(null);
  const [report, setReport] = useState(null);
  const [prById, setPrById] = useState({});
  const [selectedId, setSelectedId] = useState(null);
  const [filter, setFilter] = useState("ALL");
  const [error, setError] = useState(null);
  const [notice, setNotice] = useState(null);
  const [confirmOpen, setConfirmOpen] = useState(false);
  const [strategy, setStrategy] = useState("UNIFIED");
  const [busy, setBusy] = useState(false);

  const load = useCallback(async () => {
    try {
      const [r, audits, prs] = await Promise.all([
        api.getRepo(id),
        api.listAudits(id),
        api.listPrs(id).catch(() => []),
      ]);
      setRepo(r);
      setPrById(Object.fromEntries(prs.map((p) => [p.id, p])));
      setReport(audits.length ? await api.getAuditReport(audits[0].id) : null);
    } catch (e) {
      setError(e.message);
    }
  }, [id]);

  useEffect(() => {
    load();
  }, [load]);

  const status = report?.run.status;
  useEffect(() => {
    if (status === "COMPLETED" || status === "BLOCKED" || status === "FAILED") {
      setNotice((n) => (n?.startsWith("Read-only audit queued") ? null : n));
    }
    if (status !== "QUEUED" && status !== "RUNNING") return;
    const t = setInterval(load, 3000);
    return () => clearInterval(t);
  }, [status, load]);

  const findings = useMemo(() => {
    const list = [...(report?.findings ?? [])].sort(
      (a, b) => (SEVERITY[a.severity]?.order ?? 9) - (SEVERITY[b.severity]?.order ?? 9)
    );
    return filter === "ALL" ? list : list.filter((f) => f.severity === filter);
  }, [report, filter]);

  const selected = findings.find((f) => f.id === selectedId) ?? findings[0];
  const all = report?.findings ?? [];
  const accepted = all.filter((f) => f.user_decision === "ACCEPTED" && !f.pr_id);
  const shippedCount = all.filter((f) => !!f.pr_id).length;
  const decided = all.filter((f) => f.user_decision !== "PENDING").length;

  const onDecide = useCallback(
    async (findingId, decision, feedback) => {
      // Optimistic update so keyboard triage feels instant
      setReport((prev) =>
        prev
          ? {
              ...prev,
              findings: prev.findings.map((f) =>
                f.id === findingId ? { ...f, user_decision: decision, decision_feedback: feedback ?? null } : f
              ),
            }
          : prev
      );
      const idx = findings.findIndex((f) => f.id === findingId);
      const next =
        findings.slice(idx + 1).find((f) => f.user_decision === "PENDING") ||
        findings.slice(0, idx).find((f) => f.user_decision === "PENDING");
      if (next) setSelectedId(next.id);

      try {
        await api.decideFinding(findingId, decision, feedback);
        await load();
      } catch (e) {
        setError(e.message);
        await load();
      }
    },
    [load, findings]
  );

  useEffect(() => {
    function onKey(e) {
      if (confirmOpen) {
        if (e.key === "Escape") setConfirmOpen(false);
        return;
      }
      const tag = e.target.tagName;
      const isMonacoReadOnly = tag === "TEXTAREA" && e.target.classList?.contains("inputarea");
      if ((["INPUT", "SELECT"].includes(tag) || (tag === "TEXTAREA" && !isMonacoReadOnly)) || e.metaKey || e.ctrlKey || e.altKey) {
        return;
      }
      if (!selected) return;
      const idx = findings.findIndex((f) => f.id === selected.id);
      const k = e.key.toLowerCase();
      if (k === "j" || e.key === "ArrowDown") {
        e.preventDefault();
        setSelectedId(findings[Math.min(idx + 1, findings.length - 1)].id);
      } else if (k === "k" || e.key === "ArrowUp") {
        e.preventDefault();
        setSelectedId(findings[Math.max(idx - 1, 0)].id);
      } else if (k === "a" && !selected.pr_id) {
        e.preventDefault();
        onDecide(selected.id, "ACCEPTED");
      } else if (k === "d" && !selected.pr_id) {
        e.preventDefault();
        onDecide(selected.id, "DEFERRED");
      }
    }
    window.addEventListener("keydown", onKey, true);
    return () => window.removeEventListener("keydown", onKey, true);
  }, [selected, findings, onDecide, confirmOpen]);

  async function runAudit() {
    setError(null);
    try {
      await api.triggerAudit(id);
      setNotice("Read-only audit queued. This page refreshes automatically.");
      await load();
    } catch (e) {
      setError(e.message);
    }
  }

  async function createPrs() {
    setBusy(true);
    try {
      await api.createPrs(report.run.id, strategy);
      setConfirmOpen(false);
      setNotice("PR job queued. Track progress on the Pull Requests tab (or refresh here in a few seconds).");
      setTimeout(load, 4000);
    } catch (e) {
      setError(e.message);
      setConfirmOpen(false);
    } finally {
      setBusy(false);
    }
  }

  const running = status === "QUEUED" || status === "RUNNING";

  return (
    <div className="pb-24">
      <Link href="/" className="mb-4 inline-flex items-center gap-1.5 text-xs text-zinc-500 hover:text-ink">
        <ArrowLeft size={13} /> All pipelines
      </Link>

      {/* Repo header */}
      <div className="mb-6 flex flex-wrap items-center justify-between gap-4">
        <div>
          <h1 className="text-xl font-semibold tracking-tight text-ink">{repo?.full_name ?? "Repository"}</h1>
          <div className="mt-1 flex items-center gap-2 font-mono text-xs text-zinc-500">
            {repo && (
              <span className="inline-flex items-center gap-1">
                <GitBranch size={11} /> {repo.default_branch}
              </span>
            )}
            <span>·</span>
            <span>
              {running
                ? "Audit in progress…"
                : report
                  ? `${all.length} findings · ${decided}/${all.length} triaged`
                  : "No audit yet"}
            </span>
          </div>
        </div>

        <div className="flex items-center gap-5">
          <CalibrationMeter score={report?.run.health_score} />
          <button onClick={runAudit} disabled={running} className="btn-ghost text-xs">
            {running ? <Loader2 size={13} className="animate-spin" /> : <Play size={13} />}
            {report ? "Re-run audit" : "Run audit"}
          </button>
        </div>
      </div>

      {/* Segmented triage track */}
      {all.length > 0 && (
        <div className="mb-6 flex h-1.5 gap-0.5 overflow-hidden rounded-full bg-zinc-200/80">
          {all.map((f) => (
            <div key={f.id} className={`flex-1 transition-colors duration-300 ${DECISION_DOT[f.user_decision]}`} />
          ))}
        </div>
      )}

      <ErrorBanner>
        {error ||
          (status === "BLOCKED" && report?.run.metrics?.blocked_reason) ||
          (status === "FAILED" && `Audit failed: ${report?.run.metrics?.error || "check worker logs"}`)}
      </ErrorBanner>
      {report?.run.metrics?.auditor_warning && (
        <div className="mb-5 rounded-lg border border-amber-200 bg-amber-50 px-4 py-3 text-sm text-amber-800">
          {report.run.metrics.auditor_warning}
        </div>
      )}
      {notice && (
        <div className="mb-5 rounded-lg border border-teal-200 bg-teal-50 px-4 py-3 text-sm text-signal-dark">
          {notice}
        </div>
      )}

      {!report && !error && (
        <div className="sheet p-12 text-center text-sm text-zinc-500">
          Run your first audit to inspect LLM, RAG, and agentic antipatterns.
        </div>
      )}

      {report && all.length === 0 && !running && (
        <div className="sheet grid place-items-center gap-2 p-12 text-center">
          <CheckCircle2 size={20} className="text-signal" />
          <div className="text-sm font-medium text-ink">No findings recorded</div>
          <p className="max-w-md text-xs text-zinc-500">
            Either this pipeline passed every check, or the Phase 1 static & semantic analyzers are still stubbed.
          </p>
        </div>
      )}

      {/* Split triage workbench */}
      {all.length > 0 && (
        <div className="grid gap-5 lg:grid-cols-[300px_1fr]">
          <div>
            <div className="mb-3 flex flex-wrap gap-1.5">
              {["ALL", ...Object.keys(SEVERITY)].map((s) => (
                <button
                  key={s}
                  onClick={() => setFilter(s)}
                  className={`rounded-md px-2.5 py-1 text-xs font-medium transition ${
                    filter === s
                      ? "bg-ink text-white"
                      : "border border-zinc-200 bg-white text-zinc-600 hover:border-zinc-300"
                  }`}
                >
                  {s === "ALL" ? "All" : SEVERITY[s].label}
                </button>
              ))}
            </div>

            <ul className="max-h-[70vh] space-y-1.5 overflow-y-auto pr-1">
              {findings.map((f) => {
                const isSelected = selected?.id === f.id;
                const linkedPr = f.pr_id ? prById[f.pr_id] : null;
                return (
                  <li key={f.id}>
                    <button
                      onClick={() => setSelectedId(f.id)}
                      className={`w-full rounded-lg border p-3 text-left transition-all ${
                        isSelected
                          ? "border-ink bg-white shadow-sm"
                          : "border-zinc-200/80 bg-white/60 hover:border-zinc-300 hover:bg-white"
                      }`}
                    >
                      <div className="mb-1.5 flex items-center justify-between gap-2">
                        <SeverityBadge severity={f.severity} />
                        {linkedPr ? (
                          <span className="inline-flex items-center gap-1 rounded bg-teal-50 px-1.5 py-0.5 font-mono text-[10px] font-medium text-signal-dark ring-1 ring-inset ring-teal-200">
                            PR #{linkedPr.pr_number} · {linkedPr.status.toLowerCase()}
                          </span>
                        ) : (
                          <span className={`h-2 w-2 rounded-full ${DECISION_DOT[f.user_decision]}`} title={f.user_decision} />
                        )}
                      </div>
                      <div className="text-xs font-semibold text-ink">{f.title || f.file_path}</div>
                      <div className="mt-0.5 truncate font-mono text-[11px] text-zinc-400">{f.file_path}</div>
                    </button>
                  </li>
                );
              })}
            </ul>
          </div>

          {selected && (
            <DiffDecisionCard
              key={selected.id}
              finding={selected}
              pr={selected.pr_id ? prById[selected.pr_id] : null}
              repoFullName={repo?.full_name}
              onDecide={onDecide}
            />
          )}
        </div>
      )}

      {/* Floating staging tray (appears once at least 1 finding is accepted) */}
      {accepted.length > 0 && (
        <div className="fixed inset-x-0 bottom-5 z-20 flex justify-center px-4">
          <div className="animate-slide-up flex items-center gap-5 rounded-full border border-zinc-200 bg-white/95 py-2 pl-5 pr-2 shadow-lg backdrop-blur">
            <div className="text-xs text-zinc-600">
              <span className="font-mono font-semibold text-signal-dark">{accepted.length}</span> patch
              {accepted.length === 1 ? "" : "es"} staged · <span className="text-zinc-400">0 GitHub writes yet</span>
            </div>
            <button className="btn-signal rounded-full px-4 py-1.5 text-xs" onClick={() => setConfirmOpen(true)}>
              <GitPullRequest size={13} /> Review & create PR
            </button>
          </div>
        </div>
      )}

      {/* Explicit confirmation sheet (FR-4.3) */}
      {confirmOpen && (
        <div className="fixed inset-0 z-40 grid place-items-center bg-zinc-950/35 p-4 backdrop-blur-[2px]">
          <div className="sheet animate-fade-up w-full max-w-md p-6 shadow-xl">
            <div className="mb-3 flex items-center justify-between">
              <h3 className="text-base font-semibold text-ink">Confirm GitHub PR creation</h3>
              <button onClick={() => setConfirmOpen(false)} className="text-zinc-400 hover:text-ink">
                <X size={16} />
              </button>
            </div>
            <p className="mb-4 text-sm text-zinc-500">
              Calibrate will branch off <code className="font-mono text-xs text-ink">{repo?.default_branch}</code> as{" "}
              <code className="font-mono text-xs text-ink">calibrate/opt-*</code> for {accepted.length} accepted finding(s). It will never merge.
            </p>
            <div className="mb-5 grid grid-cols-2 gap-2.5">
              {[
                ["UNIFIED", "Unified PR", "Batch all accepted fixes"],
                ["PER_FINDING", "Single-issue PRs", "One PR per finding"],
              ].map(([v, title, desc]) => (
                <button
                  key={v}
                  type="button"
                  onClick={() => setStrategy(v)}
                  className={`rounded-lg border p-3 text-left transition ${
                    strategy === v ? "border-ink bg-zinc-50" : "border-zinc-200 hover:border-zinc-300"
                  }`}
                >
                  <div className="text-xs font-semibold text-ink">{title}</div>
                  <div className="mt-0.5 text-[11px] text-zinc-500">{desc}</div>
                </button>
              ))}
            </div>
            <div className="flex justify-end gap-2">
              <button className="btn-ghost text-xs" onClick={() => setConfirmOpen(false)}>
                Cancel
              </button>
              <button className="btn-signal text-xs" disabled={busy} onClick={createPrs}>
                {busy && <Loader2 size={13} className="animate-spin" />} Confirm & open PR
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
