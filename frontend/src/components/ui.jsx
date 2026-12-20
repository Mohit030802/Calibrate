export const SEVERITY = {
  CRITICAL: {
    label: "Critical",
    dot: "bg-red-600 dark:bg-red-400",
    chip: "bg-red-100 text-red-800 dark:bg-red-950/70 dark:text-red-300",
    order: 0,
    pts: 20,
  },
  HIGH: {
    label: "High",
    dot: "bg-amber-600 dark:bg-amber-400",
    chip: "bg-amber-100 text-amber-800 dark:bg-amber-950/70 dark:text-amber-300",
    order: 1,
    pts: 12,
  },
  MEDIUM: {
    label: "Medium",
    dot: "bg-orange-500 dark:bg-orange-400",
    chip: "bg-flare-soft text-flare",
    order: 2,
    pts: 6,
  },
  LOW: {
    label: "Low",
    dot: "bg-stone-400 dark:bg-stone-500",
    chip: "bg-canvas text-ink-muted",
    order: 3,
    pts: 2,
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
    <span className={`inline-flex items-center gap-1.5 rounded-full px-2.5 py-0.5 text-[10.5px] font-semibold ${s.chip}`}>
      <span className={`h-1.5 w-1.5 rounded-full ${s.dot}`} />
      {s.label}
    </span>
  );
}

export function ErrorBanner({ children }) {
  if (!children) return null;
  return (
    <div className="mb-5 rounded-xl border border-red-200 bg-red-50/95 px-4 py-3 text-sm text-red-800 shadow-sm dark:border-red-900/70 dark:bg-red-950/50 dark:text-red-300">
      {children}
    </div>
  );
}
