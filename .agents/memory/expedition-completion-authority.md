---
name: Expedition completion authority
description: Durable rules for final-stage contribution, cinematic routing, and exactly-once Expedition completion.
---

Final-stage activity saves must return through Basecamp so the protected summit
transition and cinematic remain the only normal path to Expedition completion.
Legacy completion requires both stable completed-stage identities and canonical
100% simulated progress. The owner-approved revised summit-stage collection
instead completes when every selected stage is complete under existing
verification rules, with no additional international-ascent threshold.
Cinematic replay is visual only and never awards completion.

**Why:** Architectural review found that route-only completion and a direct jump
from tracking to the completion screen could bypass the summit experience or
award completion while canonical simulated progress was below 100%.

**How to apply:** Preserve legacy semantics for old saved plans. Explicitly
stage-based revisions derive completion from completed stage identities, not
measured GPS ascent matching an approximate international reference. Any future
tracking, recovery, deep-link, replay, or completion change must preserve the
Basecamp handoff, shared presentation state, and idempotent active-expedition
completion. **Why:** The owner explicitly approved approximate fun challenges
whose selected local stages need not exactly match the international ascent.

Every successful manual expedition-stage log must return directly to Expedition Basecamp
to show updated progress, not reveal the Training hill picker or interrupt with
optional challenge assignment. Ordinary Training hill logging remains available.

**Why:** The owner explicitly identified the post-save Log Hill screen as
redundant for expedition stages and requested the Basecamp progress handoff.
The owner subsequently clarified that Training Basecamp is not an acceptable destination.

**How to apply:** Finish saving the explicit stage confirmation or session evidence and expedition progress before
leaving the logging flow; failed saves must not trigger the return. Final-stage
logs still enter the existing Basecamp completion authority rather than awarding
completion themselves.

Manual stage completion should be a direct confirmation in the stage detail,
using saved planning estimates without mandatory distance/ascent entry. Keep it
separate from measured GPS/manual outing totals and ordinary Training sessions.
Retain the Training hill logger for its existing callers.

**Why:** On 2026-11-01 the owner rejected the old Log Hill detour and having to
type figures the selected expedition stage already contains. Approach estimates
do not establish actual full-outing distance, so a stage confirmation must not
fabricate a measured hike.

**How to apply:** Record self-reported completion once, preserve the saved stage
set and all existing activity history, label estimates clearly, and return
through Basecamp for progress and the protected celebration.

Users may inspect every stage and choose which unfinished stage to do next; the
generated stage sequence is not a mandatory walking order.

**Why:** The owner explicitly requested clickable stage information and control
over which stage they do first.

**How to apply:** Preserve stage identities, completed stages, activity evidence
and total targets when changing the order. Choosing a stage never completes it,
starts recording, or resets the expedition or the separate Training goal.