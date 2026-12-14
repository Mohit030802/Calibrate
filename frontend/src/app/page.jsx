"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import { ArrowUpRight, GitBranch, Play, Plus } from "lucide-react";
import CalibrationMeter from "@/components/CalibrationMeter";
import PipelineDiagram from "@/components/PipelineDiagram";
import { ErrorBanner } from "@/components/ui";
import { api } from "@/lib/api";

export default function OverviewPage() {
  const [repos, setRepos] = useState(null);
  const [audits, setAudits] = useState({});
  const [prs, setPrs] = useState([]);
  const [error, setError] = useState(null);
  const [triggering, setTriggering] = useState({});

  useEffect(() => {
    (async () => {
      try {
        const [r, p] = await Promise.all([api.listRepos(), api.listPrs().catch(() => [])]);
        setRepos(r);
        setPrs(p);
        const entries = await Promise.all(
          r.map(async (repo) => [repo.id, (await api.listAudits(repo.id).catch(() => []))[0]])
        );
        setAudits(Object.fromEntries(entries));
      } catch (e) {
        setError(e.message);
      }
    })();
  }, []);

  async function quickAudit(e, repoId) {
    e.preventDefault();
    e.stopPropagation();
    setTriggering((t) => ({ ...t, [repoId]: true }));
    try {
      await api.triggerAudit(repoId);
      const latest = (await api.listAudits(repoId))[0];
      setAudits((a) => ({ ...a, [repoId]: latest }));
    } catch (err) {
      setError(err.message);
    } finally {
      setTriggering((t) => ({ ...t, [repoId]: false }));
    }
  }

  const scored = Object.values(audits).filter((a) => typeof a?.health_score === "number");
  const avgHealth = scored.length ? Math.round(scored.reduce((s, a) => s + a.health_score, 0) / scored.length) : null;
  const openPrs = prs.filter((p) => p.status === "OPEN").length;

  return (
    <div className="space-y-8">
      {/* Header */}
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <h1 className="text-2xl font-semibold tracking-tight text-ink">AI Pipelines</h1>
          <p className="mt-1 text-sm text-zinc-500">
            Audit LLM, RAG, and agentic codebases. Triage diffs before anything touches GitHub.
          </p>
        </div>
        <Link href="/onboard" className="btn-primary">
          <Plus size={15} /> Connect repository
        </Link>
      </div>

      <ErrorBanner>{error && `API error: ${error}`}</ErrorBanner>

      {/* Hairline KPI ledger */}
      {repos && repos.length > 0 && (
        <div className="sheet animate-fade-up grid divide-y divide-zinc-200 sm:grid-cols-4 sm:divide-x sm:divide-y-0">
          {[
            { label: "Connected repos", value: repos.length },
            { label: "Avg health score", value: avgHealth != null ? `${avgHealth}/100` : "—" },
            { label: "Open Calibrate PRs", value: openPrs },
            { label: "Auto-merges", value: "0", sub: "Blocked by MCP policy" },
          ].map((k) => (
            <div key={k.label} className="px-5 py-4">
              <div className="text-xs text-zinc-500">{k.label}</div>
              <div className="mt-1 font-mono text-xl font-semibold tabular text-ink">{k.value}</div>
              {k.sub && <div className="mt-0.5 text-[11px] text-zinc-400">{k.sub}</div>}
            </div>
          ))}
        </div>
      )}

      {/* Repository list */}
      {!repos && !error && (
        <div className="sheet divide-y divide-zinc-100">
          {[0, 1].map((i) => (
            <div key={i} className="flex items-center justify-between p-5">
              <div className="h-4 w-48 animate-pulse rounded bg-zinc-100" />
              <div className="h-3 w-36 animate-pulse rounded bg-zinc-100" />
            </div>
          ))}
        </div>
      )}

      {repos && repos.length > 0 && (
        <section className="sheet animate-fade-up overflow-hidden">
          <div className="flex items-center justify-between border-b border-zinc-200/80 bg-zinc-50/70 px-5 py-2.5 text-xs font-medium text-zinc-500">
            <span>Repository</span>
            <span>Calibration</span>
          </div>
          <ul className="divide-y divide-zinc-200/80">
            {repos.map((r, idx) => {
              const a = audits[r.id];
              const running = a?.status === "QUEUED" || a?.status === "RUNNING";
              return (
                <li key={r.id} style={{ animationDelay: `${idx * 40}ms` }} className="animate-fade-up">
                  <Link
                    href={`/repos/${r.id}`}
                    className="group flex flex-wrap items-center justify-between gap-4 px-5 py-4 transition-colors hover:bg-zinc-50/90"
                  >
                    <div className="min-w-0">
                      <div className="flex items-center gap-2">
                        <span className="truncate text-sm font-semibold text-ink group-hover:text-signal-dark">
                          {r.full_name}
                        </span>
                        <ArrowUpRight
                          size={14}
                          className="text-zinc-300 transition-transform duration-150 group-hover:-translate-y-0.5 group-hover:translate-x-0.5 group-hover:text-ink"
                        />
                      </div>
                      <div className="mt-1 flex items-center gap-2.5 font-mono text-xs text-zinc-500">
                        <span className="inline-flex items-center gap-1">
                          <GitBranch size={11} /> {r.default_branch}
                        </span>
                        <span className="text-zinc-300">·</span>
                        <span className="inline-flex items-center gap-1.5">
                          {running && <span className="h-1.5 w-1.5 animate-pulse rounded-full bg-signal" />}
                          {a ? a.status.toLowerCase() : "never audited"}
                        </span>
                      </div>
                    </div>

                    <div className="flex items-center gap-5">
                      <CalibrationMeter score={a?.health_score} compact />
                      <button
                        type="button"
                        onClick={(e) => quickAudit(e, r.id)}
                        disabled={running || triggering[r.id]}
                        className="btn-ghost px-2.5 py-1.5 text-xs"
                        title="Run a read-only audit"
                      >
                        <Play size={12} /> {running ? "Running" : "Audit"}
                      </button>
                    </div>
                  </Link>
                </li>
              );
            })}
          </ul>
        </section>
      )}

      {repos?.length === 0 && (
        <div className="sheet animate-fade-up flex flex-wrap items-center justify-between gap-6 p-6">
          <div className="max-w-lg">
            <div className="font-mono text-[11px] uppercase tracking-wider text-signal-dark">Ready to calibrate</div>
            <h2 className="mt-1 text-lg font-semibold text-ink">No repositories connected yet</h2>
            <p className="mt-1 text-sm text-zinc-500">
              Install the Calibrate GitHub App and pick a repo. The first audit is strictly read-only—no branches or PRs are created without your confirmation.
            </p>
          </div>
          <Link href="/onboard" className="btn-signal">
            <Plus size={15} /> Connect your first repo
          </Link>
        </div>
      )}

      {/* Interactive 5-stage LangGraph pipeline diagram */}
      <PipelineDiagram />
    </div>
  );
}
