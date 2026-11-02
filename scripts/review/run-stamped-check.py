#!/usr/bin/env python3
"""Run one named local check, retaining exact Git/source/dirty state and exit."""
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
    raise SystemExit("usage: run-stamped-check.py name command ...")
git = lambda *args: subprocess.check_output(["git", "-C", str(root), *args]).decode().strip()
out = root / "generated-artifacts/release-review-v4/current"
out.mkdir(parents=True, exist_ok=True)
status = git("status", "--porcelain")
identity = {
    "startedUTC": datetime.datetime.now(datetime.timezone.utc).isoformat(),
    "revision": git("rev-parse", "HEAD"), "tree": git("rev-parse", "HEAD^{tree}"),
    "branch": git("branch", "--show-current"),
    "clean": not bool(status), "status": status.splitlines(),
    "command": command, "scope": "selected isolated checks only",
}
path = out / f"{name}.log"
# Do not pass production credentials or provider settings to the runner. Public
# SDK fixture inputs are set by individual tests, never sourced from the shell.
environment = {key: value for key, value in os.environ.items() if key in {
    "PATH", "HOME", "TMPDIR", "LANG", "LC_ALL", "TERM", "PNPM_HOME",
}}
environment.update({"CI": "true", "NODE_ENV": "test", "NO_COLOR": "1"})
with path.open("w") as log:
    log.write(json.dumps(identity, sort_keys=True) + "\n"); log.flush()
    result = subprocess.run(command, cwd=root, env=environment, stdout=log, stderr=subprocess.STDOUT)
    identity["exitCode"] = result.returncode
    identity["finishedUTC"] = datetime.datetime.now(datetime.timezone.utc).isoformat()
    log.write("\nRESULT " + json.dumps(identity, sort_keys=True) + "\n")
identity["logSHA256"] = hashlib.sha256(path.read_bytes()).hexdigest()
(out / f"{name}.json").write_text(json.dumps(identity, indent=2) + "\n")
print(json.dumps({"name": name, "revision": identity["revision"], "clean": identity["clean"],
                  "exitCode": result.returncode, "log": str(path.relative_to(root))}))
raise SystemExit(result.returncode)
