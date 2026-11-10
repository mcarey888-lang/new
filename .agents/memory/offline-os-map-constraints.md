---
name: OS offline-map licence and scope
description: User-mandated licence margin, release proof and protected-system boundaries.
---

Keep the OS day-map window at 22 hours, never 24. Expired OS imagery must become
unavailable even offline; no permanent fallback may be claimed until one actually
exists. Do not alter the three supplied pure decision modules to make plumbing pass.
Start must never wait for map readiness.

**Why:** The user pays under a maximum 24-hour OS cache licence and explicitly
requires the two-hour safety margin for sleeping phones and clock drift.

**How to apply:** Treat foreground expiry and failed deletions as correctness
conditions, not best-effort cleanup. The user explicitly accepted advancing an
injected clock and observing deletion of actual temporary tile files as proof of
the expiry logic. Real-phone cache/download/drawing verification is still required
before enabling the release flag, especially iPhone Apple Maps cache reads.
JavaScript bundle export and filesystem unit tests are not phone drawing evidence.

This map-plumbing scope must not change Training/Readiness, AI Coach, Elevation
Bank, activity evidence/engine, sync, auth, billing, schema or the Summit Data Engine.

**Why:** The user expressly restricted the work to map plumbing and forbade migrations.

**How to apply:** Keep renderer integration separate from recording/evidence logic,
and report unavailable capabilities instead of widening the protected scope.

Leave the web recorder unchanged in this job; do not make its conversion a release
prerequisite for this native-map plumbing or claim its map is covered. The permanent
OSM fallback is separate work after native maps are proven.

**Why:** The user explicitly confirmed these scope boundaries in the follow-up.

**How to apply:** Report native views and web/embedded map coverage separately.

Preserve the separation between downloaded-tile authority and disposable renderer
copies; do not combine them merely to reduce foreground copy costs. Original fetch
age is immutable, and a display must expire at its earliest tile deadline.

**Why:** The user explicitly approved this conservative isolation after review.
The native renderer can write to its cache and renew file modification times on
reads, so merging stores can silently renew licensed imagery.

**How to apply:** Measure performance on phones before optimizing. Any replacement
must preserve independent expiry authority and must not use file mtime as tile age.

Phase 2 must cover the actual installed hike-tracking screen, not merely a
separate route-preview map. Downloaded 2D must draw without remote HTML, scripts,
styles, base layers or terrain. Retain the online 3D option separately.

**Why:** The owner explicitly requested reliable installed-app map rendering
after finding that a native tile cache alone did not make the recorder offline.

**How to apply:** Test Android and iPhone cold starts in airplane mode, with real
file-image drawing, not only a JavaScript export or an unrelated map screenshot.
Be explicit about the current GB/day-map licence; no permanent global provider
has been approved by this request.