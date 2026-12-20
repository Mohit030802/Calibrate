"use client";

import { useState } from "react";
import { Cpu, FileCode2, GitPullRequest, ScanSearch, ShieldAlert } from "lucide-react";

const STAGES = [
  {
    id: "discovery",
    step: "01",
    name: "AST Discovery",
    icon: ScanSearch,
    summary: "Maps LLM calls, prompts, RAG retrievers & tool schemas",
    detail:
      "Tree-sitter parses Python & JS/TS imports for Gemini, OpenAI, Anthropic, LangChain, LangGraph, LlamaIndex, Pinecone, Qdrant & Chroma inside an ephemeral clone.",
    tag: "tree-sitter · tmpfs",
  },
  {
    id: "static",
    step: "02",
    name: "Static Guard",
    icon: ShieldAlert,
    summary: "Deterministic pre-flight before any LLM sees code",
    detail:
      "Halts immediately if exposed API keys are found. Flags missing timeouts/retries, estimates static prompt token bounds, and redacts credentials.",
    tag: "ripgrep · zero-LLM",
  },
  {
    id: "auditor",
    step: "03",
    name: "Semantic Audit",
    icon: Cpu,
    summary: "Scores 5 AI domains & estimates cost/latency impact",
    detail:
      "Evaluates Prompt Engineering, Context/Token Optimization, RAG Integrity, Agentic Routing, and AI Security/Cost with structured unified diffs.",
    tag: "Gemini Flash + Pro",
  },
  {
    id: "patcher",
    step: "04",
    name: "HITL Triage",
    icon: FileCode2,
    summary: "You Accept, Reject, or Defer every diff first",
    detail:
      "Zero side effects until you explicitly confirm. Approved patches run through ruff/eslint and a >20% code-loss circuit breaker.",
    tag: ">20% loss breaker",
  },
  {
    id: "pr",
    step: "05",
    name: "PR & Telemetry",
    icon: GitPullRequest,
    summary: "Opens calibrate/opt-* PRs & measures post-merge delta",
    detail:
      "Iterates on review comments (max 5 rounds), never merges, and re-scans HEAD on merge to plot Pre vs. Post health, cost, and latency.",
    tag: "MCP allowlist",
  },
];

export default function PipelineDiagram() {
  const [active, setActive] = useState(0);
  const current = STAGES[active];

  return (
    <section className="sheet overflow-hidden">
      <div className="bg-grid-dots border-b border-hairline px-6 py-5">
        <div className="mb-4 flex items-center justify-between">
          <div className="flex items-center gap-2">
            <span className="h-2 w-2 rounded-full bg-signal" />
            <span className="font-mono text-[11px] font-medium uppercase tracking-wider text-ink-muted">
              LangGraph Calibration Pipeline
            </span>
          </div>
          <span className="font-mono text-[11px] text-ink-subtle">Click any stage to inspect</span>
        </div>

        {/* Interactive 5-stage horizontal flow */}
        <div className="relative grid grid-cols-2 gap-2.5 sm:grid-cols-5">
          {/* Animated connecting trace (desktop) */}
          <svg
            className="pointer-events-none absolute left-8 right-8 top-6 hidden h-4 w-[calc(100%-4rem)] sm:block"
            preserveAspectRatio="none"
            viewBox="0 0 100 10"
          >
            <line
              x1="0"
              y1="5"
              x2="100"
              y2="5"
              stroke="#D4D4D8"
              strokeWidth="1.5"
              vectorEffect="non-scaling-stroke"
            />
            <line
              x1="0"
              y1="5"
              x2="100"
              y2="5"
              stroke="#0D9488"
              strokeWidth="1.5"
              strokeDasharray="6 18"
              vectorEffect="non-scaling-stroke"
              className="animate-signal-flow"
            />
          </svg>

          {STAGES.map((s, i) => {
            const Icon = s.icon;
            const isActive = i === active;
            return (
              <button
                key={s.id}
                type="button"
                onClick={() => setActive(i)}
                className={`group relative z-10 flex flex-col items-start rounded-lg border p-3 text-left transition-all duration-200 ${
                  isActive
                    ? "border-ink bg-surface shadow-sm ring-1 ring-ink/5"
                    : "border-hairline bg-surface/90 hover:border-hairline-strong hover:bg-surface"
                }`}
              >
                <div className="mb-2 flex w-full items-center justify-between">
                  <span
                    className={`grid h-6 w-6 place-items-center rounded-md transition-colors ${
                      isActive ? "bg-ink text-canvas" : "bg-canvas text-ink-muted group-hover:text-ink"
                    }`}
                  >
                    <Icon size={13} />
                  </span>
                  <span className="font-mono text-[10px] text-ink-subtle">{s.step}</span>
                </div>
                <span className={`text-xs font-semibold ${isActive ? "text-ink" : "text-ink-muted"}`}>
                  {s.name}
                </span>
              </button>
            );
          })}
        </div>
      </div>

      {/* Stage detail readout */}
      <div key={current.id} className="animate-fade-up flex flex-wrap items-center justify-between gap-4 bg-surface px-6 py-4">
        <div className="max-w-2xl">
          <div className="text-sm font-medium text-ink">{current.summary}</div>
          <p className="mt-0.5 text-xs leading-relaxed text-ink-muted">{current.detail}</p>
        </div>
        <span className="rounded-md border border-hairline bg-surface-subtle px-2.5 py-1 font-mono text-[11px] text-ink-muted">
          {current.tag}
        </span>
      </div>
    </section>
  );
}
