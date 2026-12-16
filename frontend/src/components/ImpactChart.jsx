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
        <h3 className="text-sm font-bold text-ink">{title}</h3>
        <span className="font-mono text-[11px] text-ink-muted">Baseline → Calibrated</span>
      </div>
      <div className="h-72">
        <ResponsiveContainer width="100%" height="100%">
          <BarChart data={data} barGap={6}>
            <CartesianGrid strokeDasharray="3 3" stroke="#E2DED6" vertical={false} />
            <XAxis dataKey="metric" stroke="#57534E" fontSize={12} tickLine={false} axisLine={false} />
            <YAxis stroke="#57534E" fontSize={12} tickLine={false} axisLine={false} />
            <Tooltip
              cursor={{ fill: "#F4F2EE" }}
              contentStyle={{
                background: "#FFFFFF",
                border: "1px solid #E2DED6",
                borderRadius: 12,
                fontSize: 12,
                boxShadow: "0 8px 24px rgba(20,20,19,0.08)",
              }}
            />
            <Legend wrapperStyle={{ fontSize: 12 }} />
            <Bar dataKey="pre" name="Pre-merge" fill="#A8A29E" radius={[6, 6, 0, 0]} maxBarSize={38} />
            <Bar dataKey="post" name="Post-merge" fill="#0F766E" radius={[6, 6, 0, 0]} maxBarSize={38} />
          </BarChart>
        </ResponsiveContainer>
      </div>
    </div>
  );
}
