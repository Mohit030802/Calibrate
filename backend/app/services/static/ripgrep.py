"""ripgrep integration placeholder (FR-2.2)."""

from __future__ import annotations

import asyncio
import shutil
from dataclasses import dataclass
from pathlib import Path


@dataclass(slots=True)
class RgMatch:
    file_path: str
    line: int
    text: str


def ripgrep_available() -> bool:
    return shutil.which("rg") is not None


async def search(pattern: str, root: Path, globs: list[str] | None = None) -> list[RgMatch]:
    """Run `rg --json` in `root`. STUB: returns [] until Phase 1 parses the JSON stream.

    Always pass args as a list (never via a shell) to avoid command injection.
    """
    if not ripgrep_available():
        return []
    args = ["rg", "--json", "--no-config", pattern]
    for g in globs or []:
        args += ["--glob", g]
    proc = await asyncio.create_subprocess_exec(
        *args, cwd=root, stdout=asyncio.subprocess.PIPE, stderr=asyncio.subprocess.PIPE
    )
    await proc.communicate()
    # TODO(Phase 1): parse JSON lines into RgMatch objects.
    return []
