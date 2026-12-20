"use client";

import dynamic from "next/dynamic";
import { useSearchParams } from "next/navigation";
import { Suspense, useCallback, useEffect, useMemo, useState } from "react";
import {
  Columns2,
  ExternalLink,
  FolderGit2,
  GitMerge,
  GitPullRequest,
  Layers,
  Loader2,
  RefreshCw,
  Rows2,
  Send,
  WrapText,
  XCircle,
} from "lucide-react";
import Dropdown from "@/components/Dropdown";
import { ErrorBanner } from "@/components/ui";
import { api } from "@/lib/api";
import { languageFor, parseUnifiedDiff } from "@/lib/diff";

const DiffEditor = dynamic(() => import("@monaco-editor/react").then((m) => m.DiffEditor), {
  ssr: false,
  loading: () => <div className="grid h-full place-items-center font-mono text-xs text-stone-400">Loading PR diff…</div>,
});

const MAX_ROUNDS = 5;

const STATUS_STYLE = {
  OPEN: { icon: GitPullRequest, cls: "bg-signal-soft text-signal", label: "Open" },
  MERGED: { icon: GitMerge, cls: "bg-violet-100 text-violet-800 dark:bg-violet-950/70 dark:text-violet-300", label: "Merged" },
  CLOSED: { icon: XCircle, cls: "bg-canvas text-ink-muted", label: "Closed" },
};

