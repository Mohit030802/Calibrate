"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useCallback, useEffect, useMemo, useState } from "react";
import { ArrowLeft, Check, ExternalLink, Github, Loader2, Lock, RefreshCw, Search } from "lucide-react";
import { ErrorBanner } from "@/components/ui";
import { api } from "@/lib/api";

const STEPS = [
  { n: "01", label: "Install GitHub App" },
  { n: "02", label: "Select repositories" },
  { n: "03", label: "Scope & baseline" },
];

const INCLUDE_PRESETS = ["src/ai/**", "agents/**", "prompts/**", "rag/**"];
const EXCLUDE_PRESETS = ["tests/**", "node_modules/**", "docs/**", "migrations/**"];

export default function OnboardPage() {
  const router = useRouter();
  const [step, setStep] = useState(0);
  const [installUrl, setInstallUrl] = useState(null);
  const [installations, setInstallations] = useState([]);
  const [installation, setInstallation] = useState(null);
  const [repos, setRepos] = useState([]);
  const [selected, setSelected] = useState({});
  const [query, setQuery] = useState("");
  const [include, setInclude] = useState("");
  const [exclude, setExclude] = useState("tests/**");
  const [loading, setLoading] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState(null);
  const [manual, setManual] = useState(false);
  const [form, setForm] = useState({ github_repo_id: "", installation_id: "", full_name: "", default_branch: "main" });

  const loadInstallations = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const [u, list] = await Promise.all([api.getInstallUrl(), api.listInstallations()]);
      setInstallUrl(u.url);
      setInstallations(list);
      if (list.length) {
        setInstallation((cur) => cur ?? list[0]);
        setStep((s) => (s === 0 ? 1 : s));
      }
    } catch (e) {
      setError(e.message);
      setInstallUrl((await api.getInstallUrl().catch(() => null))?.url ?? null);
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    loadInstallations();
  }, [loadInstallations]);

  const loadRepos = useCallback(async (instId, refresh = false) => {
    setLoading(true);
    setError(null);
    try {
      const list = await api.listInstallationRepos(instId, refresh);
      setRepos(list);
    } catch (e) {
      setError(e.message);
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    if (!installation) return;
    setRepos([]);
    setSelected({});
    loadRepos(installation.id, false);
  }, [installation, loadRepos]);

  const filtered = useMemo(
    () => repos.filter((r) => r.full_name.toLowerCase().includes(query.toLowerCase())),
    [repos, query]
  );
  const chosen = Object.values(selected);
  const split = (s) => s.split(/[\n,]/).map((x) => x.trim()).filter(Boolean);

  function togglePreset(current, setter, pattern) {
    const items = split(current);
    const next = items.includes(pattern) ? items.filter((x) => x !== pattern) : [...items, pattern];
    setter(next.join("\n"));
  }

  async function connect(items, instId) {
    setBusy(true);
    setError(null);
    try {
      const scan_paths = { include: split(include), exclude: split(exclude) };
      const created = [];
      for (const r of items) {
        created.push(
          await api.connectRepo({
            github_repo_id: r.id,
            installation_id: instId,
            full_name: r.full_name,
            default_branch: r.default_branch,
            scan_paths,
          })
        );
      }
      if (created[0]) await api.triggerAudit(created[0].id).catch(() => {});
      router.push(created.length === 1 ? `/repos/${created[0].id}` : "/");
    } catch (e) {
      setError(e.message);
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="mx-auto max-w-2xl">
      <Link href="/" className="mb-3 inline-flex items-center gap-1.5 text-xs font-medium text-ink-muted hover:text-ink">
        <ArrowLeft size={13} /> Back to pipelines
      </Link>

      <div className="font-mono text-[11px] font-semibold uppercase tracking-wider text-flare">
        Zero-Side-Effect Onboarding
      </div>
      <h1 className="mt-0.5 text-3xl font-bold tracking-tight text-ink">Connect a repository</h1>

      <ol className="my-5 grid grid-cols-3 gap-2">
        {STEPS.map((s, i) => {
          const done = i < step;
          const active = i === step;
          return (
            <li
              key={s.n}
              className={`flex items-center gap-2 rounded-xl border px-3 py-2.5 text-xs transition-colors ${
                active
                  ? "border-ink bg-white font-semibold text-ink shadow-sm"
                  : done
                    ? "border-teal-200 bg-teal-50/80 text-signal"
                    : "border-hairline bg-white/60 text-ink-subtle"
              }`}
            >
              <span className="font-mono text-[11px]">{done ? <Check size={12} /> : s.n}</span>
              <span className="truncate">{s.label}</span>
            </li>
          );
        })}
      </ol>

      <ErrorBanner>{error}</ErrorBanner>

      {step === 0 && (
        <div className="sheet animate-fade-up p-6">
          <div className="mb-3 flex items-center gap-3">
            <span className="grid h-9 w-9 place-items-center rounded-xl bg-ink text-white">
              <Github size={17} />
            </span>
            <div>
              <div className="text-sm font-bold text-ink">Install the Calibrate GitHub App</div>
              <div className="text-xs text-ink-muted">Grant access to the repositories you want to audit.</div>
            </div>
          </div>
          <div className="mt-5 flex flex-wrap items-center gap-3">
            {installUrl ? (
              <a href={installUrl} target="_blank" rel="noreferrer" className="btn-flare">
                Open GitHub App installer <ExternalLink size={14} />
              </a>
            ) : (
              <span className="rounded-xl border border-amber-200 bg-amber-50 px-3 py-2 text-xs text-amber-800">
                Set <code className="font-mono font-semibold">GITHUB_APP_SLUG</code> in <code className="font-mono">.env</code> and restart the API.
              </span>
            )}
            <button onClick={loadInstallations} className="btn-ghost" disabled={loading}>
              {loading ? <Loader2 size={14} className="animate-spin" /> : <RefreshCw size={14} />} Refresh installations
            </button>
          </div>
        </div>
      )}

      {step === 1 && (
        <div className="sheet animate-fade-up space-y-3 p-6">
          {installations.length > 1 && (
            <select
              className="w-full rounded-xl border border-hairline bg-white px-3 py-2 text-sm outline-none focus:border-ink"
              value={installation?.id}
              onChange={(e) => setInstallation(installations.find((i) => i.id === Number(e.target.value)))}
            >
              {installations.map((i) => (
                <option key={i.id} value={i.id}>
                  {i.account} ({i.account_type})
                </option>
              ))}
            </select>
          )}

          <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl bg-canvas px-3.5 py-2.5 text-xs">
            <span className="text-ink-muted">Missing a repository? Grant access on GitHub, then refresh.</span>
            <div className="flex items-center gap-2">
              {installation && (
                <a
                  href={installation.html_url || `https://github.com/settings/installations/${installation.id}`}
                  target="_blank"
                  rel="noreferrer"
                  className="inline-flex items-center gap-1 font-semibold text-signal hover:underline"
                >
                  Configure on GitHub <ExternalLink size={12} />
                </a>
              )}
              <button
                type="button"
                disabled={loading || !installation}
                onClick={() => loadRepos(installation.id, true)}
                className="btn-ghost px-2.5 py-1 text-[11px]"
              >
                <RefreshCw size={11} className={loading ? "animate-spin" : ""} /> Refresh
              </button>
            </div>
          </div>

          <div className="relative">
            <Search size={14} className="absolute left-3 top-2.5 text-ink-subtle" />
            <input
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder="Filter repositories…"
              className="w-full rounded-xl border border-hairline bg-canvas/60 py-2 pl-9 pr-3 text-sm outline-none focus:border-ink focus:bg-white"
            />
          </div>

          <ul className="max-h-72 divide-y divide-hairline overflow-y-auto rounded-xl border border-hairline">
            {filtered.map((r) => (
              <li key={r.id}>
                <label
                  className={`flex cursor-pointer items-center gap-3 px-3.5 py-2.5 transition hover:bg-canvas/70 ${
                    r.connected ? "cursor-default opacity-50" : ""
                  }`}
                >
                  <input
                    type="checkbox"
                    disabled={r.connected}
                    checked={!!selected[r.id]}
                    onChange={(e) =>
                      setSelected((s) => {
                        const n = { ...s };
                        if (e.target.checked) n[r.id] = r;
                        else delete n[r.id];
                        return n;
                      })
                    }
                    className="h-4 w-4 accent-[#FF4D00]"
                  />
                  <div className="min-w-0 flex-1">
                    <div className="flex items-center gap-1.5 text-sm font-semibold text-ink">
                      {r.full_name}
                      {r.private && <Lock size={11} className="text-ink-subtle" />}
                    </div>
                    {r.description && <div className="truncate text-xs text-ink-muted">{r.description}</div>}
                  </div>
                  {r.language && <span className="font-mono text-[11px] text-ink-subtle">{r.language}</span>}
                  {r.connected && <span className="rounded-full bg-signal-soft px-2 py-0.5 font-mono text-[10px] font-semibold text-signal">connected</span>}
                </label>
              </li>
            ))}
            {filtered.length === 0 && <li className="p-6 text-center text-sm text-ink-subtle">No matching repositories.</li>}
          </ul>

          <div className="flex justify-between pt-2">
            <button className="btn-ghost" onClick={() => setStep(0)}>
              Back
            </button>
            <button className="btn-flare" disabled={!chosen.length} onClick={() => setStep(2)}>
              Continue ({chosen.length})
            </button>
          </div>
        </div>
      )}

      {step === 2 && (
        <div className="sheet animate-fade-up p-6">
          <p className="mb-4 text-sm text-ink-muted">
            Target glob patterns for{" "}
            <span className="font-mono text-xs font-semibold text-ink">{chosen.map((r) => r.full_name).join(", ")}</span>.
          </p>
          <div className="grid gap-5 md:grid-cols-2">
            <div>
              <label className="mb-1.5 block text-xs font-semibold text-ink">Include paths (optional)</label>
              <div className="mb-2 flex flex-wrap gap-1.5">
                {INCLUDE_PRESETS.map((p) => {
                  const on = split(include).includes(p);
                  return (
                    <button
                      type="button"
                      key={p}
                      onClick={() => togglePreset(include, setInclude, p)}
                      className={`rounded-full border px-2.5 py-0.5 font-mono text-[11px] transition ${
                        on ? "border-signal bg-signal-soft text-signal" : "border-hairline text-ink-muted hover:border-ink"
                      }`}
                    >
                      + {p}
                    </button>
                  );
                })}
              </div>
              <textarea
                rows={3}
                value={include}
                onChange={(e) => setInclude(e.target.value)}
                placeholder="Leave blank to scan entire repo"
                className="w-full rounded-xl border border-hairline bg-canvas/60 p-2.5 font-mono text-xs outline-none focus:border-ink focus:bg-white"
              />
            </div>
            <div>
              <label className="mb-1.5 block text-xs font-semibold text-ink">Exclude paths</label>
              <div className="mb-2 flex flex-wrap gap-1.5">
                {EXCLUDE_PRESETS.map((p) => {
                  const on = split(exclude).includes(p);
                  return (
                    <button
                      type="button"
                      key={p}
                      onClick={() => togglePreset(exclude, setExclude, p)}
                      className={`rounded-full border px-2.5 py-0.5 font-mono text-[11px] transition ${
                        on ? "border-ink bg-ink text-white" : "border-hairline text-ink-muted hover:border-ink"
                      }`}
                    >
                      − {p}
                    </button>
                  );
                })}
              </div>
              <textarea
                rows={3}
                value={exclude}
                onChange={(e) => setExclude(e.target.value)}
                className="w-full rounded-xl border border-hairline bg-canvas/60 p-2.5 font-mono text-xs outline-none focus:border-ink focus:bg-white"
              />
            </div>
          </div>
          <div className="mt-6 flex justify-between border-t border-hairline pt-4">
            <button className="btn-ghost" onClick={() => setStep(1)}>
              Back
            </button>
            <button className="btn-flare" disabled={busy} onClick={() => connect(chosen, installation.id)}>
              {busy && <Loader2 size={14} className="animate-spin" />} Connect & map topology
            </button>
          </div>
        </div>
      )}

      <div className="mt-5">
        <button
          type="button"
          className="text-xs text-ink-muted underline decoration-hairline-strong underline-offset-2 hover:text-ink"
          onClick={() => setManual((m) => !m)}
        >
          {manual ? "Hide manual connection" : "Manual fallback: connect by GitHub IDs"}
        </button>
        {manual && (
          <div className="sheet animate-fade-up mt-3 grid gap-3 p-4 sm:grid-cols-2">
            {[
              ["full_name", "owner/repo"],
              ["github_repo_id", "GitHub repo ID (number)"],
              ["installation_id", "Installation ID (number)"],
              ["default_branch", "Default branch"],
            ].map(([k, label]) => (
              <input
                key={k}
                placeholder={label}
                value={form[k]}
                onChange={(e) => setForm({ ...form, [k]: e.target.value })}
                className="rounded-xl border border-hairline bg-canvas/60 px-3 py-2 text-sm outline-none focus:border-ink focus:bg-white"
              />
            ))}
            <button
              className="btn-primary sm:col-span-2"
              disabled={busy || !form.full_name || !form.github_repo_id || !form.installation_id}
              onClick={() =>
                connect(
                  [{ id: Number(form.github_repo_id), full_name: form.full_name, default_branch: form.default_branch || "main" }],
                  Number(form.installation_id)
                )
              }
            >
              Connect manually
            </button>
          </div>
        )}
      </div>
    </div>
  );
}
