"use client";

import Link from "next/link";
import {
  Activity,
  ArrowRight,
  CheckCircle2,
  Clock,
  FlaskConical,
  GitPullRequest,
  Layers,
  ShieldCheck,
  Sparkles,
} from "lucide-react";

const PREVIEW_METRICS = [
  { label: "Health Score Δ", ghost: "+48", sub: "Verified AST + LLM audit" },
  { label: "Cost / 1k Calls", ghost: "-42%", sub: "Token & prompt compression" },
  { label: "p95 Latency Δ", ghost: "-310ms", sub: "End-to-end trace delta" },
  { label: "Context Packing", ghost: "76%", sub: "Signal-to-noise ratio" },
];

const PREVIEW_BARS = [
  { label: "Health", pre: 34, post: 82 },
  { label: "Tokens", pre: 78, post: 44 },
  { label: "Latency", pre: 68, post: 39 },
  { label: "RAG", pre: 46, post: 88 },
  { label: "Safety", pre: 52, post: 94 },
];

const MILESTONES = [
  {
    title: "Post-Merge HEAD Rescan",
    desc: "Automatically re-audits the target branch after a Calibrate PR merges to measure real health delta.",
    status: "In Progress",
    tone: "bg-flare-soft text-flare",
    icon: Activity,
  },
  {
    title: "Verified Cost & Token Attribution",
    desc: "Replaces estimates with deterministic token-diff accounting and model pricing snapshots per PR.",
    status: "Up Next",
    tone: "bg-signal-soft text-signal",
    icon: ShieldCheck,
  },
  {
    title: "Pre vs. Post Regression Benchmarks",
    desc: "Side-by-side latency and quality telemetry so every optimization proves its worth in production.",
    status: "Planned",
    tone: "bg-canvas text-ink-muted",
    icon: CheckCircle2,
  },
];

