export const SEVERITY = {
  CRITICAL: {
    label: "Critical",
    dot: "bg-rose-500",
    chip: "bg-rose-50 text-rose-700 ring-rose-200",
    order: 0,
  },
  HIGH: {
    label: "High",
    dot: "bg-orange-500",
    chip: "bg-orange-50 text-orange-700 ring-orange-200",
    order: 1,
  },
  MEDIUM: {
    label: "Medium",
    dot: "bg-amber-500",
    chip: "bg-amber-50 text-amber-700 ring-amber-200",
    order: 2,
  },
  LOW: {
    label: "Low",
    dot: "bg-zinc-400",
    chip: "bg-zinc-100 text-zinc-600 ring-zinc-200",
    order: 3,
  },
};

export const DOMAIN_LABELS = {
  PROMPT_ENGINEERING: "Prompt Engineering",
  CONTEXT_TOKEN_OPTIMIZATION: "Context & Tokens",
  RAG_RETRIEVAL_INTEGRITY: "RAG Retrieval",
  AGENTIC_ROUTING_TOOL_SCHEMAS: "Agentic Routing",
  AI_SECURITY_COST_GOVERNANCE: "Security & Cost",
};

export function SeverityBadge({ severity }) {
  const s = SEVERITY[severity] || SEVERITY.LOW;
  return (
    <span className={`inline-flex items-center gap-1.5 rounded-md px-2 py-0.5 text-[11px] font-medium ring-1 ring-inset ${s.chip}`}>
      <span className={`h-1.5 w-1.5 rounded-full ${s.dot}`} />
      {s.label}
    </span>
  );
}

export function ErrorBanner({ children }) {
  if (!children) return null;
  return (
    <div className="mb-5 rounded-lg border border-rose-200 bg-rose-50 px-4 py-3 text-sm text-rose-800">
      {children}
    </div>
  );
}
