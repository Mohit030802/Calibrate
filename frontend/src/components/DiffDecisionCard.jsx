"use client";

import dynamic from "next/dynamic";
import Link from "next/link";
import { useEffect, useMemo, useState } from "react";
import {
  Check,
  ChevronDown,
  ChevronUp,
  Clock,
  Columns2,
  ExternalLink,
  GitMerge,
  GitPullRequest,
  Rows2,
  WrapText,
  X,
  XCircle,
} from "lucide-react";
import { DOMAIN_LABELS, SeverityBadge } from "@/components/ui";
import { languageFor, parseUnifiedDiff } from "@/lib/diff";

const DiffEditor = dynamic(() => import("@monaco-editor/react").then((m) => m.DiffEditor), {
  ssr: false,
  loading: () => <div className="grid h-full place-items-center font-mono text-xs text-stone-400">Loading diff editor…</div>,
});

const PR_BADGE = {
  OPEN: { icon: GitPullRequest, cls: "bg-signal-soft text-signal", label: "Open" },
  MERGED: { icon: GitMerge, cls: "bg-violet-100 text-violet-800 dark:bg-violet-950/70 dark:text-violet-300", label: "Merged" },
  CLOSED: { icon: XCircle, cls: "bg-canvas text-ink-muted", label: "Closed" },
};

