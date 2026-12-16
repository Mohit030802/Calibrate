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
  { n: "03", label: "Scope & launch" },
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
      <Link href="/" className="mb-4 inline-flex items-center gap-1.5 text-xs text-zinc-500 hover:text-ink">
        <ArrowLeft size={13} /> Back to pipelines
      </Link>

      <h1 className="text-2xl font-semibold tracking-tight text-ink">Connect a repository</h1>
      <p className="mt-1 text-sm text-zinc-500">
        Scoped permissions only (Contents, PRs, Issues R/W; Metadata R). Calibrate never pushes to default branches.
      </p>

      {/* Stepper */}
      <ol className="my-6 grid grid-cols-3 gap-2">
        {STEPS.map((s, i) => {
          const done = i < step;
          const active = i === step;
          return (
            <li
              key={s.n}
              className={`flex items-center gap-2 rounded-lg border px-3 py-2 text-xs transition-colors ${
                active
                  ? "border-ink bg-white font-medium text-ink"
                  : done
                    ? "border-teal-200 bg-teal-50/50 text-signal-dark"
                    : "border-zinc-200 bg-zinc-50/60 text-zinc-400"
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
          <div className="mb-3 flex items-center gap-2.5">
            <span className="grid h-8 w-8 place-items-center rounded-lg bg-ink text-white">
              <Github size={16} />
            </span>
            <div>
              <div className="text-sm font-semibold text-ink">Install the Calibrate GitHub App</div>
              <div className="text-xs text-zinc-500">Select the account and repositories you want to audit.</div>
            </div>
          </div>

          <div className="mt-5 flex flex-wrap items-center gap-3">
            {installUrl ? (
              <a href={installUrl} target="_blank" rel="noreferrer" className="btn-primary">
                Open GitHub App installer <ExternalLink size={14} />
              </a>
            ) : (
              <span className="rounded-lg border border-amber-200 bg-amber-50 px-3 py-2 text-xs text-amber-800">
                Set <code className="font-mono font-medium">GITHUB_APP_SLUG</code> in <code className="font-mono">.env</code> and restart the API to enable the install button.
              </span>
            )}
            <button onClick={loadInstallations} className="btn-ghost" disabled={loading}>
              {loading ? <Loader2 size={14} className="animate-spin" /> : <RefreshCw size={14} />} Refresh installations
            </button>
          </div>
        </div>
      )}

      {step === 1 && (
        <div className="sheet animate-fade-up p-6">
          {installations.length > 1 && (
            <select
              className="mb-4 w-full rounded-lg border border-zinc-200 bg-white px-3 py-2 text-sm outline-none focus:border-ink"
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

          <div className="mb-3 flex flex-wrap items-center justify-between gap-2 rounded-lg border border-zinc-200 bg-zinc-50/80 px-3.5 py-2.5 text-xs">
            <span className="text-zinc-600">Missing a repository? Grant Calibrate access on GitHub, then refresh.</span>
            <div className="flex items-center gap-2">
              {installation && (
                <a
                  href={installation.html_url || `https://github.com/settings/installations/${installation.id}`}
                  target="_blank"
                  rel="noreferrer"
                  className="inline-flex items-center gap-1 font-medium text-signal-dark hover:underline"
                >
                  Configure on GitHub <ExternalLink size={12} />
                </a>
              )}
              <button
                type="button"
                disabled={loading || !installation}
                onClick={() => loadRepos(installation.id, true)}
                className="btn-ghost px-2 py-1 text-xs"
              >
                <RefreshCw size={12} className={loading ? "animate-spin" : ""} /> Refresh
              </button>
            </div>
          </div>

          <div className="relative mb-3">
            <Search size={14} className="absolute left-3 top-2.5 text-zinc-400" />
            <input
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder="Filter repositories…"
              className="w-full rounded-lg border border-zinc-200 bg-zinc-50/70 py-2 pl-9 pr-3 text-sm outline-none transition focus:border-ink focus:bg-white"
            />
          </div>

          <ul className="max-h-72 divide-y divide-zinc-100 overflow-y-auto rounded-lg border border-zinc-200">
            {filtered.map((r) => (
              <li key={r.id}>
                <label
                  className={`flex cursor-pointer items-center gap-3 px-3.5 py-2.5 transition-colors hover:bg-zinc-50 ${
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
                    className="h-4 w-4 rounded border-zinc-300 accent-teal-600"
                  />
                  <div className="min-w-0 flex-1">
                    <div className="flex items-center gap-1.5 text-sm font-medium text-ink">
                      {r.full_name}
                      {r.private && <Lock size={11} className="text-zinc-400" />}
                    </div>
                    {r.description && <div className="truncate text-xs text-zinc-500">{r.description}</div>}
                  </div>
                  {r.language && <span className="font-mono text-[11px] text-zinc-400">{r.language}</span>}
                  {r.connected && <span className="font-mono text-[11px] text-signal-dark">connected</span>}
                </label>
              </li>
            ))}
            {filtered.length === 0 && (
              <li className="p-6 text-center text-sm text-zinc-400">No matching repositories.</li>
            )}
          </ul>

          <div className="mt-4 flex justify-between">
            <button className="btn-ghost" onClick={() => setStep(0)}>
              Back
            </button>
            <button className="btn-primary" disabled={!chosen.length} onClick={() => setStep(2)}>
              Continue ({chosen.length})
            </button>
          </div>
        </div>
      )}

      {step === 2 && (
        <div className="sheet animate-fade-up p-6">
          <p className="mb-4 text-sm text-zinc-500">
            Target glob patterns for{" "}
            <span className="font-mono text-xs text-ink">{chosen.map((r) => r.full_name).join(", ")}</span>.
          </p>

          <div className="grid gap-5 md:grid-cols-2">
            <div>
              <label className="mb-1.5 block text-xs font-medium text-ink">Include paths (optional)</label>
              <div className="mb-2 flex flex-wrap gap-1.5">
                {INCLUDE_PRESETS.map((p) => {
                  const on = split(include).includes(p);
                  return (
                    <button
                      type="button"
                      key={p}
                      onClick={() => togglePreset(include, setInclude, p)}
                      className={`rounded-md border px-2 py-0.5 font-mono text-[11px] transition ${
                        on ? "border-signal bg-teal-50 text-signal-dark" : "border-zinc-200 text-zinc-500 hover:border-zinc-300"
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
                className="w-full rounded-lg border border-zinc-200 bg-zinc-50/70 p-2.5 font-mono text-xs outline-none focus:border-ink focus:bg-white"
              />
            </div>

            <div>
              <label className="mb-1.5 block text-xs font-medium text-ink">Exclude paths</label>
              <div className="mb-2 flex flex-wrap gap-1.5">
                {EXCLUDE_PRESETS.map((p) => {
                  const on = split(exclude).includes(p);
                  return (
                    <button
                      type="button"
                      key={p}
                      onClick={() => togglePreset(exclude, setExclude, p)}
                      className={`rounded-md border px-2 py-0.5 font-mono text-[11px] transition ${
                        on ? "border-ink bg-zinc-100 text-ink" : "border-zinc-200 text-zinc-500 hover:border-zinc-300"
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
                className="w-full rounded-lg border border-zinc-200 bg-zinc-50/70 p-2.5 font-mono text-xs outline-none focus:border-ink focus:bg-white"
              />
            </div>
          </div>

          <div className="mt-6 flex justify-between border-t border-zinc-100 pt-4">
            <button className="btn-ghost" onClick={() => setStep(1)}>
              Back
            </button>
            <button className="btn-signal" disabled={busy} onClick={() => connect(chosen, installation.id)}>
              {busy && <Loader2 size={14} className="animate-spin" />} Connect & run baseline audit
            </button>
          </div>
        </div>
      )}

      {/* Manual fallback */}
      <div className="mt-6">
        <button
          type="button"
          className="text-xs text-zinc-400 underline decoration-zinc-300 underline-offset-2 hover:text-ink"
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
                className="rounded-lg border border-zinc-200 bg-zinc-50/70 px-3 py-2 text-sm outline-none focus:border-ink focus:bg-white"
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
