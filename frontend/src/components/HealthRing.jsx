/** Circular 0-100 health gauge. */
export default function HealthRing({ score, size = 64 }) {
  const has = typeof score === "number";
  const r = (size - 8) / 2;
  const c = 2 * Math.PI * r;
  const pct = has ? Math.max(0, Math.min(100, score)) : 0;
  const color = !has ? "#475569" : pct >= 80 ? "#34d399" : pct >= 55 ? "#fbbf24" : "#f87171";
  return (
    <div className="relative shrink-0" style={{ width: size, height: size }}>
      <svg width={size} height={size} className="-rotate-90">
        <circle cx={size / 2} cy={size / 2} r={r} stroke="#1e293b" strokeWidth="6" fill="none" />
        <circle
          cx={size / 2}
          cy={size / 2}
          r={r}
          stroke={color}
          strokeWidth="6"
          fill="none"
          strokeLinecap="round"
          strokeDasharray={c}
          strokeDashoffset={c * (1 - pct / 100)}
          style={{ transition: "stroke-dashoffset .6s ease" }}
        />
      </svg>
      <span className="absolute inset-0 grid place-items-center text-sm font-semibold text-white">
        {has ? pct : "–"}
      </span>
    </div>
  );
}
