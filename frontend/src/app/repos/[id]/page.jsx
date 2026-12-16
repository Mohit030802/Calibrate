"use client";

import Link from "next/link";
import { useParams, useSearchParams } from "next/navigation";
import { Suspense, useCallback, useEffect, useMemo, useState } from "react";
import {
  CheckCircle2,
  GitPullRequest,
  Loader2,
  Network,
  Play,
  RefreshCw,
  SlidersHorizontal,
  X,
} from "lucide-react";
import DiffDecisionCard from "@/components/DiffDecisionCard";
import { ErrorBanner, SEVERITY, SeverityBadge } from "@/components/ui";
import { api } from "@/lib/api";

const DECISION_DOT = {
  PENDING: "bg-stone-300",
  ACCEPTED: "bg-signal",
  REJECTED: "bg-red-500",
  DEFERRED: "bg-amber-500",
};

const NODE_POSITIONS = [
  { left: 32, top: 110 },
  { left: 310, top: 48 },
  { left: 310, top: 215 },
  { left: 585, top: 130 },
  { left: 32, top: 295 },
  { left: 585, top: 295 },
];

function RepoWorkspaceInner() {
  const { id } = useParams();
  const searchParams = useSearchParams();
  const initialView = searchParams.get("view") === "queue" ? "queue" : "canvas";

  const [view, setView] = useState(initialView);
  const [repo, setRepo] = useState(null);
  const [report, setReport] = useState(null);
  const [prById, setPrById] = useState({});
  const [selectedId, setSelectedId] = useState(null);
  const [activeNodeIdx, setActiveNodeIdx] = useState(0);
  const [filter, setFilter] = useState("ALL");
  const [error, setError] = useState(null);
  const [notice, setNotice] = useState(null);
  const [confirmOpen, setConfirmOpen] = useState(false);
  const [strategy, setStrategy] = useState("UNIFIED");
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    const v = searchParams.get("view");
    if (v === "canvas" || v === "queue") setView(v);
  }, [searchParams]);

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

  const all = report?.findings ?? [];
  const findings = useMemo(() => {
    const list = [...all].sort((a, b) => (SEVERITY[a.severity]?.order ?? 9) - (SEVERITY[b.severity]?.order ?? 9));
    return filter === "ALL" ? list : list.filter((f) => f.severity === filter);
  }, [all, filter]);

  const selected = findings.find((f) => f.id === selectedId) ?? findings[0];
  const acceptedUnshipped = all.filter((f) => f.user_decision === "ACCEPTED" && !f.pr_id);
  const decided = all.filter((f) => f.user_decision !== "PENDING").length;

  // Build Spatial Topology nodes from real discovered components (or group findings by file)
  const canvasNodes = useMemo(() => {
    const comps = report?.run.metrics?.components || [];
    if (comps.length > 0) {
      const dedup = [];
      const seen = new Set();
      for (const c of comps) {
        const key = `${c.kind}:${c.file_path}`;
        if (seen.has(key)) continue;
        seen.add(key);
        const related = all.filter((f) => f.file_path === c.file_path);
        dedup.push({
          kind: c.kind.replaceAll("_", " "),
          title: c.framework || c.file_path.split("/").pop(),
          file_path: c.file_path,
          line: c.line_start,
          findings: related,
        });
        if (dedup.length >= 6) break;
      }
      return dedup;
    }
    // Fallback: group real findings by file_path
    const byFile = {};
    for (const f of all) {
      if (!byFile[f.file_path]) byFile[f.file_path] = [];
      byFile[f.file_path].push(f);
    }
    return Object.entries(byFile)
      .slice(0, 6)
      .map(([fp, list]) => ({
        kind: list[0]?.category?.split("_")[0] || "AI MODULE",
        title: fp.split("/").pop(),
        file_path: fp,
        line: list[0]?.line_start || 1,
        findings: list,
      }));
  }, [report, all]);

  const activeNode = canvasNodes[activeNodeIdx] || canvasNodes[0];

  // Live What-If Impact Simulator calculations
  const baseScore = report?.run.health_score ?? 0;
  const activeForSim = all.filter((f) => f.user_decision === "ACCEPTED" || !!f.pr_id);
  const projectedScore = Math.min(
    100,
    baseScore + activeForSim.reduce((s, f) => s + (SEVERITY[f.severity]?.pts ?? 4), 0)
  );
  const projectedCostDelta = activeForSim.reduce(
    (s, f) => s + (typeof f.predicted_impact?.cost_per_1k === "number" ? f.predicted_impact.cost_per_1k : 0),
    0
  );
  const projectedLatDelta = activeForSim.reduce(
    (s, f) => s + (typeof f.predicted_impact?.latency_ms === "number" ? f.predicted_impact.latency_ms : 0),
    0
  );

  const onDecide = useCallback(
    async (findingId, decision, feedback) => {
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
    if (view !== "queue") return;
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
  }, [view, selected, findings, onDecide, confirmOpen]);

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
      setNotice("PR job queued. Track progress in PR Studio (refreshing shortly).");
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
    <div className="space-y-5">
      {/* Mode bar */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="inline-flex rounded-full border border-hairline bg-white/95 p-1 shadow-sm">
          <button
            type="button"
            onClick={() => setView("canvas")}
            className={`inline-flex items-center gap-1.5 rounded-full px-3.5 py-1.5 text-xs font-semibold transition ${
              view === "canvas" ? "bg-ink text-white" : "text-ink-muted hover:text-ink"
            }`}
          >
            <Network size={13} /> Spatial Topology ({canvasNodes.length})
          </button>
          <button
            type="button"
            onClick={() => setView("queue")}
            className={`inline-flex items-center gap-1.5 rounded-full px-3.5 py-1.5 text-xs font-semibold transition ${
              view === "queue" ? "bg-ink text-white" : "text-ink-muted hover:text-ink"
            }`}
          >
            <SlidersHorizontal size={13} /> Diff Queue & Simulator ({all.length})
          </button>
        </div>

        <div className="flex items-center gap-2">
          <button onClick={runAudit} disabled={running} className="btn-ghost">
            {running ? <Loader2 size={13} className="animate-spin" /> : <Play size={13} />}
            {running ? "Auditing…" : report ? "Re-run audit" : "Run first audit"}
          </button>
        </div>
      </div>

      <ErrorBanner>
        {error ||
          (status === "BLOCKED" && report?.run.metrics?.blocked_reason) ||
          (status === "FAILED" && `Audit failed: ${report?.run.metrics?.error || "check worker logs"}`)}
      </ErrorBanner>
      {report?.run.metrics?.auditor_warning && (
        <div className="rounded-xl border border-amber-200 bg-amber-50 px-4 py-3 text-xs text-amber-800">
          {report.run.metrics.auditor_warning}
        </div>
      )}
      {notice && (
        <div className="rounded-xl border border-teal-200 bg-teal-50 px-4 py-3 text-xs font-medium text-signal">
          {notice}
        </div>
      )}

      {/* ==================== MODE 1: SPATIAL TOPOLOGY CANVAS ==================== */}
      {view === "canvas" && (
        <div className="relative min-h-[540px] overflow-hidden rounded-3xl border border-hairline bg-canvas/45 lg:h-[calc(100vh-205px)]">
          {/* Animated SVG Flow Edges */}
          {canvasNodes.length > 1 && (
            <svg className="pointer-events-none absolute inset-0 hidden h-full w-full lg:block">
              {canvasNodes.slice(0, -1).map((_, idx) => {
                const a = NODE_POSITIONS[idx];
                const b = NODE_POSITIONS[idx + 1];
                if (!a || !b) return null;
                return (
                  <path
                    key={idx}
                    d={`M ${a.left + 210} ${a.top + 48} C ${(a.left + b.left) / 2 + 100} ${a.top + 48}, ${(a.left + b.left) / 2 + 100} ${b.top + 48}, ${b.left} ${b.top + 48}`}
                    stroke={idx === 0 ? "#FF4D00" : "#0F766E"}
                    strokeWidth="2"
                    fill="none"
                    strokeDasharray="7 7"
                    className="animate-signal-flow"
                  />
                );
              })}
            </svg>
          )}

          {/* Discovered AI Nodes */}
          {canvasNodes.length === 0 ? (
            <div className="grid h-full min-h-[420px] place-items-center p-8 text-center">
              <div className="sheet max-w-md p-8">
                <CheckCircle2 size={24} className="mx-auto mb-2 text-signal" />
                <div className="text-base font-bold text-ink">
                  {running ? "Mapping AI Pipeline Topology…" : "No AI nodes mapped yet"}
                </div>
                <p className="mt-1 text-xs text-ink-muted">
                  Run a read-only audit to discover LLM calls, prompts, RAG retrievers, and tool schemas on this canvas.
                </p>
              </div>
            </div>
          ) : (
            <div className="grid gap-3 p-4 lg:block lg:p-0">
              {canvasNodes.map((n, idx) => {
                const pos = NODE_POSITIONS[idx] || { left: 40 + idx * 40, top: 60 + idx * 40 };
                const isSel = idx === activeNodeIdx;
                const openPr = n.findings.find((f) => f.pr_id)?.pr_id;
                return (
                  <button
                    key={`${n.file_path}-${idx}`}
                    type="button"
                    onClick={() => setActiveNodeIdx(idx)}
                    style={{ left: pos.left, top: pos.top }}
                    className={`w-full rounded-2xl border-[1.5px] bg-white p-4 text-left shadow-[0_10px_26px_rgba(20,20,19,0.07)] transition-all duration-200 hover:-translate-y-1 lg:absolute lg:w-[225px] ${
                      isSel
                        ? "z-10 border-flare ring-4 ring-flare/15"
                        : "border-hairline hover:border-ink"
                    }`}
                  >
                    <div className="mb-2 flex items-center justify-between gap-2">
                      <span className="rounded-full bg-canvas px-2 py-0.5 font-mono text-[10px] font-semibold uppercase text-ink-muted">
                        {n.kind}
                      </span>
                      {openPr && prById[openPr] ? (
                        <span className="rounded-full bg-signal-soft px-2 py-0.5 font-mono text-[10px] font-semibold text-signal">
                          PR #{prById[openPr].pr_number}
                        </span>
                      ) : n.findings.length > 0 ? (
                        <span className="rounded-full bg-red-100 px-2 py-0.5 font-mono text-[10px] font-semibold text-red-800">
                          {n.findings.length} issue{n.findings.length === 1 ? "" : "s"}
                        </span>
                      ) : (
                        <span className="rounded-full bg-signal-soft px-2 py-0.5 font-mono text-[10px] font-semibold text-signal">
                          Clean
                        </span>
                      )}
                    </div>
                    <div className="truncate text-sm font-bold text-ink">{n.title}</div>
                    <div className="mt-1 truncate font-mono text-[11px] text-ink-muted">
                      {n.file_path}:{n.line}
                    </div>
                  </button>
                );
              })}
            </div>
          )}

          {/* Bottom-Left Live Agent Trace Console */}
          <div className="m-4 rounded-2xl bg-ink p-3.5 font-mono text-[11px] leading-relaxed text-stone-200 shadow-xl lg:absolute lg:bottom-4 lg:left-4 lg:m-0 lg:w-[370px]">
            <div className="mb-1.5 flex items-center justify-between text-stone-400">
              <span className="inline-flex items-center gap-2">
                <span className={`h-2 w-2 rounded-full ${running ? "animate-pulse bg-flare" : "bg-teal-400"}`} />
                AGENT TRACE · {report?.run.commit_sha ? report.run.commit_sha.slice(0, 8) : "idle"}
              </span>
              <button
                type="button"
                onClick={runAudit}
                disabled={running}
                className="inline-flex items-center gap-1 rounded bg-white/10 px-2 py-0.5 text-[10px] text-white hover:bg-white/20"
              >
                <RefreshCw size={10} className={running ? "animate-spin" : ""} /> Re-run
              </button>
            </div>
            <div>
              <span className="text-teal-400">✓</span> Files scanned: {report?.run.metrics?.files_scanned ?? "—"} · Frameworks:{" "}
              {(report?.run.metrics?.frameworks || []).join(", ") || "—"}
            </div>
            <div>
              <span className="text-teal-400">✓</span> Static guard: {status === "BLOCKED" ? "HALTED (secret)" : "0 exposed secrets"}
            </div>
            <div>
              <span className="text-teal-400">✓</span> Health Score: {report?.run.health_score ?? "—"}/100 · {all.length} findings
            </div>
          </div>

          {/* Floating Right Node Inspector */}
          {activeNode && (
            <aside className="m-4 flex flex-col overflow-hidden rounded-2xl border border-hairline bg-white/95 shadow-2xl backdrop-blur-md lg:absolute lg:bottom-4 lg:right-4 lg:top-4 lg:m-0 lg:w-[410px]">
              <div className="flex items-center justify-between border-b border-hairline px-5 py-4">
                <div className="min-w-0">
                  <div className="font-mono text-[10px] font-semibold uppercase tracking-wider text-flare">
                    Node Inspector
                  </div>
                  <h2 className="truncate text-base font-bold text-ink">{activeNode.title}</h2>
                </div>
                <span className="rounded-full bg-canvas px-2.5 py-0.5 font-mono text-[10.5px] font-semibold text-ink-muted">
                  {activeNode.findings.length} finding{activeNode.findings.length === 1 ? "" : "s"}
                </span>
              </div>

              <div className="flex-1 space-y-3 overflow-y-auto p-4">
                <div className="font-mono text-[11px] text-ink-muted">
                  {activeNode.file_path}:{activeNode.line}
                </div>
                {activeNode.findings.length === 0 ? (
                  <p className="text-xs text-ink-muted">No antipatterns detected on this node.</p>
                ) : (
                  activeNode.findings.map((f) => {
                    const pr = f.pr_id ? prById[f.pr_id] : null;
                    return (
                      <div key={f.id} className="rounded-xl border border-hairline bg-[#FAF9F6] p-3">
                        <div className="mb-1 flex items-center justify-between gap-2">
                          <SeverityBadge severity={f.severity} />
                          {pr ? (
                            <Link
                              href={`/prs?id=${pr.id}`}
                              className="rounded-full bg-signal-soft px-2 py-0.5 font-mono text-[10px] font-semibold text-signal hover:underline"
                            >
                              PR #{pr.pr_number} →
                            </Link>
                          ) : (
                            <span className="font-mono text-[10px] text-ink-subtle">{f.user_decision}</span>
                          )}
                        </div>
                        <div className="text-xs font-bold text-ink">{f.title}</div>
                        <p className="mt-1 line-clamp-2 text-[11.5px] text-ink-muted">{f.root_cause}</p>
                        <button
                          type="button"
                          onClick={() => {
                            setSelectedId(f.id);
                            setView("queue");
                          }}
                          className="mt-2 text-[11px] font-semibold text-flare hover:underline"
                        >
                          Inspect diff & triage →
                        </button>
                      </div>
                    );
                  })
                )}
              </div>

              <div className="flex items-center justify-between border-t border-hairline bg-[#FAF9F6] px-4 py-3">
                <button type="button" onClick={() => setView("queue")} className="btn-ghost py-1.5 text-xs">
                  Open Diff Queue
                </button>
                <Link href="/prs" className="btn-flare py-1.5 text-xs">
                  Open PR Studio →
                </Link>
              </div>
            </aside>
          )}
        </div>
      )}

      {/* ==================== MODE 2: DIFF QUEUE + WHAT-IF SIMULATOR ==================== */}
      {view === "queue" && (
        <>
          {/* Live What-If Impact Simulator */}
          <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
            <div className="sheet p-4">
              <div className="text-[11px] text-ink-muted">Projected Health Score</div>
              <div className="mt-1 font-mono text-2xl font-bold tabular">
                <span className="text-sm text-ink-subtle">{baseScore} → </span>
                <span className="text-signal">{projectedScore}</span>
                <span className="text-xs text-ink-subtle">/100</span>
              </div>
            </div>
            <div className="sheet p-4">
              <div className="text-[11px] text-ink-muted">Est. Cost / 1k Δ</div>
              <div className="mt-1 font-mono text-2xl font-bold tabular text-ink">
                {projectedCostDelta === 0 ? "—" : `$${projectedCostDelta.toFixed(2)}`}
              </div>
            </div>
            <div className="sheet p-4">
              <div className="text-[11px] text-ink-muted">Est. Latency Δ</div>
              <div className="mt-1 font-mono text-2xl font-bold tabular text-signal">
                {projectedLatDelta === 0 ? "—" : `${projectedLatDelta} ms`}
              </div>
            </div>
            <div className="sheet flex items-center justify-between gap-2 p-4">
              <div>
                <div className="text-[11px] text-ink-muted">Staged for New PR</div>
                <div className="mt-1 font-mono text-xl font-bold tabular text-ink">
                  {acceptedUnshipped.length} patch{acceptedUnshipped.length === 1 ? "" : "es"}
                </div>
              </div>
              <button
                type="button"
                disabled={acceptedUnshipped.length === 0}
                onClick={() => setConfirmOpen(true)}
                className="btn-flare px-3 py-2 text-xs"
              >
                <GitPullRequest size={13} /> Stage PR
              </button>
            </div>
          </div>

          {all.length === 0 ? (
            <div className="sheet grid place-items-center gap-2 p-12 text-center">
              <CheckCircle2 size={22} className="text-signal" />
              <div className="text-sm font-bold text-ink">No findings recorded</div>
              <p className="text-xs text-ink-muted">Run an audit to populate optimization diffs here.</p>
            </div>
          ) : (
            <div className="grid gap-4 lg:grid-cols-[320px_1fr]">
              <div>
                <div className="mb-3 flex flex-wrap gap-1.5">
                  {["ALL", ...Object.keys(SEVERITY)].map((s) => (
                    <button
                      key={s}
                      onClick={() => setFilter(s)}
                      className={`rounded-full px-2.5 py-1 text-xs font-semibold transition ${
                        filter === s
                          ? "bg-ink text-white"
                          : "border border-hairline bg-white text-ink-muted hover:border-ink"
                      }`}
                    >
                      {s === "ALL" ? "All" : SEVERITY[s].label}
                    </button>
                  ))}
                </div>
                <ul className="max-h-[68vh] space-y-2 overflow-y-auto pr-1">
                  {findings.map((f) => {
                    const isSel = selected?.id === f.id;
                    const linkedPr = f.pr_id ? prById[f.pr_id] : null;
                    return (
                      <li key={f.id}>
                        <button
                          onClick={() => setSelectedId(f.id)}
                          className={`w-full rounded-2xl border-[1.5px] p-3.5 text-left transition-all ${
                            isSel
                              ? "border-flare bg-flare-soft shadow-sm"
                              : "border-hairline bg-white hover:border-hairline-strong"
                          }`}
                        >
                          <div className="mb-1.5 flex items-center justify-between gap-2">
                            <SeverityBadge severity={f.severity} />
                            {linkedPr ? (
                              <span className="rounded-full bg-signal-soft px-2 py-0.5 font-mono text-[10px] font-semibold text-signal">
                                PR #{linkedPr.pr_number} · {linkedPr.status.toLowerCase()}
                              </span>
                            ) : (
                              <span
                                className={`h-2 w-2 rounded-full ${DECISION_DOT[f.user_decision]}`}
                                title={f.user_decision}
                              />
                            )}
                          </div>
                          <div className="text-xs font-bold text-ink">{f.title || f.file_path}</div>
                          <div className="mt-0.5 truncate font-mono text-[11px] text-ink-muted">{f.file_path}</div>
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
        </>
      )}

      {/* Explicit Confirmation Modal (FR-4.3) */}
      {confirmOpen && (
        <div className="fixed inset-0 z-50 grid place-items-center bg-ink/45 p-4 backdrop-blur-sm">
          <div className="sheet animate-fade-up w-full max-w-md p-6 shadow-2xl">
            <div className="mb-3 flex items-center justify-between">
              <h3 className="text-base font-bold text-ink">Confirm GitHub PR creation</h3>
              <button onClick={() => setConfirmOpen(false)} className="text-ink-subtle hover:text-ink">
                <X size={16} />
              </button>
            </div>
            <p className="mb-4 text-sm text-ink-muted">
              Calibrate will branch off <code className="font-mono text-xs text-ink">{repo?.default_branch}</code> as{" "}
              <code className="font-mono text-xs text-ink">calibrate/opt-*</code> for {acceptedUnshipped.length} accepted finding(s). It will never merge.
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
                  className={`rounded-xl border-[1.5px] p-3 text-left transition ${
                    strategy === v ? "border-flare bg-flare-soft" : "border-hairline hover:border-ink"
                  }`}
                >
                  <div className="text-xs font-bold text-ink">{title}</div>
                  <div className="mt-0.5 text-[11px] text-ink-muted">{desc}</div>
                </button>
              ))}
            </div>
            <div className="flex justify-end gap-2">
              <button className="btn-ghost" onClick={() => setConfirmOpen(false)}>
                Cancel
              </button>
              <button className="btn-flare" disabled={busy} onClick={createPrs}>
                {busy && <Loader2 size={13} className="animate-spin" />} Confirm & open PR
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}

export default function RepoWorkspacePage() {
  return (
    <Suspense fallback={<div className="sheet h-96 animate-pulse" />}>
      <RepoWorkspaceInner />
    </Suspense>
  );
}