function PRStudioInner() {
  const searchParams = useSearchParams();
  const requestedId = searchParams.get("id");

  const [prs, setPrs] = useState(null);
  const [repos, setRepos] = useState([]);
  const [repoFilter, setRepoFilter] = useState("ALL");
  const [selectedId, setSelectedId] = useState(requestedId);
  const [detail, setDetail] = useState(null);
  const [fileIdx, setFileIdx] = useState(0);
  const [sideBySide, setSideBySide] = useState(true);
  const [wordWrap, setWordWrap] = useState(true);
  const [showOtherBots, setShowOtherBots] = useState(false);
  const [comment, setComment] = useState("");
  const [loadingList, setLoadingList] = useState(false);
  const [loadingDetail, setLoadingDetail] = useState(false);
  const [sending, setSending] = useState(false);
  const [notice, setNotice] = useState(null);
  const [error, setError] = useState(null);

  const repoById = useMemo(() => Object.fromEntries(repos.map((r) => [r.id, r])), [repos]);

  const loadList = useCallback(async () => {
    setLoadingList(true);
    setError(null);
    try {
      const [list, repoList] = await Promise.all([api.listPrs(), api.listRepos().catch(() => [])]);
      setPrs(list);
      setRepos(repoList);
      setSelectedId((cur) => cur || requestedId || list[0]?.id || null);
    } catch (e) {
      setError(e.message);
    } finally {
      setLoadingList(false);
    }
  }, [requestedId]);

  const visiblePrs = useMemo(() => {
    if (!prs) return null;
    return repoFilter === "ALL" ? prs : prs.filter((p) => p.repo_id === repoFilter);
  }, [prs, repoFilter]);

  useEffect(() => {
    if (visiblePrs && visiblePrs.length > 0 && !visiblePrs.some((p) => p.id === selectedId)) {
      setSelectedId(visiblePrs[0].id);
    }
  }, [visiblePrs, selectedId]);

  useEffect(() => {
    loadList();
  }, [loadList]);

  const loadDetail = useCallback(async (prId) => {
    if (!prId) return;
    setLoadingDetail(true);
    setError(null);
    try {
      const d = await api.getPrDetails(prId);
      setDetail(d);
      setFileIdx(0);
    } catch (e) {
      setError(e.message);
    } finally {
      setLoadingDetail(false);
    }
  }, []);

  useEffect(() => {
    if (selectedId) loadDetail(selectedId);
  }, [selectedId, loadDetail]);

  const isCalibrateBot = (c) => c.is_bot && c.author.toLowerCase().includes("calibrate");
  const isThirdPartyBot = (c) => c.is_bot && !isCalibrateBot(c);

  const visibleComments = useMemo(() => {
    const all = detail?.comments || [];
    return showOtherBots ? all : all.filter((c) => !isThirdPartyBot(c));
  }, [detail, showOtherBots]);
  const hiddenBotCount = (detail?.comments || []).filter(isThirdPartyBot).length;

  function cleanCommentText(raw = "") {
    return raw
      .replace(/^\[[^\]]+\]:\s*#\S+.*$/gm, "") // strip hidden markdown ref links like [vc]: #raV7...
      .replace(/<[^>]+>/g, " ") // strip raw HTML tags from bots
      .replace(/\[([^\]]+)\]\((https?:\/\/[^)]+)\)/g, "$1") // [label](url) -> label
      .replace(/\*\*([^*]+)\*\*/g, "$1")
      .replace(/_([^_]+)_/g, "$1")
      .replace(/\n{3,}/g, "\n\n")
      .trim();
  }

  const activeFile = detail?.files?.[fileIdx];
  const parsedDiff = useMemo(() => parseUnifiedDiff(activeFile?.patch || ""), [activeFile]);

  async function submitRevision(e) {
    e.preventDefault();
    if (!comment.trim() || !selectedId) return;
    setSending(true);
    setError(null);
    try {
      await api.requestPrRevision(selectedId, comment.trim(), activeFile?.filename);
      setComment("");
      setNotice("Revision queued! Calibrate is updating the branch — refreshing PR details shortly…");
      setTimeout(() => {
        loadDetail(selectedId);
        loadList();
      }, 6000);
    } catch (err) {
      setError(err.message);
    } finally {
      setSending(false);
    }
  }

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <div className="font-mono text-[11px] font-semibold uppercase tracking-wider text-flare">
            All-In-One Review Workbench
          </div>
          <h1 className="mt-0.5 text-3xl font-bold tracking-tight text-ink">In-App PR Studio</h1>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          {repos.length > 1 && (
            <Dropdown
              ariaLabel="Filter PRs by repository"
              value={repoFilter}
              onChange={setRepoFilter}
              align="right"
              icon={FolderGit2}
              searchPlaceholder="Filter repositories…"
              options={[
                {
                  value: "ALL",
                  label: "All repositories",
                  badge: String(prs?.length ?? 0),
                  icon: Layers,
                },
                ...repos.map((r) => ({
                  value: r.id,
                  label: r.full_name,
                  badge: String((prs || []).filter((p) => p.repo_id === r.id).length),
                  icon: FolderGit2,
                })),
              ]}
            />
          )}
          <button
            onClick={() => {
              loadList();
              if (selectedId) loadDetail(selectedId);
            }}
            disabled={loadingList || loadingDetail}
            className="btn-ghost"
          >
            <RefreshCw size={13} className={loadingList || loadingDetail ? "animate-spin" : ""} /> Refresh
          </button>
          {detail?.html_url && (
            <a href={detail.html_url} target="_blank" rel="noreferrer" className="btn-primary">
              Open in GitHub to Merge <ExternalLink size={13} />
            </a>
          )}
        </div>
      </div>

      <ErrorBanner>{error}</ErrorBanner>
      {notice && (
        <div className="rounded-xl border border-teal-200 bg-teal-50 px-4 py-3 text-xs font-medium text-signal dark:border-teal-800/70 dark:bg-teal-950/50">
          {notice}
        </div>
      )}

      {!prs && !error && <div className="sheet h-32 animate-pulse" />}

      {prs?.length === 0 && (
        <div className="sheet p-12 text-center">
          <GitPullRequest size={22} className="mx-auto mb-2 text-ink-subtle" />
          <div className="text-sm font-bold text-ink">No Calibrate PRs yet</div>
          <p className="mt-1 text-xs text-ink-muted">
            Accept findings in a repository's Diff Queue and confirm PR creation to inspect & revise them here.
          </p>
        </div>
      )}

      {visiblePrs && visiblePrs.length > 0 && (
        <>
          {/* Horizontal PR Selector Pills with clear Repo Name + PR # */}
          <div className="flex gap-2 overflow-x-auto pb-1">
            {visiblePrs.map((p) => {
              const s = STATUS_STYLE[p.status] || STATUS_STYLE.OPEN;
              const isSel = p.id === selectedId;
              const repoFull = repoById[p.repo_id]?.full_name || "";
              const repoShort = repoFull.split("/").pop() || "repo";
              const cleanSlug = p.branch_name.replace(/^calibrate\/opt-[a-f0-9]+-\d*-?/i, "");
              return (
                <button
                  key={p.id}
                  type="button"
                  onClick={() => setSelectedId(p.id)}
                  className={`flex shrink-0 items-center gap-2 rounded-full border px-3.5 py-1.5 text-xs font-semibold transition ${
                    isSel
                      ? "border-flare bg-flare text-white shadow-sm"
                      : "border-hairline bg-surface text-ink hover:border-ink"
                  }`}
                >
                  <span
                    className={`rounded-full px-2 py-0.5 font-mono text-[10.5px] font-bold ${
                      isSel ? "bg-black/20 text-white" : "bg-canvas text-ink"
                    }`}
                  >
                    {repoShort}
                  </span>
                  <span className="font-mono">#{p.pr_number ?? "…"}</span>
                  <span className="max-w-[160px] truncate opacity-90">{cleanSlug || p.branch_name}</span>
                  <span className={`rounded-full px-1.5 py-0.5 font-mono text-[10px] ${isSel ? "bg-white/20 text-white" : s.cls}`}>
                    {p.iteration_count}/{MAX_ROUNDS}
                  </span>
                </button>
              );
            })}
          </div>

          {loadingDetail && !detail && <div className="sheet h-96 animate-pulse" />}

          {detail && (
            <div className="grid gap-4 lg:grid-cols-[370px_1fr]">
              {/* Left: Convergence Track + Live Thread + Revision Composer */}
              <div className="sheet flex flex-col gap-4 p-5">
                <div>
                  <div className="flex items-center gap-2">
                    {(() => {
                      const s = STATUS_STYLE[detail.state] || STATUS_STYLE.OPEN;
                      const Icon = s.icon;
                      return (
                        <span className={`inline-flex items-center gap-1 rounded-full px-2.5 py-0.5 text-[11px] font-semibold ${s.cls}`}>
                          <Icon size={11} /> {s.label}
                        </span>
                      );
                    })()}
                    <span className="font-mono text-xs text-ink-muted">{detail.repo_full_name}</span>
                  </div>
                  <h2 className="mt-2 text-base font-bold text-ink">{detail.title}</h2>
                  <div className="mt-1 truncate font-mono text-[11px] text-ink-muted">{detail.pr.branch_name}</div>
                </div>

                {/* 5-Round Convergence Track */}
                <div className="border-t border-hairline pt-3">
                  <div className="flex items-center justify-between text-xs font-semibold">
                    <span>Revision Convergence</span>
                    <span className="font-mono text-ink-muted">
                      {detail.pr.iteration_count} / {MAX_ROUNDS} rounds
                    </span>
                  </div>
                  <div className="mt-2 grid grid-cols-5 gap-1.5">
                    {Array.from({ length: MAX_ROUNDS }).map((_, i) => (
                      <div
                        key={i}
                        className={`grid h-7 place-items-center rounded-lg border font-mono text-[11px] font-semibold ${
                          i < detail.pr.iteration_count
                            ? "border-ink bg-ink text-canvas"
                            : "border-hairline bg-canvas text-ink-subtle"
                        }`}
                      >
                        {i + 1}
                      </div>
                    ))}
                  </div>
                </div>

                {/* Live GitHub Conversation Thread */}
                <div className="border-t border-hairline pt-3">
                  <div className="mb-2 flex items-center justify-between gap-2">
                    <span className="font-mono text-[10px] font-semibold uppercase tracking-wider text-ink-subtle">
                      Review Thread ({visibleComments.length})
                    </span>
                    {hiddenBotCount > 0 && (
                      <button
                        type="button"
                        onClick={() => setShowOtherBots((s) => !s)}
                        className="font-mono text-[10px] text-ink-muted underline decoration-hairline-strong hover:text-ink"
                      >
                        {showOtherBots ? "Hide CI bots" : `Show ${hiddenBotCount} CI bot${hiddenBotCount === 1 ? "" : "s"}`}
                      </button>
                    )}
                  </div>
                  <div className="max-h-64 space-y-2 overflow-y-auto overflow-x-hidden pr-1">
                    {visibleComments.length === 0 ? (
                      <p className="text-xs text-ink-subtle">No review comments yet. Request a revision below.</p>
                    ) : (
                      visibleComments.map((c) => (
                        <div
                          key={c.id}
                          className={`rounded-xl border p-3 text-xs leading-relaxed ${
                            isCalibrateBot(c)
                              ? "border-hairline border-l-[3px] border-l-signal bg-surface"
                              : "border-hairline bg-canvas"
                          }`}
                        >
                          <div className="mb-1 flex items-center justify-between gap-2">
                            <span className="font-semibold text-ink">
                              {c.author}{" "}
                              {c.is_bot && (
                                <span
                                  className={`ml-1 rounded-full px-1.5 py-0.5 text-[9.5px] font-semibold ${
                                    isCalibrateBot(c) ? "bg-signal-soft text-signal" : "bg-surface-subtle text-ink-muted"
                                  }`}
                                >
                                  Bot
                                </span>
                              )}
                            </span>
                            {c.path && <span className="truncate font-mono text-[10px] text-ink-subtle">{c.path}</span>}
                          </div>
                          <p className="whitespace-pre-wrap break-words text-ink-muted">{cleanCommentText(c.body)}</p>
                        </div>
                      ))
                    )}
                  </div>
                </div>

                {/* In-App Revision Composer */}
                {detail.state === "OPEN" && (
                  <form onSubmit={submitRevision} className="mt-auto border-t border-hairline pt-3">
                    <textarea
                      rows={2}
                      value={comment}
                      onChange={(e) => setComment(e.target.value)}
                      placeholder="Instruct Calibrate to revise this PR (e.g. 'increase timeout to 45s')…"
                      className="w-full resize-none rounded-xl border border-hairline-strong bg-surface p-2.5 text-xs text-ink outline-none placeholder:text-ink-subtle focus:border-ink"
                    />
                    <button
                      type="submit"
                      disabled={sending || !comment.trim() || detail.pr.iteration_count >= MAX_ROUNDS}
                      className="btn-flare mt-2 w-full"
                    >
                      {sending ? <Loader2 size={13} className="animate-spin" /> : <Send size={13} />}
                      {detail.pr.iteration_count >= MAX_ROUNDS
                        ? "Max 5 revision rounds reached"
                        : "Send & Trigger Live Revision"}
                    </button>
                  </form>
                )}
              </div>

              {/* Right: Live Side-by-Side PR Diff Viewer */}
              <div className="sheet flex flex-col overflow-hidden">
                <div className="flex flex-wrap items-center justify-between gap-2 border-b border-hairline bg-surface-subtle px-4 py-2.5">
                  <div className="flex flex-wrap gap-1.5">
                    {detail.files.map((f, idx) => (
                      <button
                        key={f.filename}
                        type="button"
                        onClick={() => setFileIdx(idx)}
                        className={`rounded-lg px-2.5 py-1 font-mono text-[11px] font-semibold transition ${
                          idx === fileIdx ? "bg-ink text-canvas" : "bg-canvas text-ink-muted hover:text-ink"
                        }`}
                      >
                        {f.filename}{" "}
                        <span className="text-teal-500 dark:text-teal-400">+{f.additions}</span>{" "}
                        <span className="text-red-500 dark:text-red-400">-{f.deletions}</span>
                      </button>
                    ))}
                  </div>
                  <div className="flex items-center gap-2">
                    <button
                      type="button"
                      onClick={() => setSideBySide((s) => !s)}
                      className="inline-flex items-center gap-1 rounded-md border border-hairline bg-surface px-2 py-1 font-mono text-[10.5px] text-ink-muted hover:border-ink hover:text-ink"
                    >
                      {sideBySide ? <Columns2 size={12} /> : <Rows2 size={12} />}
                      {sideBySide ? "Split" : "Unified"}
                    </button>
                    <button
                      type="button"
                      onClick={() => setWordWrap((w) => !w)}
                      className={`inline-flex items-center gap-1 rounded-md border px-2 py-1 font-mono text-[10.5px] ${
                        wordWrap ? "border-teal-200 bg-signal-soft text-signal dark:border-teal-800/70" : "border-hairline bg-surface text-ink-muted"
                      }`}
                    >
                      <WrapText size={12} /> Wrap {wordWrap ? "On" : "Off"}
                    </button>
                    {detail.pr.last_commit_sha && (
                      <span className="font-mono text-[11px] text-signal">
                        HEAD: {detail.pr.last_commit_sha.slice(0, 8)}
                      </span>
                    )}
                  </div>
                </div>

                <div className="h-[calc(100vh-285px)] min-h-[460px] bg-[#141413]">
                  {activeFile?.patch ? (
                    <DiffEditor
                      original={parsedDiff.original}
                      modified={parsedDiff.modified}
                      language={languageFor(activeFile.filename)}
                      theme="vs-dark"
                      options={{
                        readOnly: true,
                        renderSideBySide: sideBySide,
                        wordWrap: wordWrap ? "on" : "off",
                        diffWordWrap: wordWrap ? "on" : "off",
                        minimap: { enabled: false },
                        scrollBeyondLastLine: false,
                        fontSize: 13,
                        lineHeight: 21,
                        padding: { top: 12, bottom: 12 },
                        renderOverviewRuler: false,
                      }}
                    />
                  ) : (
                    <div className="grid h-full place-items-center font-mono text-xs text-stone-400">
                      No file patch returned from GitHub for this PR.
                    </div>
                  )}
                </div>
              </div>
            </div>
          )}
        </>
      )}
    </div>
  );
}

export default function PullRequestsPage() {
  return (
    <Suspense fallback={<div className="sheet h-64 animate-pulse" />}>
      <PRStudioInner />
    </Suspense>
  );
}
