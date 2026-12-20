"use client";

import { useEffect, useState } from "react";
import { ArrowDownRight, ArrowUpRight, FolderGit2 } from "lucide-react";
import Dropdown from "@/components/Dropdown";
import ImpactChart from "@/components/ImpactChart";
import { api } from "@/lib/api";

const SAMPLE = [
  { metric: "Health score", pre: 34, post: 82, better: "up", unit: "/100" },
  { metric: "Antipatterns", pre: 11, post: 2, better: "down", unit: "" },
  { metric: "Cost / 1k", pre: 4.2, post: 2.1, better: "down", unit: "$" },
  { metric: "Context packing", pre: 48, post: 76, better: "up", unit: "%" },
];

export default function AnalyticsPage() {
  const [repos, setRepos] = useState([]);
  const [repoId, setRepoId] = useState("");
  const [snapshots, setSnapshots] = useState([]);

  useEffect(() => {
    api
      .listRepos()
      .then((r) => {
        setRepos(r);
        if (r[0]) setRepoId(r[0].id);
      })
      .catch(() => {});
  }, []);

  useEffect(() => {
    if (repoId) api.listImpact(repoId).then(setSnapshots).catch(() => setSnapshots([]));
  }, [repoId]);

  const real = snapshots.length > 0;
  const latest = snapshots[snapshots.length - 1];
  const data = real
    ? [
        { metric: "Health Δ", pre: 0, post: latest.delta_health_score, better: "up", unit: "" },
        { metric: "Cost/1k Δ", pre: 0, post: latest.delta_cost_per_k, better: "down", unit: "$" },
        { metric: "Latency Δ", pre: 0, post: latest.delta_latency_ms, better: "down", unit: "ms" },
      ]
    : SAMPLE;

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <div className="font-mono text-[11px] font-semibold uppercase tracking-wider text-signal">
            Post-Merge Telemetry
          </div>
          <h1 className="mt-0.5 text-3xl font-bold tracking-tight text-ink">Pre vs. Post-Merge Impact</h1>
          <p className="mt-1 text-sm text-ink-muted">
            {real
              ? "Measured automatically on target branch HEAD after PR merge."
              : "Preview metrics — real Pre/Post snapshots populate automatically when you merge a Calibrate PR."}
          </p>
        </div>

        {repos.length > 0 && (
          <Dropdown
            ariaLabel="Select repository for impact telemetry"
            value={repoId}
            onChange={setRepoId}
            align="right"
            icon={FolderGit2}
            searchPlaceholder="Filter repositories…"
            options={repos.map((r) => ({
              value: r.id,
              label: r.full_name,
              badge: r.default_branch,
              icon: FolderGit2,
            }))}
          />
        )}
      </div>

      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
        {data.map((d) => {
          const delta = +(d.post - d.pre).toFixed(2);
          const good = d.better === "up" ? delta >= 0 : delta <= 0;
          return (
            <div key={d.metric} className="sheet animate-fade-up p-5">
              <div className="text-xs text-ink-muted">{d.metric}</div>
              <div className="mt-2 flex items-baseline gap-2">
                <span className="font-mono text-2xl font-bold tabular text-ink">
                  {d.unit === "$" ? `$${d.post}` : `${d.post}${d.unit}`}
                </span>
                <span
                  className={`inline-flex items-center gap-0.5 rounded-full px-2 py-0.5 font-mono text-[11px] font-semibold ${
                    good ? "bg-signal-soft text-signal" : "bg-red-100 text-red-700 dark:bg-red-950/70 dark:text-red-300"
                  }`}
                >
                  {delta >= 0 ? <ArrowUpRight size={11} /> : <ArrowDownRight size={11} />}
                  {Math.abs(delta)}
                </span>
              </div>
              <div className="mt-1 font-mono text-[11px] text-ink-subtle">baseline {d.pre}</div>
            </div>
          );
        })}
      </div>

      <ImpactChart data={data} />
    </div>
  );
}
