#!/usr/bin/env python3
"""Reuse existing third-party installs; keep all workspace links candidate-local."""
import json
from pathlib import Path
import sys

root = Path(__file__).resolve().parents[2]
source = Path(sys.argv[1]).resolve()
if root == source:
    raise SystemExit("Expected a separate existing dependency donor checkout")
packages = {json.loads(path.read_text())["name"]: path.parent
            for pattern in ("lib/*/package.json", "artifacts/*/package.json", "scripts/package.json")
            for path in root.glob(pattern)}
directories = [Path("."), Path("scripts")]
directories += [path.parent.relative_to(root) for pattern in ("lib/*/package.json", "artifacts/*/package.json")
                for path in root.glob(pattern)]
linked = 0
for relative in directories:
    installed = source / relative / "node_modules"
    if not installed.is_dir():
        continue
    target = root / relative / "node_modules"
    target.mkdir(parents=True, exist_ok=True)
    for entry in installed.iterdir():
        if entry.name == "@workspace":
            workspace = target / "@workspace"
            workspace.mkdir(exist_ok=True)
            for dependency in entry.iterdir():
                local = packages.get(f"@workspace/{dependency.name}")
                if local is None:
                    raise SystemExit(f"Unknown workspace package: {dependency.name}")
                link = workspace / dependency.name
                if not link.exists() and not link.is_symlink():
                    link.symlink_to(local, target_is_directory=True)
                if link.resolve() != local.resolve():
                    raise SystemExit("Workspace dependency escaped candidate")
                linked += 1
        else:
            link = target / entry.name
            if not link.exists() and not link.is_symlink():
                link.symlink_to(entry.resolve(), target_is_directory=entry.is_dir())
print(f"PASS: {linked} workspace links resolve to candidate packages; no dependencies installed")
