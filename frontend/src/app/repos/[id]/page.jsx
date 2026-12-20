"use client";

import Link from "next/link";
import { useParams, useSearchParams } from "next/navigation";
import { Suspense, useCallback, useEffect, useMemo, useRef, useState } from "react";
import {
  CheckCircle2,
  GitBranch,
  GitPullRequest,
  Loader2,
  Maximize2,
  Network,
  PanelLeftClose,
  PanelLeftOpen,
  PanelRightClose,
  PanelRightOpen,
  Play,
  RefreshCw,
  SlidersHorizontal,
  X,
} from "lucide-react";
import DiffDecisionCard from "@/components/DiffDecisionCard";
import { ErrorBanner, SEVERITY, SeverityBadge } from "@/components/ui";
import { api } from "@/lib/api";

const DECISION_DOT = {
  PENDING: "bg-stone-300 dark:bg-stone-600",
  ACCEPTED: "bg-signal",
  REJECTED: "bg-red-500",
  DEFERRED: "bg-amber-500",
};

const NODE_W = 236;
const NODE_H = 104;

function computeHorizontalDag(count) {
  const positions = Array.from({ length: count }, (_, idx) => {
    const cycle = Math.floor(idx / 3);
    const slot = idx % 3;
    if (slot === 0) return { x: 24 + cycle * 640, y: 138 };
    return { x: 24 + cycle * 640 + 320, y: slot === 1 ? 44 : 228 };
  });
  const edges = [];
  for (let i = 0; i < count; i++) {
    const slot = i % 3;
    if (slot === 1 && i - 1 >= 0) edges.push([i - 1, i, "orange"]);
    if (slot === 2 && i - 2 >= 0) edges.push([i - 2, i, "teal"]);
    if (slot === 0 && i >= 3) {
      edges.push([i - 2, i, "muted"]);
      edges.push([i - 1, i, "muted"]);
    }
  }
  const stageW = Math.max(880, Math.max(0, ...positions.map((p) => p.x)) + NODE_W + 40);
  const stageH = 380;
  return { positions, edges, stageW, stageH };
}

