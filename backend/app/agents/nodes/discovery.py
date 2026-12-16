"""Discovery agent (FR-2.1): walks ephemeral workspace with tree-sitter to map AI pipelines."""

from __future__ import annotations

import fnmatch
import logging
from pathlib import Path

from app.agents.state import AgentState, DiscoveredComponent
from app.services.static.treesitter import detect_ai_components, detect_ai_imports

logger = logging.getLogger("calibrate.discovery")

_SKIP_DIRS = {
    ".git",
    "node_modules",
    ".venv",
    "venv",
    "__pycache__",
    ".next",
    "dist",
    "build",
    ".mypy_cache",
    ".ruff_cache",
    ".pytest_cache",
}
_CODE_EXTS = {".py", ".js", ".jsx", ".mjs", ".cjs", ".ts", ".tsx"}
_MAX_FILES = 500
_MAX_FILE_BYTES = 250_000


def _matches_globs(rel_path: str, patterns: list[str]) -> bool:
    for pat in patterns:
        if fnmatch.fnmatch(rel_path, pat) or fnmatch.fnmatch(rel_path, pat.rstrip("/**") + "/*"):
            return True
    return False


def iter_repo_files(root: Path, scan_paths: dict | None = None) -> list[Path]:
    """Yield code files respecting include/exclude globs (FR-1.2) and file-count ceiling."""
    include = (scan_paths or {}).get("include") or []
    exclude = (scan_paths or {}).get("exclude") or []
    files: list[Path] = []

    for path in sorted(root.rglob("*")):
        if not path.is_file():
            continue
        if any(part in _SKIP_DIRS for part in path.parts):
            continue
        if path.suffix.lower() not in _CODE_EXTS:
            continue
        rel = path.relative_to(root).as_posix()
        if include and not _matches_globs(rel, include):
            continue
        if exclude and _matches_globs(rel, exclude):
            continue
        try:
            if path.stat().st_size > _MAX_FILE_BYTES:
                continue
        except OSError:
            continue
        files.append(path)
        if len(files) >= _MAX_FILES:
            break

    return files


async def discovery_node(state: AgentState) -> dict:
    """Discover AI SDK imports, LLM calls, prompts, RAG pipelines, and tool schemas."""
    ws_str = state.get("workspace_path")
    if not ws_str:
        return {"components": [], "metrics": {"files_scanned": 0, "frameworks": []}}

    root = Path(ws_str)
    if not root.exists():
        return {"components": [], "metrics": {"files_scanned": 0, "frameworks": []}}

    files = iter_repo_files(root, state.get("scan_paths"))
    components: list[DiscoveredComponent] = []
    frameworks: set[str] = set()
    ai_files: set[str] = set()

    for path in files:
        rel = path.relative_to(root).as_posix()
        try:
            source = path.read_text(encoding="utf-8", errors="replace")
        except OSError:
            continue

        import_hits = detect_ai_imports(rel, source)
        file_fws = sorted({h.framework for h in import_hits})
        if file_fws:
            frameworks.update(file_fws)
            ai_files.add(rel)

        comp_hits = detect_ai_components(rel, source, file_fws)
        for c in comp_hits:
            ai_files.add(rel)
            components.append(
                DiscoveredComponent(
                    kind=c.kind,  # type: ignore[typeddict-item]
                    framework=c.framework,
                    file_path=c.file_path,
                    line_start=c.line_start,
                    line_end=c.line_end,
                )
            )

    logger.info(
        "Discovery scanned=%d ai_files=%d components=%d frameworks=%s",
        len(files),
        len(ai_files),
        len(components),
        sorted(frameworks),
    )
    prev_metrics = dict(state.get("metrics") or {})
    prev_metrics.update(
        {
            "files_scanned": len(files),
            "ai_files": sorted(ai_files),
            "frameworks": sorted(frameworks),
            "component_count": len(components),
            "components": [dict(c) for c in components[:12]],
        }
    )
    return {"components": components, "metrics": prev_metrics}