export default function DiffDecisionCard({ finding, pr, repoFullName, onDecide }) {
  const [feedback, setFeedback] = useState("");
  const [rejecting, setRejecting] = useState(false);
  const [busy, setBusy] = useState(false);
  const [sideBySide, setSideBySide] = useState(true);
  const [wordWrap, setWordWrap] = useState(true);
  const [detailsOpen, setDetailsOpen] = useState(false);

  const { original, modified } = useMemo(
    () => (finding.original != null ? finding : parseUnifiedDiff(finding.diff_patch)),
    [finding]
  );

  async function decide(decision, fb) {
    setBusy(true);
    try {
      await onDecide?.(finding.id, decision, fb);
    } finally {
      setBusy(false);
      setRejecting(false);
      setFeedback("");
    }
  }

  useEffect(() => {
    function onKey(e) {
      if (e.key === "Escape" && rejecting) {
        setRejecting(false);
        return;
      }
      const tag = e.target.tagName;
      const isMonacoReadOnly = tag === "TEXTAREA" && e.target.classList?.contains("inputarea");
      if ((["INPUT", "SELECT"].includes(tag) || (tag === "TEXTAREA" && !isMonacoReadOnly)) || e.metaKey || e.ctrlKey || e.altKey) {
        return;
      }
      if (e.key.toLowerCase() === "r" && !pr) {
        e.preventDefault();
        setRejecting(true);
      }
    }
    window.addEventListener("keydown", onKey, true);
    return () => window.removeEventListener("keydown", onKey, true);
  }, [rejecting, pr]);

  const current = finding.user_decision;
  const impact = finding.predicted_impact || {};

  return (
    <div className="sheet animate-fade-up flex flex-col overflow-hidden">
      {/* Compact, high-density header so code gets maximum vertical space */}
      <div className="border-b border-hairline px-5 py-3.5">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex min-w-0 flex-wrap items-center gap-2">
            <SeverityBadge severity={finding.severity} />
            <h2 className="truncate text-base font-bold text-ink">{finding.title || "Untitled finding"}</h2>
            <span className="rounded-full bg-canvas px-2 py-0.5 text-[10.5px] font-medium text-ink-muted">
              {DOMAIN_LABELS[finding.category] || finding.category}
            </span>
          </div>

          <button
            type="button"
            onClick={() => setDetailsOpen((o) => !o)}
            className="inline-flex items-center gap-1 rounded-lg px-2 py-1 text-xs font-medium text-ink-muted hover:bg-canvas hover:text-ink"
          >
            {detailsOpen ? "Hide details" : "Why & risk"}
            {detailsOpen ? <ChevronUp size={13} /> : <ChevronDown size={13} />}
          </button>
        </div>

        {/* 1-line summary when collapsed; full cause/risk when expanded */}
        {!detailsOpen && finding.root_cause && (
          <p className="mt-1 truncate text-xs text-ink-muted">{finding.root_cause}</p>
        )}
        {detailsOpen && (
          <div className="mt-2.5 space-y-1.5 rounded-xl bg-canvas/70 p-3 text-xs leading-relaxed text-ink-muted">
            {finding.root_cause && (
              <p>
                <span className="font-semibold text-ink">Cause: </span>
                {finding.root_cause}
              </p>
            )}
            {finding.potential_failure && (
              <p>
                <span className="font-semibold text-ink">Failure mode: </span>
                {finding.potential_failure}
              </p>
            )}
            <div className="flex flex-wrap gap-2 pt-1">
              {impact.quality && <span className="rounded-full bg-surface px-2 py-0.5 font-mono text-[10.5px] text-ink">Quality: {impact.quality}</span>}
              {impact.latency_ms != null && <span className="rounded-full bg-surface px-2 py-0.5 font-mono text-[10.5px] text-signal">Latency: {impact.latency_ms} ms</span>}
              {impact.cost_per_1k != null && <span className="rounded-full bg-surface px-2 py-0.5 font-mono text-[10.5px] text-signal">Cost/1k: ${impact.cost_per_1k}</span>}
            </div>
          </div>
        )}
      </div>

      {/* Code toolbar: file path + Split/Unified + Word-wrap toggle */}
      <div className="flex flex-wrap items-center justify-between gap-2 border-b border-white/10 bg-[#1B1B19] px-4 py-2 text-xs text-stone-300">
        <span className="font-mono text-[11.5px] text-stone-200">
          {finding.file_path}
          <span className="text-stone-500">:{finding.line_start}–{finding.line_end}</span>
        </span>

        <div className="flex items-center gap-1.5">
          <button
            type="button"
            onClick={() => setSideBySide((s) => !s)}
            className="inline-flex items-center gap-1 rounded-md bg-white/10 px-2 py-1 font-mono text-[10.5px] text-stone-200 transition hover:bg-white/20"
            title="Switch between side-by-side and unified inline diff"
          >
            {sideBySide ? <Columns2 size={12} /> : <Rows2 size={12} />}
            {sideBySide ? "Split" : "Unified"}
          </button>
          <button
            type="button"
            onClick={() => setWordWrap((w) => !w)}
            className={`inline-flex items-center gap-1 rounded-md px-2 py-1 font-mono text-[10.5px] transition ${
              wordWrap ? "bg-teal-600/30 text-teal-300" : "bg-white/10 text-stone-400 hover:text-stone-200"
            }`}
            title="Toggle line wrapping to eliminate horizontal scrolling"
          >
            <WrapText size={12} /> Wrap {wordWrap ? "On" : "Off"}
          </button>
        </div>
      </div>

      {/* Tall, full-readability Monaco Diff Stage */}
      <div className="h-[calc(100vh-310px)] min-h-[420px] bg-[#141413]">
        {finding.diff_patch || finding.original != null ? (
          <DiffEditor
            original={original}
            modified={modified}
            language={finding.language || languageFor(finding.file_path)}
            theme="vs-dark"
            options={{
              readOnly: true,
              renderSideBySide: sideBySide,
              wordWrap: wordWrap ? "on" : "off",
              diffWordWrap: wordWrap ? "on" : "off",
              minimap: { enabled: false },
              scrollBeyondLastLine: false,
              fontSize: 13,
              lineHeight: 21,
              padding: { top: 12, bottom: 12 },
              lineNumbersMinChars: 3,
              renderOverviewRuler: false,
            }}
          />
        ) : (
          <div className="grid h-full place-items-center px-6 text-center font-mono text-xs text-stone-400">
            <div>
              <div className="text-stone-200">No static diff preview attached</div>
              <div className="mt-1 text-stone-500">Accept this finding and Gemini will synthesize a diff-guarded patch when creating the PR.</div>
            </div>
          </div>
        )}
      </div>

      {/* Decision dock or shipped PR status */}
      <div className="space-y-2.5 border-t border-hairline bg-surface-subtle px-5 py-3">
        {pr ? (
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div className="flex flex-wrap items-center gap-2.5">
              {(() => {
                const s = PR_BADGE[pr.status] || PR_BADGE.OPEN;
                const Icon = s.icon;
                return (
                  <span className={`inline-flex items-center gap-1 rounded-full px-2.5 py-0.5 text-xs font-semibold ${s.cls}`}>
                    <Icon size={12} /> PR #{pr.pr_number ?? "pending"} · {s.label}
                  </span>
                );
              })()}
              <span className="font-mono text-xs text-ink-muted">{pr.branch_name}</span>
              <span className="font-mono text-[11px] text-ink-subtle">({pr.iteration_count}/5 revisions)</span>
            </div>
            <div className="flex items-center gap-2">
              <Link href={`/prs?id=${pr.id}`} className="btn-flare py-1.5 text-xs">
                Open in PR Studio
              </Link>
              {repoFullName && pr.pr_number && (
                <a
                  href={`https://github.com/${repoFullName}/pull/${pr.pr_number}`}
                  target="_blank"
                  rel="noreferrer"
                  className="btn-ghost py-1.5 text-xs"
                >
                  GitHub <ExternalLink size={11} />
                </a>
              )}
            </div>
          </div>
        ) : (
          <>
            {rejecting && (
              <textarea
                autoFocus
                value={feedback}
                onChange={(e) => setFeedback(e.target.value)}
                onKeyDown={(e) => {
                  if ((e.metaKey || e.ctrlKey) && e.key === "Enter") {
                    e.preventDefault();
                    decide("REJECTED", feedback || undefined);
                  }
                }}
                placeholder="Optional: explain why you're rejecting this patch… (Ctrl+Enter to confirm, Esc to cancel)"
                rows={2}
                className="w-full rounded-xl border border-hairline-strong bg-surface p-2.5 text-sm text-ink outline-none placeholder:text-ink-subtle focus:border-ink"
              />
            )}
            <div className="flex flex-wrap items-center gap-2">
              <button
                disabled={busy}
                onClick={() => decide("ACCEPTED")}
                className={`btn text-xs ${
                  current === "ACCEPTED"
                    ? "bg-signal text-white dark:text-[#082F2C]"
                    : "border border-teal-200 bg-signal-soft text-signal hover:bg-teal-100 dark:border-teal-800/70 dark:hover:bg-teal-900/60"
                }`}
              >
                <Check size={14} /> Accept <span className="kbd">A</span>
              </button>

              {rejecting ? (
                <button
                  disabled={busy}
                  onClick={() => decide("REJECTED", feedback || undefined)}
                  className="btn bg-red-600 text-xs text-white hover:bg-red-700"
                >
                  <X size={14} /> Confirm reject
                </button>
              ) : (
                <button
                  disabled={busy}
                  onClick={() => setRejecting(true)}
                  className={`btn text-xs ${
                    current === "REJECTED"
                      ? "bg-red-600 text-white"
                      : "border border-red-200 bg-red-50 text-red-700 hover:bg-red-100 dark:border-red-900/70 dark:bg-red-950/50 dark:text-red-300 dark:hover:bg-red-950/80"
                  }`}
                >
                  <X size={14} /> Reject <span className="kbd">R</span>
                </button>
              )}

              <button
                disabled={busy}
                onClick={() => decide("DEFERRED")}
                className={`btn text-xs ${current === "DEFERRED" ? "bg-ink text-canvas" : "btn-ghost"}`}
              >
                <Clock size={14} /> Defer <span className="kbd">D</span>
              </button>

              <span className="ml-auto hidden items-center gap-1.5 text-xs text-ink-muted sm:inline-flex">
                Navigate <span className="kbd">J</span> <span className="kbd">K</span>
              </span>
            </div>
          </>
        )}
      </div>
    </div>
  );
}
