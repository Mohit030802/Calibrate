"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import { ArrowRight, GitBranch, Play, Plus } from "lucide-react";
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

  const openPrs = prs.filter((p) => p.status === "OPEN").length;

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <div className="font-mono text-[11px] font-semibold uppercase tracking-wider text-flare">
            Workspace Constellation
          </div>
          <h1 className="mt-0.5 text-3xl font-bold tracking-tight text-ink">Your AI Pipelines</h1>
        </div>

        {repos && repos.length > 0 && (
          <div className="sheet flex items-center gap-5 px-5 py-3">
            <div>
              <div className="text-[11px] text-ink-muted">Connected</div>
              <div className="font-mono text-base font-bold tabular text-ink">{repos.length} repos</div>
            </div>
            <span className="h-7 w-px bg-hairline" />
            <div>
              <div className="text-[11px] text-ink-muted">Open PRs</div>
              <div className="font-mono text-base font-bold tabular text-signal">{openPrs} active</div>
            </div>
            <span className="h-7 w-px bg-hairline" />
            <div>
              <div className="text-[11px] text-ink-muted">Auto-merges</div>
              <div className="font-mono text-base font-bold tabular text-ink">0</div>
            </div>
          </div>
        )}
      </div>

      <ErrorBanner>{error && `API error: ${error}`}</ErrorBanner>

      {!repos && !error && (
        <div className="grid gap-4 md:grid-cols-2 lg:grid-cols-3">
          {[0, 1].map((i) => (
            <div key={i} className="sheet h-52 animate-pulse" />
          ))}
        </div>
      )}

      {repos && (
        <div className="grid gap-4 md:grid-cols-2 lg:grid-cols-3">
          {repos.map((r, idx) => {
            const a = audits[r.id];
            const score = typeof a?.health_score === "number" ? a.health_score : null;
            const running = a?.status === "QUEUED" || a?.status === "RUNNING";
            const repoOpenPrs = prs.filter((p) => p.repo_id === r.id && p.status === "OPEN").length;
            const frameworks = a?.metrics?.frameworks || [];
            const findingCount = a?.metrics?.antipattern_count;
            const barColor = score == null ? "bg-stone-300 dark:bg-stone-700" : score >= 80 ? "bg-signal" : "bg-flare";
            const scoreColor = score == null ? "text-ink-subtle" : score >= 80 ? "text-signal" : "text-flare";

            return (
              <Link
                key={r.id}
                href={`/repos/${r.id}`}
                style={{ animationDelay: `${idx * 45}ms` }}
                className="sheet animate-fade-up group flex flex-col justify-between gap-4 p-5 transition-all duration-200 hover:-translate-y-1 hover:border-ink hover:shadow-[0_16px_36px_rgba(20,20,19,0.1)]"
              >
                <div className="space-y-3">
                  <div className="flex items-start justify-between gap-2">
                    <div className="min-w-0">
                      <div className="truncate text-base font-bold text-ink">{r.full_name}</div>
                      <div className="mt-1 flex items-center gap-2 font-mono text-[11px] text-ink-muted">
                        <span className="inline-flex items-center gap-1">
                          <GitBranch size={11} /> {r.default_branch}
                        </span>
                        {a?.commit_sha && a.commit_sha !== "0".repeat(40) && (
                          <>
                            <span>·</span>
                            <span>{a.commit_sha.slice(0, 8)}</span>
                          </>
                        )}
                      </div>
                    </div>
                    {repoOpenPrs > 0 ? (
                      <span className="shrink-0 rounded-full bg-signal-soft px-2.5 py-0.5 font-mono text-[10.5px] font-semibold text-signal">
                        {repoOpenPrs} PR open
                      </span>
                    ) : running ? (
                      <span className="inline-flex shrink-0 items-center gap-1.5 rounded-full bg-flare-soft px-2.5 py-0.5 font-mono text-[10.5px] font-semibold text-flare">
                        <span className="h-1.5 w-1.5 animate-pulse rounded-full bg-flare" /> auditing
                      </span>
                    ) : null}
                  </div>

                  <div className="flex flex-wrap gap-1.5">
                    {frameworks.map((fw) => (
                      <span key={fw} className="rounded-full bg-canvas px-2.5 py-0.5 font-mono text-[10.5px] font-medium text-ink-muted">
                        {fw}
                      </span>
                    ))}
                    {typeof findingCount === "number" && (
                      <span
                        className={`rounded-full px-2.5 py-0.5 font-mono text-[10.5px] font-semibold ${
                          findingCount > 0 ? "bg-red-100 text-red-800 dark:bg-red-950/70 dark:text-red-300" : "bg-signal-soft text-signal"
                        }`}
                      >
                        {findingCount} finding{findingCount === 1 ? "" : "s"}
                      </span>
                    )}
                    {!a && (
                      <span className="rounded-full bg-canvas px-2.5 py-0.5 font-mono text-[10.5px] text-ink-subtle">
                        no baseline audit yet
                      </span>
                    )}
                  </div>

                  <div>
                    <div className="mb-1.5 flex items-center justify-between text-xs">
                      <span className="text-ink-muted">Calibration Health</span>
                      <span className={`font-mono font-bold tabular ${scoreColor}`}>
                        {score != null ? `${score} / 100` : "— / 100"}
                      </span>
                    </div>
                    <div className="h-2 overflow-hidden rounded-full border border-hairline bg-canvas">
                      <div
                        className={`h-full rounded-full transition-all duration-700 ${barColor}`}
                        style={{ width: `${score ?? 0}%` }}
                      />
                    </div>
                  </div>
                </div>

                <div className="flex items-center justify-between border-t border-hairline pt-3">
                  <button
                    type="button"
                    onClick={(e) => quickAudit(e, r.id)}
                    disabled={running || triggering[r.id]}
                    className="btn-ghost px-2.5 py-1 text-[11px]"
                  >
                    <Play size={11} /> {running ? "Running" : "Audit"}
                  </button>
                  <span className="inline-flex items-center gap-1 text-xs font-semibold text-flare transition-transform group-hover:translate-x-0.5">
                    Open Spatial Canvas <ArrowRight size={13} />
                  </span>
                </div>
              </Link>
            );
          })}

          {/* Spatial Add-Repo Card */}
          <Link
            href="/onboard"
            className="sheet flex min-h-[220px] flex-col items-center justify-center gap-3 border-dashed bg-surface/60 p-6 text-center transition-all hover:-translate-y-1 hover:border-ink hover:bg-surface"
          >
            <span className="grid h-11 w-11 place-items-center rounded-xl bg-ink text-canvas">
              <Plus size={20} />
            </span>
            <div className="text-sm font-bold text-ink">
              {repos.length === 0 ? "Connect your first repository" : "Connect another repository"}
            </div>
            <p className="max-w-[230px] text-xs text-ink-muted">
              Install or configure the Calibrate GitHub App to map another AI pipeline.
            </p>
          </Link>
        </div>
      )}
    </div>
  );
}
