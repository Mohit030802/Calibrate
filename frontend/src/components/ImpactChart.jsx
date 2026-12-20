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
import { useTheme } from "@/components/ThemeProvider";

export default function ImpactChart({ data = [], title = "Pre-merge vs. Post-merge" }) {
  const { theme } = useTheme();
  const isDark = theme === "dark";

  return (
    <div className="sheet p-6">
      <div className="mb-4 flex items-center justify-between">
        <h3 className="text-sm font-bold text-ink">{title}</h3>
        <span className="font-mono text-[11px] text-ink-muted">Baseline → Calibrated</span>
      </div>
      <div className="h-72">
        <ResponsiveContainer width="100%" height="100%">
          <BarChart data={data} barGap={6}>
            <CartesianGrid strokeDasharray="3 3" stroke={isDark ? "#2B2926" : "#E2DED6"} vertical={false} />
            <XAxis dataKey="metric" stroke={isDark ? "#A8A29E" : "#57534E"} fontSize={12} tickLine={false} axisLine={false} />
            <YAxis stroke={isDark ? "#A8A29E" : "#57534E"} fontSize={12} tickLine={false} axisLine={false} />
            <Tooltip
              cursor={{ fill: isDark ? "#1F1E1C" : "#F4F2EE" }}
              contentStyle={{
                background: isDark ? "#181816" : "#FFFFFF",
                border: `1px solid ${isDark ? "#2B2926" : "#E2DED6"}`,
                color: isDark ? "#F5F3EF" : "#141413",
                borderRadius: 12,
                fontSize: 12,
                boxShadow: isDark ? "0 12px 32px rgba(0,0,0,0.5)" : "0 8px 24px rgba(20,20,19,0.08)",
              }}
            />
            <Legend wrapperStyle={{ fontSize: 12, color: isDark ? "#A8A29E" : "#57534E" }} />
            <Bar dataKey="pre" name="Pre-merge" fill={isDark ? "#57534E" : "#A8A29E"} radius={[6, 6, 0, 0]} maxBarSize={38} />
            <Bar dataKey="post" name="Post-merge" fill={isDark ? "#2DD4BF" : "#0F766E"} radius={[6, 6, 0, 0]} maxBarSize={38} />
          </BarChart>
        </ResponsiveContainer>
      </div>
    </div>
  );
}
