---
name: Isolated worktree validation
description: Avoid accidentally validating newer editor libraries in an older-source release review.
---

Do not reuse a whole package-level node_modules symlink from the editor when
claiming an isolated source revision was tested or compiled.

**Why:** Its @workspace links resolve back to editor library source and generated
declarations. This can silently mix a production-baseline application with newer
editor libraries even while the Git worktree itself looks correctly isolated.

**How to apply:** Reuse installed third-party modules, but link workspace package
dependencies to the corresponding packages inside the review worktree. Verify
actual module resolution and build referenced TypeScript declarations locally
before final checks. Missing local declarations can produce TS6305 and cascading
type errors; build them rather than hiding errors or falling back to editor
outputs. Report any earlier mixed-source checks as superseded by isolated runs.

Root-level test discovery must explicitly exclude retained review worktrees.

**Why:** A substring test filter can select identical file names in every
preserved worktree, producing misleading counts and mixed-revision results.

**How to apply:** Use explicit include paths rooted at the intended source tree
and exclude `.local` from root-level verification configurations. Attribute
receipts to both the revision and the working-tree state.

Do not assume a baseline suite is independent of the ambient development
environment merely because most providers are mocked.

**Why:** Full-suite imports can require provider constructor settings and some
ordinary tests can use real application SQL despite other suites being opt-in.
Removing all environment inputs can therefore create harness failures, while
inheriting the editor environment can silently touch shared services.

**How to apply:** Use a fresh complete application-schema database on a private
Unix socket, synthetic disabled constructor inputs and a worker-side network
allowlist. Keep external media/identity adapters explicit in SQL-only fixtures.
Retain and classify failed environment attempts separately from product defects.
