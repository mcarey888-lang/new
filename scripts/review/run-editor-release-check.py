#!/usr/bin/env python3
"""Run selected local checks with no inherited provider credentials; retain receipts."""
import datetime
import hashlib
import json
import os
from pathlib import Path
import subprocess
import sys

root = Path(__file__).resolve().parents[2]
name, *command = sys.argv[1:]
if not command or "/" in name:
    raise SystemExit("usage: run-editor-release-check.py NAME COMMAND ...")
git = lambda *args: subprocess.check_output(["git", "-C", str(root), *args]).decode().strip()
out = root / "generated-artifacts/editor-release-review"
out.mkdir(parents=True, exist_ok=True)
status = git("status", "--porcelain")
receipt = {
    "startedUTC": datetime.datetime.now(datetime.timezone.utc).isoformat(),
    "revision": git("rev-parse", "HEAD"), "tree": git("rev-parse", "HEAD^{tree}"),
    "branch": git("branch", "--show-current"), "clean": not bool(status),
    "status": status.splitlines(), "command": command,
    "scope": "selected isolated checks; no production/provider/device validation",
}
env = {key: os.environ[key] for key in ("PATH", "HOME", "TMPDIR", "LANG", "LC_ALL", "TERM", "PNPM_HOME")
       if key in os.environ}
env.update({"CI": "true", "NODE_ENV": "test", "NO_COLOR": "1"})
log = out / f"{name}.log"
with log.open("w") as stream:
    stream.write(json.dumps(receipt, sort_keys=True) + "\n")
    stream.flush()
    result = subprocess.run(command, cwd=root, env=env, stdout=stream, stderr=subprocess.STDOUT)
    receipt.update(exitCode=result.returncode,
                   finishedUTC=datetime.datetime.now(datetime.timezone.utc).isoformat())
    stream.write("\nRESULT " + json.dumps(receipt, sort_keys=True) + "\n")
receipt["logSHA256"] = hashlib.sha256(log.read_bytes()).hexdigest()
(out / f"{name}.json").write_text(json.dumps(receipt, indent=2) + "\n")
print(json.dumps({"name": name, "revision": receipt["revision"], "clean": receipt["clean"],
                  "exitCode": result.returncode, "log": str(log.relative_to(root))}))
raise SystemExit(result.returncode)