function computeVerticalTree(count) {
  // Clean top-down branching tree: level 0 = 1 root, level 1 = up to 2, level 2+ = up to 3 per row
  const levels = [];
  let cursor = 0;
  const caps = [1, 2, 3, 3, 3];
  for (const cap of caps) {
    if (cursor >= count) break;
    const slice = [];
    for (let k = 0; k < cap && cursor < count; k++, cursor++) slice.push(cursor);
    levels.push(slice);
  }
  const colGap = 44;
  const rowGap = 72;
  const maxCols = Math.max(1, ...levels.map((l) => l.length));
  const stageW = Math.max(760, maxCols * NODE_W + (maxCols - 1) * colGap + 48);
  const positions = new Array(count);

  levels.forEach((row, rIdx) => {
    const rowW = row.length * NODE_W + (row.length - 1) * colGap;
    const startX = (stageW - rowW) / 2;
    const y = 24 + rIdx * (NODE_H + rowGap);
    row.forEach((nodeIdx, cIdx) => {
      positions[nodeIdx] = { x: startX + cIdx * (NODE_W + colGap), y };
    });
  });

  const edges = [];
  for (let r = 1; r < levels.length; r++) {
    const parents = levels[r - 1];
    const children = levels[r];
    children.forEach((childIdx, cPos) => {
      const parentIdx = parents[Math.min(parents.length - 1, Math.floor((cPos * parents.length) / children.length))];
      edges.push([parentIdx, childIdx, cPos % 2 === 0 ? "orange" : "teal"]);
    });
  }
  const stageH = Math.max(400, levels.length * (NODE_H + rowGap) + 20);
  return { positions, edges, stageW, stageH };
}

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
  const [railOpen, setRailOpen] = useState(true);
  const [inspectorOpen, setInspectorOpen] = useState(true);
  const [graphMode, setGraphMode] = useState("tree"); // "tree" (vertical) | "flow" (horizontal DAG)
  const [fitToScreen, setFitToScreen] = useState(true);
  const [canvasWidth, setCanvasWidth] = useState(0);
  const canvasWrapRef = useRef(null);
  const [error, setError] = useState(null);
  const [notice, setNotice] = useState(null);
  const [confirmOpen, setConfirmOpen] = useState(false);
  const [strategy, setStrategy] = useState("UNIFIED");
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    const v = searchParams.get("view");
    if (v === "canvas" || v === "queue") setView(v);
  }, [searchParams]);

  // Measure available canvas width so the graph scales responsively when inspector opens/closes
  useEffect(() => {
    const el = canvasWrapRef.current;
    if (!el || typeof ResizeObserver === "undefined") return;
    const ro = new ResizeObserver((entries) => {
      for (const entry of entries) setCanvasWidth(entry.contentRect.width);
    });
    ro.observe(el);
    return () => ro.disconnect();
  }, [view, inspectorOpen, graphMode]);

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

  // Build Spatial Topology nodes from real discovered components (supports up to 12 nodes cleanly)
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
          title: c.file_path.split("/").pop(),
          framework: c.framework,
          file_path: c.file_path,
          line: c.line_start,
          findings: related,
        });
        if (dedup.length >= 12) break;
      }
      return dedup;
    }
    const byFile = {};
    for (const f of all) {
      if (!byFile[f.file_path]) byFile[f.file_path] = [];
      byFile[f.file_path].push(f);
    }
    return Object.entries(byFile)
      .slice(0, 12)
      .map(([fp, list]) => ({
        kind: list[0]?.category?.split("_")[0] || "AI MODULE",
        title: fp.split("/").pop(),
        framework: "",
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
    <div className="space-y-4">
      {/* Compact Workspace Toolbar: Mode Switcher + Inline What-If Simulator (in Queue mode) + Audit Trigger */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex flex-wrap items-center gap-2">
          <div className="inline-flex rounded-full border border-hairline bg-surface/95 p-1 shadow-sm">
            <button
              type="button"
              onClick={() => setView("canvas")}
              className={`inline-flex items-center gap-1.5 rounded-full px-3.5 py-1.5 text-xs font-semibold transition ${
                view === "canvas" ? "bg-ink text-canvas" : "text-ink-muted hover:text-ink"
              }`}
            >
              <Network size={13} /> Spatial Topology ({canvasNodes.length})
            </button>
            <button
              type="button"
              onClick={() => setView("queue")}
              className={`inline-flex items-center gap-1.5 rounded-full px-3.5 py-1.5 text-xs font-semibold transition ${
                view === "queue" ? "bg-ink text-canvas" : "text-ink-muted hover:text-ink"
              }`}
            >
              <SlidersHorizontal size={13} /> Diff Queue & Simulator ({all.length})
            </button>
          </div>

          {view === "canvas" && canvasNodes.length > 0 && (
            <>
              <button
                type="button"
                onClick={() => setGraphMode((m) => (m === "tree" ? "flow" : "tree"))}
                className="btn-ghost py-1.5 text-xs"
                title="Switch between Vertical Tree and Horizontal DAG"
              >
                <GitBranch size={13} /> {graphMode === "tree" ? "Vertical Tree" : "Horizontal DAG"}
              </button>
              <button
                type="button"
                onClick={() => setFitToScreen((f) => !f)}
                className="btn-ghost py-1.5 text-xs"
                title="Auto-fit graph to available screen width"
              >
                <Maximize2 size={13} /> {fitToScreen ? "Fit: On" : "100%"}
              </button>
              <button
                type="button"
                onClick={() => setInspectorOpen((o) => !o)}
                className="btn-ghost py-1.5 text-xs"
                title="Collapse or expand the right Node Inspector"
              >
                {inspectorOpen ? <PanelRightClose size={14} /> : <PanelRightOpen size={14} />}
                {inspectorOpen ? "Hide inspector" : "Show inspector"}
              </button>
            </>
          )}

          {view === "queue" && all.length > 0 && (
            <button
              type="button"
              onClick={() => setRailOpen((o) => !o)}
              className="btn-ghost py-1.5 text-xs"
              title="Toggle findings list to give the diff viewer 100% screen width"
            >
              {railOpen ? <PanelLeftClose size={14} /> : <PanelLeftOpen size={14} />}
              {railOpen ? "Hide list" : `Show list (${findings.length})`}
            </button>
          )}
        </div>

        {/* Compact 1-row What-If Simulator HUD in Queue mode */}
        {view === "queue" && (
          <div className="hud-pill flex flex-wrap items-center gap-3 py-1.5 text-xs">
            <span className="font-mono">
              <span className="text-ink-muted">Score </span>
              <span className="text-ink-subtle">{baseScore}→</span>
              <strong className="text-signal">{projectedScore}</strong>/100
            </span>
            <span className="h-3.5 w-px bg-hairline" />
            <span className="font-mono">
              <span className="text-ink-muted">Cost </span>
              <strong>{projectedCostDelta === 0 ? "—" : `$${projectedCostDelta.toFixed(2)}`}</strong>
            </span>
            <span className="h-3.5 w-px bg-hairline" />
            <span className="font-mono">
              <span className="text-ink-muted">Latency </span>
              <strong className="text-signal">{projectedLatDelta === 0 ? "—" : `${projectedLatDelta}ms`}</strong>
            </span>
            <span className="h-3.5 w-px bg-hairline" />
            <button
              type="button"
              disabled={acceptedUnshipped.length === 0}
              onClick={() => setConfirmOpen(true)}
              className="btn-flare rounded-full px-3 py-1 text-[11px]"
            >
              <GitPullRequest size={12} /> Stage PR ({acceptedUnshipped.length})
            </button>
          </div>
        )}

        <button onClick={runAudit} disabled={running} className="btn-ghost py-1.5">
          {running ? <Loader2 size={13} className="animate-spin" /> : <Play size={13} />}
          {running ? "Auditing…" : report ? "Re-run audit" : "Run first audit"}
        </button>
      </div>

      <ErrorBanner>
        {error ||
          (status === "BLOCKED" && report?.run.metrics?.blocked_reason) ||
          (status === "FAILED" && `Audit failed: ${report?.run.metrics?.error || "check worker logs"}`)}
      </ErrorBanner>
      {report?.run.metrics?.auditor_warning && (
        <div className="rounded-xl border border-amber-200 bg-amber-50 px-4 py-2.5 text-xs text-amber-800 dark:border-amber-800/60 dark:bg-amber-950/50 dark:text-amber-300">
          {report.run.metrics.auditor_warning}
        </div>
      )}
      {notice && (
        <div className="rounded-xl border border-teal-200 bg-teal-50 px-4 py-2.5 text-xs font-medium text-signal dark:border-teal-800/70 dark:bg-teal-950/50">
          {notice}
        </div>
      )}

      {/* ==================== MODE 1: RESPONSIVE SPATIAL TOPOLOGY CANVAS ==================== */}
      {view === "canvas" && (
        <div
          className={`grid min-h-[calc(100vh-195px)] gap-5 transition-all ${
            inspectorOpen && activeNode ? "lg:grid-cols-[1fr_380px]" : "grid-cols-1"
          }`}
        >
          {/* Left: Responsive full-bleed canvas (scales cleanly when right inspector toggles) */}
          <div ref={canvasWrapRef} className="relative flex min-w-0 flex-col justify-between overflow-x-auto">
            {canvasNodes.length === 0 ? (
              <div className="grid flex-1 place-items-center p-8 text-center">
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
              (() => {
                const isTree = graphMode === "tree";
                const { positions, edges, stageW, stageH } = isTree
                  ? computeVerticalTree(canvasNodes.length)
                  : computeHorizontalDag(canvasNodes.length);
                const scale =
                  fitToScreen && canvasWidth > 0 && stageW > canvasWidth
                    ? Math.max(0.45, (canvasWidth - 8) / stageW)
                    : 1;
                return (
                  <div
                    className="relative flex-1"
                    style={{
                      width: fitToScreen ? "100%" : stageW,
                      minHeight: Math.ceil(stageH * scale) + 16,
                    }}
                  >
                    <div
                      className="relative origin-top-left transition-transform duration-200 ease-out"
                      style={{
                        width: stageW,
                        height: stageH,
                        transform: `scale(${scale})`,
                      }}
                    >
                      {/* Animated Bezier Connections (Vertical Tree or Horizontal DAG) */}
                      <svg className="pointer-events-none absolute inset-0" width={stageW} height={stageH}>
                        {edges.map(([fromIdx, toIdx, tone], idx) => {
                          const a = positions[fromIdx];
                          const b = positions[toIdx];
                          const d = isTree
                            ? (() => {
                                const x1 = a.x + NODE_W / 2;
                                const y1 = a.y + NODE_H;
                                const x2 = b.x + NODE_W / 2;
                                const y2 = b.y;
                                const cy = (y1 + y2) / 2;
                                return `M ${x1} ${y1} C ${x1} ${cy}, ${x2} ${cy}, ${x2} ${y2}`;
                              })()
                            : (() => {
                                const x1 = a.x + NODE_W;
                                const y1 = a.y + NODE_H / 2;
                                const x2 = b.x;
                                const y2 = b.y + NODE_H / 2;
                                const cx = (x1 + x2) / 2;
                                return `M ${x1} ${y1} C ${cx} ${y1}, ${cx} ${y2}, ${x2} ${y2}`;
                              })();
                          const activeEdge = fromIdx === activeNodeIdx || toIdx === activeNodeIdx;
                          const stroke =
                            activeEdge || tone === "orange"
                              ? "#FF4D00"
                              : tone === "teal"
                                ? "#0F766E"
                                : "#A8A29E";
                          return (
                            <path
                              key={idx}
                              d={d}
                              stroke={stroke}
                              strokeWidth={activeEdge ? "2.2" : "1.8"}
                              strokeOpacity={activeEdge ? "0.95" : "0.7"}
                              fill="none"
                              strokeDasharray="7 7"
                              className="animate-signal-flow"
                            />
                          );
                        })}
                      </svg>

                      {/* Floating Connected Nodes */}
                      {canvasNodes.map((n, idx) => {
                        const pos = positions[idx];
                        const isSel = idx === activeNodeIdx;
                        const openPr = n.findings.find((f) => f.pr_id)?.pr_id;
                        return (
                          <button
                            key={`${n.file_path}-${idx}`}
                            type="button"
                            onClick={() => {
                              setActiveNodeIdx(idx);
                              setInspectorOpen(true);
                            }}
                            style={{ left: pos.x, top: pos.y, width: NODE_W }}
                            className={`absolute rounded-2xl border-[1.5px] bg-surface/95 p-4 text-left shadow-[0_10px_28px_rgba(20,20,19,0.08)] backdrop-blur transition-all duration-200 hover:-translate-y-1 dark:shadow-[0_12px_32px_rgba(0,0,0,0.5)] ${
                              isSel
                                ? "z-20 border-flare ring-4 ring-flare/15"
                                : "z-10 border-hairline hover:border-ink"
                            }`}
                          >
                            {isTree ? (
                              <>
                                <span className="pointer-events-none absolute -top-1.5 left-1/2 h-2.5 w-2.5 -translate-x-1/2 rounded-full border-2 border-surface bg-hairline-strong" />
                                <span className="pointer-events-none absolute -bottom-1.5 left-1/2 h-2.5 w-2.5 -translate-x-1/2 rounded-full border-2 border-surface bg-signal" />
                              </>
                            ) : (
                              <>
                                <span className="pointer-events-none absolute -left-1.5 top-1/2 h-2.5 w-2.5 -translate-y-1/2 rounded-full border-2 border-surface bg-hairline-strong" />
                                <span className="pointer-events-none absolute -right-1.5 top-1/2 h-2.5 w-2.5 -translate-y-1/2 rounded-full border-2 border-surface bg-signal" />
                              </>
                            )}

                            <div className="mb-2 flex items-center justify-between gap-2">
                              <span className="rounded-full bg-canvas px-2 py-0.5 font-mono text-[10px] font-semibold uppercase text-ink-muted">
                                {n.kind}
                              </span>
                              {openPr && prById[openPr] ? (
                                <span className="rounded-full bg-signal-soft px-2 py-0.5 font-mono text-[10px] font-semibold text-signal">
                                  PR #{prById[openPr].pr_number}
                                </span>
                              ) : n.findings.length > 0 ? (
                                <span className="rounded-full bg-red-100 px-2 py-0.5 font-mono text-[10px] font-semibold text-red-800 dark:bg-red-950/70 dark:text-red-300">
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
                  </div>
                );
              })()
            )}

            {/* Bottom-Left Floating Agent Trace Strip */}
            <div className="mt-6 max-w-xl rounded-2xl border border-white/10 bg-[#141413] px-4 py-3 font-mono text-[11px] leading-relaxed text-stone-200 shadow-xl dark:bg-[#1C1B19]">
              <div className="mb-1 flex items-center justify-between text-stone-400">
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
              <div className="flex flex-wrap gap-x-4 gap-y-0.5">
                <span>
                  <span className="text-teal-400">✓</span> {report?.run.metrics?.files_scanned ?? "—"} files scanned
                </span>
                <span>
                  <span className="text-teal-400">✓</span> Stack: {(report?.run.metrics?.frameworks || []).join(", ") || "—"}
                </span>
                <span>
                  <span className="text-teal-400">✓</span> Health: {report?.run.health_score ?? "—"}/100 ({all.length} findings)
                </span>
              </div>
            </div>
          </div>

          {/* Right: Collapsible Sticky Floating Node Inspector */}
          {inspectorOpen && activeNode && (
            <aside className="sheet animate-fade-up flex max-h-[calc(100vh-195px)] flex-col overflow-hidden lg:sticky lg:top-20">
              <div className="flex items-center justify-between gap-2 border-b border-hairline px-5 py-4">
                <div className="min-w-0">
                  <div className="font-mono text-[10px] font-semibold uppercase tracking-wider text-flare">
                    Node Inspector
                  </div>
                  <h2 className="truncate text-base font-bold text-ink">{activeNode.title}</h2>
                </div>
                <div className="flex shrink-0 items-center gap-2">
                  <span className="rounded-full bg-canvas px-2.5 py-0.5 font-mono text-[10.5px] font-semibold text-ink-muted">
                    {activeNode.findings.length}
                  </span>
                  <button
                    type="button"
                    onClick={() => setInspectorOpen(false)}
                    className="rounded-lg p-1 text-ink-subtle transition hover:bg-canvas hover:text-ink"
                    title="Collapse inspector"
                  >
                    <PanelRightClose size={15} />
                  </button>
                </div>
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
                      <div key={f.id} className="rounded-xl border border-hairline bg-surface-subtle p-3.5">
                        <div className="mb-1.5 flex items-center justify-between gap-2">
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

              <div className="flex items-center justify-between border-t border-hairline bg-surface-subtle px-4 py-3">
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

      {/* ==================== MODE 2: FULL-READABILITY DIFF QUEUE ==================== */}
      {view === "queue" && (
        <>
          {all.length === 0 ? (
            <div className="sheet grid place-items-center gap-2 p-12 text-center">
              <CheckCircle2 size={22} className="text-signal" />
              <div className="text-sm font-bold text-ink">No findings recorded</div>
              <p className="text-xs text-ink-muted">Run an audit to populate optimization diffs here.</p>
            </div>
          ) : (
            <div className={`grid gap-4 ${railOpen ? "lg:grid-cols-[268px_1fr]" : "grid-cols-1"}`}>
              {railOpen && (
                <div>
                  <div className="mb-2.5 flex flex-wrap gap-1">
                    {["ALL", ...Object.keys(SEVERITY)].map((s) => (
                      <button
                        key={s}
                        onClick={() => setFilter(s)}
                        className={`rounded-full px-2.5 py-1 text-[11px] font-semibold transition ${
                          filter === s
                            ? "bg-ink text-canvas"
                            : "border border-hairline bg-surface text-ink-muted hover:border-ink"
                        }`}
                      >
                        {s === "ALL" ? "All" : SEVERITY[s].label}
                      </button>
                    ))}
                  </div>
                  <ul className="max-h-[calc(100vh-230px)] space-y-1.5 overflow-y-auto pr-1">
                    {findings.map((f) => {
                      const isSel = selected?.id === f.id;
                      const linkedPr = f.pr_id ? prById[f.pr_id] : null;
                      return (
                        <li key={f.id}>
                          <button
                            onClick={() => setSelectedId(f.id)}
                            className={`w-full rounded-xl border-[1.5px] p-3 text-left transition-all ${
                              isSel
                                ? "border-flare bg-flare-soft shadow-sm"
                                : "border-hairline bg-surface hover:border-hairline-strong"
                            }`}
                          >
                            <div className="mb-1 flex items-center justify-between gap-2">
                              <SeverityBadge severity={f.severity} />
                              {linkedPr ? (
                                <span className="rounded-full bg-signal-soft px-2 py-0.5 font-mono text-[10px] font-semibold text-signal">
                                  PR #{linkedPr.pr_number}
                                </span>
                              ) : (
                                <span
                                  className={`h-2 w-2 rounded-full ${DECISION_DOT[f.user_decision]}`}
                                  title={f.user_decision}
                                />
                              )}
                            </div>
                            <div className="line-clamp-2 text-xs font-bold text-ink">{f.title || f.file_path}</div>
                            <div className="mt-0.5 truncate font-mono text-[10.5px] text-ink-muted">{f.file_path}</div>
                          </button>
                        </li>
                      );
                    })}
                  </ul>
                </div>
              )}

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
        <div className="fixed inset-0 z-50 grid place-items-center bg-black/45 p-4 backdrop-blur-sm dark:bg-black/65">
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
