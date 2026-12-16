"use client";

import dynamic from "next/dynamic";
import Link from "next/link";
import { useEffect, useMemo, useState } from "react";
import { Check, Clock, ExternalLink, GitMerge, GitPullRequest, X, XCircle } from "lucide-react";
import { DOMAIN_LABELS, SeverityBadge } from "@/components/ui";
import { languageFor, parseUnifiedDiff } from "@/lib/diff";

const DiffEditor = dynamic(() => import("@monaco-editor/react").then((m) => m.DiffEditor), {
  ssr: false,
  loading: () => <div className="grid h-full place-items-center font-mono text-xs text-stone-400">Loading diff editor…</div>,
});

const PR_BADGE = {
  OPEN: { icon: GitPullRequest, cls: "bg-signal-soft text-signal", label: "Open" },
  MERGED: { icon: GitMerge, cls: "bg-violet-100 text-violet-800", label: "Merged" },
  CLOSED: { icon: XCircle, cls: "bg-canvas text-ink-muted", label: "Closed" },
};

function ImpactStrip({ impact = {} }) {
  const chips = [
    ["Quality", impact.quality],
    ["Latency", impact.latency_ms != null ? `${impact.latency_ms} ms` : null],
    ["Cost / 1k", impact.cost_per_1k != null ? `$${impact.cost_per_1k}` : null],
  ].filter(([, v]) => v != null);
  if (!chips.length) return null;
  return (
    <div className="flex flex-wrap gap-2 pt-1">
      {chips.map(([k, v]) => (
        <span key={k} className="rounded-full border border-hairline bg-canvas px-2.5 py-0.5 font-mono text-[11px] text-ink">
          <span className="text-ink-muted">{k}: </span>
          {v}
        </span>
      ))}
    </div>
  );
}

export default function DiffDecisionCard({ finding, pr, repoFullName, onDecide }) {
  const [feedback, setFeedback] = useState("");
  const [rejecting, setRejecting] = useState(false);
  const [busy, setBusy] = useState(false);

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

  return (
    <div className="sheet animate-fade-up overflow-hidden">
      <div className="space-y-2 border-b border-hairline p-5">
        <div className="flex flex-wrap items-center gap-2">
          <SeverityBadge severity={finding.severity} />
          <span className="rounded-full bg-canvas px-2.5 py-0.5 text-[11px] font-semibold text-ink-muted">
            {DOMAIN_LABELS[finding.category] || finding.category}
          </span>
          <span className="ml-auto font-mono text-xs text-ink-muted">
            {finding.file_path}:{finding.line_start}–{finding.line_end}
          </span>
        </div>

        <h2 className="text-lg font-bold text-ink">{finding.title || "Untitled finding"}</h2>
        {finding.root_cause && (
          <p className="text-sm leading-relaxed text-ink-muted">
            <span className="font-semibold text-ink">Cause: </span>
            {finding.root_cause}
          </p>
        )}
        {finding.potential_failure && (
          <p className="text-sm leading-relaxed text-ink-muted">
            <span className="font-semibold text-ink">Failure mode: </span>
            {finding.potential_failure}
          </p>
        )}
        <ImpactStrip impact={finding.predicted_impact} />
      </div>

      {/* Embedded dark code well matching Spatial Canvas */}
      <div className="h-72 border-b border-hairline bg-[#141413]">
        {finding.diff_patch || finding.original != null ? (
          <DiffEditor
            original={original}
            modified={modified}
            language={finding.language || languageFor(finding.file_path)}
            theme="vs-dark"
            options={{
              readOnly: true,
              renderSideBySide: true,
              minimap: { enabled: false },
              scrollBeyondLastLine: false,
              fontSize: 12,
              lineNumbersMinChars: 3,
            }}
          />
        ) : (
          <div className="grid h-full place-items-center font-mono text-xs text-stone-400">
            No unified diff attached — Gemini will generate a guarded patch when you create a PR.
          </div>
        )}
      </div>

      {/* Decision dock or shipped PR status */}
      <div className="space-y-3 bg-[#FAF9F6] px-5 py-3.5">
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
                className="w-full rounded-xl border border-hairline-strong bg-white p-2.5 text-sm outline-none focus:border-ink"
              />
            )}
            <div className="flex flex-wrap items-center gap-2">
              <button
                disabled={busy}
                onClick={() => decide("ACCEPTED")}
                className={`btn text-xs ${
                  current === "ACCEPTED"
                    ? "bg-signal text-white"
                    : "border border-teal-200 bg-signal-soft text-signal hover:bg-teal-100"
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
                      : "border border-red-200 bg-red-50 text-red-700 hover:bg-red-100"
                  }`}
                >
                  <X size={14} /> Reject <span className="kbd">R</span>
                </button>
              )}

              <button
                disabled={busy}
                onClick={() => decide("DEFERRED")}
                className={`btn text-xs ${current === "DEFERRED" ? "bg-ink text-white" : "btn-ghost"}`}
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
