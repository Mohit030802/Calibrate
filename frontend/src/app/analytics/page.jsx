"use client";

import { useEffect, useState } from "react";
import { ArrowDownRight, ArrowUpRight } from "lucide-react";
import ImpactChart from "@/components/ImpactChart";
import { api } from "@/lib/api";

const SAMPLE = [
  { metric: "Health score", pre: 62, post: 84, better: "up", unit: "/100" },
  { metric: "Antipatterns", pre: 14, post: 4, better: "down", unit: "" },
  { metric: "Cost / 1k", pre: 4.2, post: 2.7, better: "down", unit: "$" },
  { metric: "Context packing", pre: 48, post: 74, better: "up", unit: "%" },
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
          <h1 className="text-2xl font-semibold tracking-tight text-ink">Impact Telemetry</h1>
          <p className="mt-1 text-sm text-zinc-500">
            {real
              ? "Measured automatically on target branch HEAD after PR merge."
              : "Preview metrics — real Pre/Post snapshots populate after your first merged Calibrate PR."}
          </p>
        </div>
        {repos.length > 0 && (
          <select
            value={repoId}
            onChange={(e) => setRepoId(e.target.value)}
            className="rounded-lg border border-zinc-200 bg-white px-3 py-2 text-sm text-ink outline-none focus:border-ink"
          >
            {repos.map((r) => (
              <option key={r.id} value={r.id}>
                {r.full_name}
              </option>
            ))}
          </select>
        )}
      </div>

      {/* Hairline delta strip */}
      <div className="sheet animate-fade-up grid divide-y divide-zinc-200 sm:grid-cols-2 sm:divide-x sm:divide-y-0 md:grid-cols-4">
        {data.map((d) => {
          const delta = +(d.post - d.pre).toFixed(2);
          const good = d.better === "up" ? delta >= 0 : delta <= 0;
          return (
            <div key={d.metric} className="px-5 py-4">
              <div className="text-xs text-zinc-500">{d.metric}</div>
              <div className="mt-1.5 flex items-baseline gap-2">
                <span className="font-mono text-xl font-semibold tabular text-ink">
                  {d.unit === "$" ? `$${d.post}` : `${d.post}${d.unit}`}
                </span>
                <span
                  className={`inline-flex items-center gap-0.5 rounded px-1.5 py-0.5 font-mono text-[11px] font-medium ${
                    good ? "bg-teal-50 text-signal-dark" : "bg-rose-50 text-rose-700"
                  }`}
                >
                  {delta >= 0 ? <ArrowUpRight size={11} /> : <ArrowDownRight size={11} />}
                  {Math.abs(delta)}
                </span>
              </div>
              <div className="mt-1 font-mono text-[11px] text-zinc-400">baseline {d.pre}</div>
            </div>
          );
        })}
      </div>

      <ImpactChart data={data} />
    </div>
  );
}
