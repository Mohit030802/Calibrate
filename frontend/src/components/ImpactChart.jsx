"use client";

import {
  Bar,
  BarChart,
  CartesianGrid,
  Legend,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from "recharts";

export default function ImpactChart({ data = [], title = "Pre-merge vs. Post-merge" }) {
  return (
    <div className="sheet p-6">
      <div className="mb-4 flex items-center justify-between">
        <h3 className="text-sm font-semibold text-ink">{title}</h3>
        <span className="font-mono text-[11px] text-zinc-400">Baseline → Calibrated</span>
      </div>
      <div className="h-72">
        <ResponsiveContainer width="100%" height="100%">
          <BarChart data={data} barGap={6}>
            <CartesianGrid strokeDasharray="3 3" stroke="#E4E4E7" vertical={false} />
            <XAxis dataKey="metric" stroke="#71717A" fontSize={12} tickLine={false} axisLine={false} />
            <YAxis stroke="#71717A" fontSize={12} tickLine={false} axisLine={false} />
            <Tooltip
              cursor={{ fill: "#F4F4F5" }}
              contentStyle={{
                background: "#FFFFFF",
                border: "1px solid #E4E4E7",
                borderRadius: 8,
                fontSize: 12,
                boxShadow: "0 4px 12px rgba(0,0,0,0.06)",
              }}
            />
            <Legend wrapperStyle={{ fontSize: 12 }} />
            <Bar dataKey="pre" name="Pre-merge" fill="#A1A1AA" radius={[4, 4, 0, 0]} maxBarSize={36} />
            <Bar dataKey="post" name="Post-merge" fill="#0D9488" radius={[4, 4, 0, 0]} maxBarSize={36} />
          </BarChart>
        </ResponsiveContainer>
      </div>
    </div>
  );
}
