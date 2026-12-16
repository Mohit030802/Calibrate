"use client";

import dynamic from "next/dynamic";
import { useSearchParams } from "next/navigation";
import { Suspense, useCallback, useEffect, useMemo, useState } from "react";
import {
  ExternalLink,
  GitMerge,
  GitPullRequest,
  Loader2,
  RefreshCw,
  Send,
  XCircle,
} from "lucide-react";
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
  MERGED: { icon: GitMerge, cls: "bg-violet-100 text-violet-800", label: "Merged" },
  CLOSED: { icon: XCircle, cls: "bg-canvas text-ink-muted", label: "Closed" },
};

function PRStudioInner() {
  const searchParams = useSearchParams();
  const requestedId = searchParams.get("id");

  const [prs, setPrs] = useState(null);
  const [selectedId, setSelectedId] = useState(requestedId);
  const [detail, setDetail] = useState(null);
  const [fileIdx, setFileIdx] = useState(0);
  const [comment, setComment] = useState("");
  const [loadingList, setLoadingList] = useState(false);
  const [loadingDetail, setLoadingDetail] = useState(false);
  const [sending, setSending] = useState(false);
  const [notice, setNotice] = useState(null);
  const [error, setError] = useState(null);

  const loadList = useCallback(async () => {
    setLoadingList(true);
    setError(null);
    try {
      const list = await api.listPrs();
      setPrs(list);
      setSelectedId((cur) => cur || requestedId || list[0]?.id || null);
    } catch (e) {
      setError(e.message);
    } finally {
      setLoadingList(false);
    }
  }, [requestedId]);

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
        <div className="flex items-center gap-2">
          <button
            onClick={() => {
              loadList();
              if (selectedId) loadDetail(selectedId);
            }}
            disabled={loadingList || loadingDetail}
            className="btn-ghost"
          >
            <RefreshCw size={13} className={loadingList || loadingDetail ? "animate-spin" : ""} /> Refresh live GitHub state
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
        <div className="rounded-xl border border-teal-200 bg-teal-50 px-4 py-3 text-xs font-medium text-signal">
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

      {prs && prs.length > 0 && (
        <>
          {/* Horizontal PR Selector Pills */}
          <div className="flex gap-2 overflow-x-auto pb-1">
            {prs.map((p) => {
              const s = STATUS_STYLE[p.status] || STATUS_STYLE.OPEN;
              const isSel = p.id === selectedId;
              return (
                <button
                  key={p.id}
                  type="button"
                  onClick={() => setSelectedId(p.id)}
                  className={`flex shrink-0 items-center gap-2 rounded-full border px-3.5 py-1.5 text-xs font-semibold transition ${
                    isSel
                      ? "border-flare bg-flare text-white shadow-sm"
                      : "border-hairline bg-white text-ink hover:border-ink"
                  }`}
                >
                  <span className="font-mono">#{p.pr_number ?? "…"}</span>
                  <span className="max-w-[180px] truncate">{p.branch_name.replace("calibrate/opt-", "")}</span>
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
                            ? "border-ink bg-ink text-white"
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
                  <div className="mb-2 font-mono text-[10px] font-semibold uppercase tracking-wider text-ink-subtle">
                    Review Thread ({detail.comments.length})
                  </div>
                  <div className="max-h-64 space-y-2 overflow-y-auto pr-1">
                    {detail.comments.length === 0 ? (
                      <p className="text-xs text-ink-subtle">No review comments yet. Request a revision below.</p>
                    ) : (
                      detail.comments.map((c) => (
                        <div
                          key={c.id}
                          className={`rounded-xl border p-3 text-xs leading-relaxed ${
                            c.is_bot
                              ? "border-hairline border-l-[3px] border-l-signal bg-white"
                              : "border-hairline bg-canvas"
                          }`}
                        >
                          <div className="mb-1 flex items-center justify-between gap-2">
                            <span className="font-semibold text-ink">
                              {c.author}{" "}
                              {c.is_bot && (
                                <span className="ml-1 rounded-full bg-signal-soft px-1.5 py-0.5 text-[9.5px] font-semibold text-signal">
                                  Bot
                                </span>
                              )}
                            </span>
                            {c.path && <span className="truncate font-mono text-[10px] text-ink-subtle">{c.path}</span>}
                          </div>
                          <p className="whitespace-pre-wrap text-ink-muted">{c.body}</p>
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
                      className="w-full resize-none rounded-xl border border-hairline-strong bg-white p-2.5 text-xs outline-none focus:border-ink"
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
                <div className="flex flex-wrap items-center justify-between gap-2 border-b border-hairline bg-[#FAF9F6] px-4 py-2.5">
                  <div className="flex flex-wrap gap-1.5">
                    {detail.files.map((f, idx) => (
                      <button
                        key={f.filename}
                        type="button"
                        onClick={() => setFileIdx(idx)}
                        className={`rounded-lg px-2.5 py-1 font-mono text-[11px] font-semibold transition ${
                          idx === fileIdx ? "bg-ink text-white" : "bg-canvas text-ink-muted hover:text-ink"
                        }`}
                      >
                        {f.filename}{" "}
                        <span className="text-teal-400">+{f.additions}</span>{" "}
                        <span className="text-red-400">-{f.deletions}</span>
                      </button>
                    ))}
                  </div>
                  {detail.pr.last_commit_sha && (
                    <span className="font-mono text-[11px] text-signal">
                      HEAD: {detail.pr.last_commit_sha.slice(0, 8)}
                    </span>
                  )}
                </div>

                <div className="h-[500px] bg-[#141413]">
                  {activeFile?.patch ? (
                    <DiffEditor
                      original={parsedDiff.original}
                      modified={parsedDiff.modified}
                      language={languageFor(activeFile.filename)}
                      theme="vs-dark"
                      options={{
                        readOnly: true,
                        renderSideBySide: true,
                        minimap: { enabled: false },
                        scrollBeyondLastLine: false,
                        fontSize: 12,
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
