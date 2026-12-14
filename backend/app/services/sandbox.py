"""Ephemeral clone + linter runner (FR-5.2, SRS 2.4).

Phase 1 uses `LocalEphemeralSandboxRunner` backed by a temporary directory that is
always destroyed on exit (even on error). Phase 4 upgrades execution isolation to
tmpfs-mounted unprivileged Docker containers.
"""

from __future__ import annotations

import asyncio
import logging
import os
import shutil
import stat
import tempfile
from abc import ABC, abstractmethod
from collections.abc import AsyncIterator
from contextlib import asynccontextmanager
from dataclasses import dataclass, field
from pathlib import Path

logger = logging.getLogger("calibrate.sandbox")


@dataclass(slots=True)
class LintResult:
    ok: bool
    tool: str  # "ruff" | "eslint"
    output: str = ""


@dataclass(slots=True)
class Workspace:
    path: Path
    repo_full_name: str
    commit_sha: str
    metadata: dict = field(default_factory=dict)


class SandboxRunner(ABC):
    @abstractmethod
    async def clone(self, repo_full_name: str, ref: str, token: str) -> Workspace:
        """Shallow clone into an ephemeral directory."""

    @abstractmethod
    async def apply_patch(self, ws: Workspace, unified_diff: str) -> bool:
        """`git apply` the diff. Returns False if it does not apply cleanly."""

    @abstractmethod
    async def run_linters(self, ws: Workspace, changed_files: list[str]) -> list[LintResult]:
        """Run ruff/eslint depending on file types."""

    @abstractmethod
    async def destroy(self, ws: Workspace) -> None:
        """Remove the workspace (zero persistence of customer code)."""


def _handle_readonly(func, path, _exc_info):
    """Windows `.git/objects/pack/*` files are read-only; make writable before unlink."""
    try:
        os.chmod(path, stat.S_IWRITE)
        func(path)
    except OSError:
        pass


class LocalEphemeralSandboxRunner(SandboxRunner):
    """Shallow-clones into a fresh temp directory and always destroys it afterwards."""

    async def clone(self, repo_full_name: str, ref: str, token: str) -> Workspace:
        tmp_dir = Path(tempfile.mkdtemp(prefix="calibrate-scan-"))
        clone_url = f"https://x-access-token:{token}@github.com/{repo_full_name}.git"
        env = {**os.environ, "GIT_TERMINAL_PROMPT": "0"}
        try:
            proc = await asyncio.create_subprocess_exec(
                "git",
                "clone",
                "--depth",
                "1",
                "--single-branch",
                "--branch",
                ref,
                clone_url,
                str(tmp_dir),
                stdout=asyncio.subprocess.PIPE,
                stderr=asyncio.subprocess.PIPE,
                env=env,
            )
            _, stderr = await asyncio.wait_for(proc.communicate(), timeout=120)
            if proc.returncode != 0:
                safe_err = stderr.decode(errors="replace").replace(token, "[REDACTED]")
                raise RuntimeError(f"git clone failed ({proc.returncode}): {safe_err.strip()}")

            sha_proc = await asyncio.create_subprocess_exec(
                "git",
                "rev-parse",
                "HEAD",
                cwd=tmp_dir,
                stdout=asyncio.subprocess.PIPE,
                stderr=asyncio.subprocess.PIPE,
            )
            stdout, _ = await sha_proc.communicate()
            commit_sha = stdout.decode().strip() or ("0" * 40)
            logger.info("Cloned %s@%s (%s) into ephemeral workspace", repo_full_name, ref, commit_sha[:8])
            return Workspace(path=tmp_dir, repo_full_name=repo_full_name, commit_sha=commit_sha)
        except Exception:
            shutil.rmtree(tmp_dir, onexc=_handle_readonly)
            raise

    async def apply_patch(self, ws: Workspace, unified_diff: str) -> bool:
        proc = await asyncio.create_subprocess_exec(
            "git",
            "apply",
            "--whitespace=nowarn",
            cwd=ws.path,
            stdin=asyncio.subprocess.PIPE,
            stdout=asyncio.subprocess.PIPE,
            stderr=asyncio.subprocess.PIPE,
        )
        await proc.communicate(unified_diff.encode())
        return proc.returncode == 0

    async def run_linters(self, ws: Workspace, changed_files: list[str]) -> list[LintResult]:
        results: list[LintResult] = []
        py_files = [f for f in changed_files if f.endswith(".py")]
        if py_files and shutil.which("ruff"):
            proc = await asyncio.create_subprocess_exec(
                "ruff",
                "check",
                *py_files,
                cwd=ws.path,
                stdout=asyncio.subprocess.PIPE,
                stderr=asyncio.subprocess.PIPE,
            )
            out, err = await proc.communicate()
            results.append(
                LintResult(ok=proc.returncode == 0, tool="ruff", output=(out + err).decode(errors="replace"))
            )
        return results

    async def destroy(self, ws: Workspace) -> None:
        if ws.path.exists():
            shutil.rmtree(ws.path, onexc=_handle_readonly)
            logger.info("Destroyed ephemeral workspace for %s", ws.repo_full_name)


class StubSandboxRunner(SandboxRunner):
    """No-op implementation for wiring and unit tests."""

    async def clone(self, repo_full_name: str, ref: str, token: str) -> Workspace:
        return Workspace(path=Path("/tmp/calibrate-stub"), repo_full_name=repo_full_name, commit_sha=ref)

    async def apply_patch(self, ws: Workspace, unified_diff: str) -> bool:
        return True

    async def run_linters(self, ws: Workspace, changed_files: list[str]) -> list[LintResult]:
        return []

    async def destroy(self, ws: Workspace) -> None:
        return None


@asynccontextmanager
async def ephemeral_workspace(
    runner: SandboxRunner, repo_full_name: str, ref: str, token: str
) -> AsyncIterator[Workspace]:
    """Guarantees destruction of the clone even on error."""
    ws = await runner.clone(repo_full_name, ref, token)
    try:
        yield ws
    finally:
        await runner.destroy(ws)
