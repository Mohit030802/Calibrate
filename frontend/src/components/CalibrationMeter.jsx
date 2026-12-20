"use client";

import { useEffect, useState } from "react";

/**
 * Precision horizontal vernier meter for Pipeline Health Score (0-100).
 * Animates smoothly from 0 to `score` on mount.
 */
export default function CalibrationMeter({ score, compact = false }) {
  const has = typeof score === "number";
  const target = has ? Math.max(0, Math.min(100, score)) : 0;
  const [val, setVal] = useState(0);

  useEffect(() => {
    const id = requestAnimationFrame(() => setVal(target));
    return () => cancelAnimationFrame(id);
  }, [target]);

  const tone = !has
    ? { bar: "bg-zinc-300", text: "text-zinc-400", label: "Uncalibrated" }
    : target >= 80
      ? { bar: "bg-signal", text: "text-signal-dark", label: "Calibrated" }
      : target >= 55
        ? { bar: "bg-amber-500", text: "text-amber-700", label: "Drift detected" }
        : { bar: "bg-rose-500", text: "text-rose-700", label: "Needs tuning" };

  return (
    <div className={compact ? "w-36" : "w-48"}>
      <div className="mb-1 flex items-baseline justify-between">
        <span className={`font-mono text-xs font-semibold tabular ${tone.text}`}>
          {has ? `${target}/100` : "—/100"}
        </span>
        <span className="text-[11px] text-zinc-400">{tone.label}</span>
      </div>

      {/* Vernier track with tick marks */}
      <div className="relative h-2 overflow-hidden rounded-full bg-canvas ring-1 ring-inset ring-hairline">
        <div
          className={`h-full rounded-full transition-all duration-700 ease-out ${tone.bar}`}
          style={{ width: `${val}%` }}
        />
        <div className="pointer-events-none absolute inset-0 flex justify-between px-[20%]">
          <span className="h-full w-px bg-surface/70" />
          <span className="h-full w-px bg-surface/70" />
          <span className="h-full w-px bg-surface/70" />
        </div>
      </div>
    </div>
  );
}
