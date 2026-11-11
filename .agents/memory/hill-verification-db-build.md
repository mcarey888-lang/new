---
name: Hill verification DB build step
description: Rebuild schema declarations independently of applying database changes
---

After schema exports change, rebuild database declarations before checking API
consumers. Static generation/typechecking does not require applying the schema
to a database; a push is a separate, explicitly authorized operation.

**Why:** Stale workspace declarations can make valid new exports appear missing.
The earlier instruction to push as part of compilation was unsafe for source-only
preparation. Earlier root-library errors are not a standing constraint: that
library check has since passed.

**How to apply:** Use `pnpm --filter @workspace/db exec tsc --build` for the
database package and the normal library typecheck when healthy. Never run
database push merely to refresh declarations or prove generation.
