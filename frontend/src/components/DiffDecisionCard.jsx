"use client";

import dynamic from "next/dynamic";
import { useMemo, useState } from "react";
import { Check, Clock, X } from "lucide-react";
import { DOMAIN_LABELS, SeverityBadge } from "@/components/ui";
import { languageFor, parseUnifiedDiff } from "@/lib/diff";

const DiffEditor = dynamic(() => import("@monaco-editor/react").then((m) => m.DiffEditor), {
  ssr: false,
  loading: () => <div className="grid h-full place-items-center text-xs text-zinc-400">Loading diff editor…</div>,
});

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
        <span key={k} className="rounded-md border border-zinc-200 bg-zinc-50 px-2 py-0.5 font-mono text-[11px] text-ink">
          <span className="text-zinc-400">{k}: </span>
          {v}
        </span>
      ))}
    </div>
  );
}

export default function DiffDecisionCard({ finding, onDecide }) {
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

  const current = finding.user_decision;

  return (
    <div className="sheet animate-fade-up overflow-hidden">
      <div className="space-y-2 border-b border-zinc-200/80 p-5">
        <div className="flex flex-wrap items-center gap-2">
          <SeverityBadge severity={finding.severity} />
          <span className="rounded-md bg-zinc-100 px-2 py-0.5 text-[11px] font-medium text-zinc-600">
            {DOMAIN_LABELS[finding.category] || finding.category}
          </span>
          <span className="ml-auto font-mono text-xs text-zinc-400">
            {finding.file_path}:{finding.line_start}–{finding.line_end}
          </span>
        </div>

        <h2 className="text-base font-semibold text-ink">{finding.title || "Untitled finding"}</h2>
        {finding.root_cause && (
          <p className="text-sm leading-relaxed text-zinc-600">
            <span className="font-medium text-ink">Cause: </span>
            {finding.root_cause}
          </p>
        )}
        {finding.potential_failure && (
          <p className="text-sm leading-relaxed text-zinc-600">
            <span className="font-medium text-ink">Failure mode: </span>
            {finding.potential_failure}
          </p>
        )}
        <ImpactStrip impact={finding.predicted_impact} />
      </div>

      {/* Crisp light Monaco side-by-side diff */}
      <div className="h-72 border-b border-zinc-200/80 bg-white">
        {finding.diff_patch || finding.original != null ? (
          <DiffEditor
            original={original}
            modified={modified}
            language={finding.language || languageFor(finding.file_path)}
            theme="vs"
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
          <div className="grid h-full place-items-center text-sm text-zinc-400">No unified diff attached.</div>
        )}
      </div>

      {/* Tactile decision dock */}
      <div className="space-y-3 bg-zinc-50/70 px-5 py-3.5">
        {rejecting && (
          <textarea
            autoFocus
            value={feedback}
            onChange={(e) => setFeedback(e.target.value)}
            placeholder="Optional: explain why you're rejecting this patch…"
            rows={2}
            className="w-full rounded-lg border border-zinc-300 bg-white p-2.5 text-sm outline-none focus:border-ink"
          />
        )}
        <div className="flex flex-wrap items-center gap-2">
          <button
            disabled={busy}
            onClick={() => decide("ACCEPTED")}
            className={`btn text-xs ${
              current === "ACCEPTED"
                ? "bg-signal text-white"
                : "border border-teal-200 bg-teal-50 text-signal-dark hover:bg-teal-100"
            }`}
          >
            <Check size={14} /> Accept <span className="kbd">A</span>
          </button>

          {rejecting ? (
            <button
              disabled={busy}
              onClick={() => decide("REJECTED", feedback || undefined)}
              className="btn bg-rose-600 text-xs text-white hover:bg-rose-700"
            >
              <X size={14} /> Confirm reject
            </button>
          ) : (
            <button
              disabled={busy}
              onClick={() => setRejecting(true)}
              className={`btn text-xs ${
                current === "REJECTED"
                  ? "bg-rose-600 text-white"
                  : "border border-rose-200 bg-rose-50 text-rose-700 hover:bg-rose-100"
              }`}
            >
              <X size={14} /> Reject <span className="kbd">R</span>
            </button>
          )}

          <button
            disabled={busy}
            onClick={() => decide("DEFERRED")}
            className={`btn text-xs ${
              current === "DEFERRED" ? "bg-ink text-white" : "btn-ghost"
            }`}
          >
            <Clock size={14} /> Defer <span className="kbd">D</span>
          </button>

          <span className="ml-auto hidden items-center gap-1.5 text-xs text-zinc-400 sm:inline-flex">
            Navigate <span className="kbd">J</span> <span className="kbd">K</span>
          </span>
        </div>
      </div>
    </div>
  );
}
