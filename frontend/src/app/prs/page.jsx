"use client";

import { useCallback, useEffect, useState } from "react";
import { ExternalLink, GitMerge, GitPullRequest, RefreshCw, XCircle } from "lucide-react";
import { ErrorBanner } from "@/components/ui";
import { api } from "@/lib/api";

const MAX_ROUNDS = 5; // FR-6.3 convergence ceiling

const STATUS = {
  OPEN: { icon: GitPullRequest, cls: "text-signal-dark bg-teal-50 ring-teal-200", label: "Open" },
  MERGED: { icon: GitMerge, cls: "text-violet-700 bg-violet-50 ring-violet-200", label: "Merged" },
  CLOSED: { icon: XCircle, cls: "text-zinc-500 bg-zinc-100 ring-zinc-200", label: "Closed" },
};

export default function PullRequestsPage() {
  const [prs, setPrs] = useState(null);
  const [repoMap, setRepoMap] = useState({});
  const [error, setError] = useState(null);
  const [loading, setLoading] = useState(false);

  const load = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const [prList, repos] = await Promise.all([api.listPrs(), api.listRepos().catch(() => [])]);
      setPrs(prList);
      setRepoMap(Object.fromEntries(repos.map((r) => [r.id, r.full_name])));
    } catch (e) {
      setError(e.message);
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    load();
  }, [load]);

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <h1 className="text-2xl font-semibold tracking-tight text-ink">Pull Requests</h1>
          <p className="mt-1 text-sm text-zinc-500">
            Review comments trigger automated revisions up to a strict {MAX_ROUNDS}-round convergence ceiling.
          </p>
        </div>
        <button onClick={load} disabled={loading} className="btn-ghost text-xs">
          <RefreshCw size={13} className={loading ? "animate-spin" : ""} /> Refresh
        </button>
      </div>

      <ErrorBanner>{error}</ErrorBanner>

      {!prs && !error && <div className="sheet h-28 animate-pulse" />}

      {prs?.length === 0 && (
        <div className="sheet animate-fade-up p-12 text-center">
          <GitPullRequest size={20} className="mx-auto mb-2 text-zinc-300" />
          <div className="text-sm font-medium text-ink">No Calibrate PRs yet</div>
          <p className="mt-1 text-xs text-zinc-500">
            Accept findings in a repository's triage workbench and confirm PR creation.
          </p>
        </div>
      )}

      {prs?.length > 0 && (
        <div className="sheet animate-fade-up overflow-hidden">
          <div className="flex items-center justify-between border-b border-zinc-200/80 bg-zinc-50/70 px-5 py-2.5 text-xs font-medium text-zinc-500">
            <span>Pull Request</span>
            <span>Revision Convergence (max {MAX_ROUNDS})</span>
          </div>
          <ul className="divide-y divide-zinc-200/80">
            {prs.map((p) => {
              const s = STATUS[p.status] || STATUS.OPEN;
              const Icon = s.icon;
              const fullName = repoMap[p.repo_id];
              const ghUrl = fullName && p.pr_number ? `https://github.com/${fullName}/pull/${p.pr_number}` : null;
              return (
                <li key={p.id} className="flex flex-wrap items-center justify-between gap-4 px-5 py-4">
                  <div className="min-w-0">
                    <div className="flex items-center gap-2">
                      <span
                        className={`inline-flex items-center gap-1 rounded-md px-2 py-0.5 text-[11px] font-medium ring-1 ring-inset ${s.cls}`}
                      >
                        <Icon size={11} /> {s.label}
                      </span>
                      <span className="font-mono text-sm font-semibold text-ink">#{p.pr_number ?? "pending"}</span>
                      {fullName && <span className="text-xs text-zinc-500">{fullName}</span>}
                      {ghUrl && (
                        <a
                          href={ghUrl}
                          target="_blank"
                          rel="noreferrer"
                          className="inline-flex items-center gap-1 text-xs font-medium text-signal-dark hover:underline"
                        >
                          View on GitHub <ExternalLink size={11} />
                        </a>
                      )}
                    </div>
                    <div className="mt-1 truncate font-mono text-xs text-zinc-500">{p.branch_name}</div>
                  </div>

                  {/* 5-step convergence track */}
                  <div className="flex items-center gap-2">
                    <div className="flex items-center gap-1">
                      {Array.from({ length: MAX_ROUNDS }).map((_, i) => (
                        <span
                          key={i}
                          className={`grid h-5 w-5 place-items-center rounded-md font-mono text-[10px] ${
                            i < p.iteration_count
                              ? "bg-ink text-white"
                              : "border border-zinc-200 bg-zinc-50 text-zinc-400"
                          }`}
                        >
                          {i + 1}
                        </span>
                      ))}
                    </div>
                    <span className="font-mono text-xs tabular text-zinc-500">
                      {p.iteration_count}/{MAX_ROUNDS}
                    </span>
                  </div>
                </li>
              );
            })}
          </ul>
        </div>
      )}
    </div>
  );
}