export default function AnalyticsPage() {
  return (
    <div className="space-y-6">
      {/* Editorial Header */}
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <div className="inline-flex items-center gap-2 rounded-full border border-flare/30 bg-flare-soft px-3 py-1 font-mono text-[10.5px] font-semibold uppercase tracking-wider text-flare">
            <span className="h-1.5 w-1.5 animate-pulse rounded-full bg-flare" />
            Under Development · Telemetry Lab
          </div>
          <h1 className="mt-2.5 text-3xl font-bold tracking-tight text-ink sm:text-4xl">
            Impact Telemetry is Calibrating
          </h1>
          <p className="mt-1.5 max-w-2xl text-sm leading-relaxed text-ink-muted">
            We don&apos;t ship vanity metrics. Verified pre-merge vs. post-merge health, token cost, and latency deltas
            are currently being built and will unlock here once end-to-end measurement is verified.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <Link href="/prs" className="btn-ghost">
            <GitPullRequest size={14} /> Open PR Studio
          </Link>
          <Link href="/" className="btn-flare">
            <Layers size={14} /> Back to Pipelines <ArrowRight size={14} />
          </Link>
        </div>
      </div>

      {/* Frosted Preview Stage with Floating Under-Development Callout */}
      <section className="sheet relative overflow-hidden p-6 sm:p-8">
        {/* Background ghost preview (intentionally blurred & non-interactive) */}
        <div
          aria-hidden="true"
          className="pointer-events-none select-none space-y-5 opacity-45 blur-[5px] saturate-75"
        >
          <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
            {PREVIEW_METRICS.map((m) => (
              <div
                key={m.label}
                className="rounded-2xl border border-hairline bg-surface-subtle p-4"
              >
                <div className="text-xs text-ink-muted">{m.label}</div>
                <div className="mt-2 font-mono text-2xl font-bold text-ink">{m.ghost}</div>
                <div className="mt-1 font-mono text-[11px] text-ink-subtle">{m.sub}</div>
              </div>
            ))}
          </div>

          <div className="rounded-2xl border border-hairline bg-surface-subtle p-6">
            <div className="mb-4 flex items-center justify-between">
              <span className="text-xs font-bold text-ink">Pre-merge vs. Post-merge Delta</span>
              <span className="font-mono text-[11px] text-ink-muted">Baseline → Calibrated</span>
            </div>
            <div className="grid h-44 grid-cols-5 items-end gap-4 pt-4">
              {PREVIEW_BARS.map((b) => (
                <div key={b.label} className="flex h-full flex-col items-center justify-end gap-2">
                  <div className="flex h-full w-full items-end justify-center gap-1.5">
                    <div
                      className="w-5 rounded-t-md bg-ink-subtle/60"
                      style={{ height: `${b.pre}%` }}
                    />
                    <div
                      className="w-5 rounded-t-md bg-signal/80"
                      style={{ height: `${b.post}%` }}
                    />
                  </div>
                  <span className="font-mono text-[10px] text-ink-muted">{b.label}</span>
                </div>
              ))}
            </div>
          </div>
        </div>

        {/* Crisp Centered Floating Card */}
        <div className="absolute inset-0 flex items-center justify-center bg-canvas/35 p-4 backdrop-blur-[2px] dark:bg-canvas/45">
          <div className="sheet animate-fade-up w-full max-w-lg border-hairline-strong p-6 text-center shadow-2xl sm:p-8">
            <div className="mx-auto mb-4 grid h-12 w-12 place-items-center rounded-2xl border border-flare/25 bg-flare-soft text-flare shadow-sm">
              <FlaskConical size={22} />
            </div>

            <div className="inline-flex items-center gap-1.5 rounded-full border border-hairline bg-surface-subtle px-2.5 py-0.5 font-mono text-[10.5px] font-semibold text-ink-muted">
              <Sparkles size={11} className="text-signal" />
              Verified Numbers Only · Coming Soon
            </div>

            <h2 className="mt-3 text-xl font-bold tracking-tight text-ink">
              Zero Guesswork. Real Impact Soon.
            </h2>
            <p className="mx-auto mt-2 max-w-md text-xs leading-relaxed text-ink-muted">
              Sample placeholders have been disabled until post-merge verification is complete. Keep auditing
              pipelines and shipping PRs — your runs are already being recorded for when telemetry goes live.
            </p>

            <div className="mt-5 flex flex-wrap items-center justify-center gap-2.5">
              <Link href="/" className="btn-primary">
                Explore Pipelines <ArrowRight size={13} />
              </Link>
              <Link href="/prs" className="btn-ghost">
                Review PR Studio
              </Link>
            </div>
          </div>
        </div>
      </section>

      {/* What's Being Built Roadmap */}
      <div className="space-y-3">
        <div className="flex items-center justify-between">
          <span className="font-mono text-[11px] font-semibold uppercase tracking-wider text-ink-muted">
            What&apos;s Shipping in Impact v1
          </span>
          <span className="inline-flex items-center gap-1.5 font-mono text-[11px] text-ink-subtle">
            <Clock size={12} /> Active development
          </span>
        </div>

        <div className="grid gap-4 md:grid-cols-3">
          {MILESTONES.map((m, idx) => {
            const Icon = m.icon;
            return (
              <div
                key={m.title}
                style={{ animationDelay: `${idx * 50}ms` }}
                className="sheet animate-fade-up flex flex-col justify-between gap-3 p-5"
              >
                <div>
                  <div className="mb-3 flex items-center justify-between gap-2">
                    <span className="grid h-8 w-8 place-items-center rounded-xl border border-hairline bg-surface-subtle text-ink">
                      <Icon size={15} />
                    </span>
                    <span className={`rounded-full px-2.5 py-0.5 font-mono text-[10px] font-semibold ${m.tone}`}>
                      {m.status}
                    </span>
                  </div>
                  <h3 className="text-sm font-bold text-ink">{m.title}</h3>
                  <p className="mt-1 text-xs leading-relaxed text-ink-muted">{m.desc}</p>
                </div>
              </div>
            );
          })}
        </div>
      </div>
    </div>
  );
}
