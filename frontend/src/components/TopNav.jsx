"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { BarChart3, GitPullRequest, Layers, Plus, ShieldCheck } from "lucide-react";

const NAV = [
  { href: "/", label: "Pipelines", icon: Layers },
  { href: "/prs", label: "Pull Requests", icon: GitPullRequest },
  { href: "/analytics", label: "Impact", icon: BarChart3 },
];

function CalibrateMark() {
  return (
    <svg width="24" height="24" viewBox="0 0 24 24" fill="none" aria-hidden="true">
      <rect x="2" y="2" width="20" height="20" rx="5" fill="#111113" />
      <path d="M6 12H18" stroke="#52525B" strokeWidth="1.25" strokeLinecap="round" />
      <path d="M8 9V15M16 9V15" stroke="#A1A1AA" strokeWidth="1.25" strokeLinecap="round" />
      <path d="M12 6.5V17.5" stroke="#14B8A6" strokeWidth="1.75" strokeLinecap="round" />
      <circle cx="12" cy="12" r="2" fill="#14B8A6" />
    </svg>
  );
}

export default function TopNav() {
  const pathname = usePathname();
  return (
    <header className="sticky top-0 z-30 border-b border-zinc-200/90 bg-white/85 backdrop-blur-md">
      <div className="mx-auto flex h-14 max-w-6xl items-center justify-between gap-4 px-6">
        <div className="flex items-center gap-7">
          <Link href="/" className="group flex items-center gap-2.5">
            <span className="transition-transform duration-200 group-hover:scale-105">
              <CalibrateMark />
            </span>
            <span className="text-[15px] font-semibold tracking-tight text-ink">Calibrate</span>
          </Link>

          <nav className="flex items-center gap-1" aria-label="Primary">
            {NAV.map(({ href, label, icon: Icon }) => {
              const active = href === "/" ? pathname === "/" || pathname.startsWith("/repos") : pathname.startsWith(href);
              return (
                <Link
                  key={href}
                  href={href}
                  className={`relative flex items-center gap-1.5 rounded-lg px-3 py-1.5 text-sm transition-colors ${
                    active ? "bg-zinc-100 font-medium text-ink" : "text-zinc-500 hover:bg-zinc-50 hover:text-ink"
                  }`}
                >
                  <Icon size={14} className={active ? "text-signal" : "text-zinc-400"} />
                  {label}
                </Link>
              );
            })}
          </nav>
        </div>

        <div className="flex items-center gap-3">
          <span
            title="MCP allowlist active: merge_pull_request blocked, writes restricted to calibrate/opt-* branches."
            className="hidden items-center gap-1.5 rounded-full border border-zinc-200 bg-zinc-50 px-2.5 py-1 font-mono text-[11px] text-zinc-600 md:inline-flex"
          >
            <ShieldCheck size={12} className="text-signal" />
            calibrate/opt-* only
          </span>
          <Link href="/onboard" className="btn-primary py-1.5 text-xs">
            <Plus size={14} /> Connect repo
          </Link>
        </div>
      </div>
    </header>
  );
}
