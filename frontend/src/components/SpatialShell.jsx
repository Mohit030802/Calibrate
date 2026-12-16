"use client";

import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import { useEffect, useState } from "react";
import {
  BarChart3,
  Command,
  GitPullRequest,
  Layers,
  Network,
  Plus,
  Search,
  ShieldCheck,
  SlidersHorizontal,
} from "lucide-react";
import { api } from "@/lib/api";

function CalibrateMark() {
  return (
    <svg width="22" height="22" viewBox="0 0 24 24" fill="none" aria-hidden="true">
      <rect x="2" y="2" width="20" height="20" rx="5" fill="#141413" />
      <path d="M6 12H18" stroke="#57534E" strokeWidth="1.3" strokeLinecap="round" />
      <path d="M8 9V15M16 9V15" stroke="#A8A29E" strokeWidth="1.3" strokeLinecap="round" />
      <path d="M12 6.5V17.5" stroke="#FF4D00" strokeWidth="1.8" strokeLinecap="round" />
      <circle cx="12" cy="12" r="2" fill="#FF4D00" />
    </svg>
  );
}

export default function SpatialShell({ children }) {
  const pathname = usePathname();
  const router = useRouter();
  const [repos, setRepos] = useState([]);
  const [cmdOpen, setCmdOpen] = useState(false);
  const [query, setQuery] = useState("");

  useEffect(() => {
    api.listRepos().then(setRepos).catch(() => {});
  }, [pathname]);

  useEffect(() => {
    function onKey(e) {
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === "k") {
        e.preventDefault();
        setCmdOpen((o) => !o);
      } else if (e.key === "Escape") {
        setCmdOpen(false);
      }
    }
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, []);

  const matchRepo = pathname.match(/^\/repos\/([^/]+)/);
  const activeRepoId = matchRepo ? matchRepo[1] : repos[0]?.id;

  const dockItems = [
    { href: "/", label: "Pipelines", icon: Layers, active: pathname === "/" },
    {
      href: activeRepoId ? `/repos/${activeRepoId}?view=canvas` : "/onboard",
      label: "Canvas",
      icon: Network,
      active: pathname.startsWith("/repos/") && !pathname.includes("queue"),
    },
    {
      href: activeRepoId ? `/repos/${activeRepoId}?view=queue` : "/onboard",
      label: "Diff Queue",
      icon: SlidersHorizontal,
      active: false,
    },
    { href: "/prs", label: "PR Studio", icon: GitPullRequest, active: pathname.startsWith("/prs") },
    { href: "/analytics", label: "Impact", icon: BarChart3, active: pathname.startsWith("/analytics") },
  ];

  const commands = [
    { label: "Pipelines Constellation", hint: "Overview", run: () => router.push("/") },
    ...repos.map((r) => ({
      label: `Open Canvas · ${r.full_name}`,
      hint: r.default_branch,
      run: () => router.push(`/repos/${r.id}`),
    })),
    { label: "In-App PR Review Studio", hint: "/prs", run: () => router.push("/prs") },
    { label: "Pre vs. Post Impact Telemetry", hint: "/analytics", run: () => router.push("/analytics") },
    { label: "Connect New Repository", hint: "/onboard", run: () => router.push("/onboard") },
  ].filter((c) => c.label.toLowerCase().includes(query.toLowerCase()));

  return (
    <div className="min-h-screen pb-28">
      {/* Persistent Floating Top HUD */}
      <header className="pointer-events-none sticky top-4 z-40 mx-auto flex max-w-7xl flex-wrap items-center justify-between gap-3 px-5">
        <div className="pointer-events-auto flex flex-wrap items-center gap-2">
          <Link href="/" className="hud-pill">
            <CalibrateMark />
            <span className="tracking-tight">Calibrate</span>
          </Link>

          {repos.length > 0 && (
            <div className="hud-pill py-1.5 font-mono text-xs font-medium">
              <select
                aria-label="Switch repository"
                value={activeRepoId || ""}
                onChange={(e) => e.target.value && router.push(`/repos/${e.target.value}`)}
                className="cursor-pointer bg-transparent font-mono text-xs font-semibold text-ink outline-none"
              >
                {repos.map((r) => (
                  <option key={r.id} value={r.id}>
                    {r.full_name} · {r.default_branch}
                  </option>
                ))}
              </select>
            </div>
          )}

          <span
            title="MCP allowlist active: merge_pull_request blocked, writes restricted to calibrate/opt-* branches."
            className="hud-pill hidden cursor-default font-mono text-[11px] font-medium text-signal md:inline-flex"
          >
            <span className="h-2 w-2 animate-pulse rounded-full bg-signal" />
            <ShieldCheck size={12} /> calibrate/opt-* guard
          </span>
        </div>

        <div className="pointer-events-auto flex items-center gap-2">
          <button type="button" onClick={() => setCmdOpen(true)} className="hud-pill text-xs font-medium text-ink-muted">
            <Search size={13} /> Jump <span className="kbd">Ctrl+K</span>
          </button>
          <Link
            href="/onboard"
            className="hud-pill border-ink bg-ink text-xs text-canvas hover:border-stone-800 hover:bg-stone-800"
          >
            <Plus size={13} /> Connect repo
          </Link>
        </div>
      </header>

      <main className="mx-auto mt-6 max-w-7xl px-5">{children}</main>

      {/* Persistent Floating Bottom Dock */}
      <nav
        aria-label="Workspace Dock"
        className="fixed bottom-5 left-1/2 z-50 flex -translate-x-1/2 items-center gap-1 rounded-full border border-white/10 bg-ink/95 p-1.5 text-canvas shadow-[0_16px_40px_rgba(20,20,19,0.32)] backdrop-blur-md"
      >
        {dockItems.map(({ href, label, icon: Icon, active }) => (
          <Link
            key={label}
            href={href}
            className={`inline-flex items-center gap-1.5 whitespace-nowrap rounded-full px-3.5 py-2 text-xs font-medium transition-all ${
              active ? "bg-flare font-semibold text-white" : "text-stone-400 hover:text-white"
            }`}
          >
            <Icon size={13} />
            <span className="hidden sm:inline">{label}</span>
          </Link>
        ))}
        <span className="mx-1 h-5 w-px bg-white/15" />
        <button
          type="button"
          onClick={() => setCmdOpen(true)}
          className="inline-flex items-center gap-1 rounded-full px-3 py-2 font-mono text-xs text-stone-400 transition hover:text-white"
          title="Command Palette (Ctrl+K)"
        >
          <Command size={13} />K
        </button>
      </nav>

      {/* Command Palette */}
      {cmdOpen && (
        <div
          className="fixed inset-0 z-50 grid place-items-start justify-center bg-ink/45 pt-[14vh] backdrop-blur-sm"
          onClick={() => setCmdOpen(false)}
        >
          <div
            className="sheet animate-fade-up w-[min(520px,92vw)] overflow-hidden shadow-2xl"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-center gap-2.5 border-b border-hairline px-4 py-3">
              <Search size={15} className="text-ink-subtle" />
              <input
                autoFocus
                value={query}
                onChange={(e) => setQuery(e.target.value)}
                placeholder="Jump to a repository, PR Studio, or action…"
                className="w-full bg-transparent text-sm text-ink outline-none placeholder:text-ink-subtle"
              />
              <span className="kbd">ESC</span>
            </div>
            <ul className="max-h-72 overflow-y-auto py-1">
              {commands.map((c) => (
                <li key={c.label}>
                  <button
                    type="button"
                    onClick={() => {
                      c.run();
                      setCmdOpen(false);
                      setQuery("");
                    }}
                    className="flex w-full items-center justify-between px-4 py-2.5 text-left text-sm text-ink transition hover:bg-canvas"
                  >
                    <span className="font-medium">{c.label}</span>
                    <span className="font-mono text-[11px] text-ink-subtle">{c.hint}</span>
                  </button>
                </li>
              ))}
              {commands.length === 0 && (
                <li className="px-4 py-6 text-center text-xs text-ink-subtle">No matching commands.</li>
              )}
            </ul>
          </div>
        </div>
      )}
    </div>
  );
}
