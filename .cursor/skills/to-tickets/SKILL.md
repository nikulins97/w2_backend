---
name: to-tickets
description: Break a plan, spec, or conversation into tracer-bullet vertical-slice tickets with blocking edges, saved under docs/plans/<feature-slug>/ (or optionally GitHub Issues).
disable-model-invocation: true
---

# To Tickets

Break a plan, spec, or conversation into a set of **tickets**: tracer-bullet vertical slices, each declaring the tickets that **block** it.

Read `docs/agents/issue-tracker.md` and `docs/agents/domain.md` for storage conventions (default in `w2_api`: one file per ticket under `docs/plans/<feature-slug>/<NN>-<slug>.md`; GitHub Issues via `gh` only when explicitly requested).

## Process

### 1. Gather context

Work from whatever is already in the conversation context. If the user passes a reference (a spec path under `docs/prds/`, an issue number or URL) as an argument, read its full contents.

### 2. Explore the codebase (optional)

If you have not already explored the codebase, do so to understand the current state of the code. Ticket titles and descriptions should use `GLOSSARY.md` vocabulary (if present), and respect ADRs in `docs/adr/`.

Look for opportunities to prefactor the code to make the implementation easier: "Make the change easy, then make the easy change."

### 3. Draft vertical slices

Break the work into **tracer bullet** tickets:

- Each slice cuts a narrow but COMPLETE path through every layer (schema, API, client/bot UI, tests): vertical, NOT a horizontal slice of one layer.
- A completed slice is demoable or verifiable on its own.
- Each slice is sized to fit in a single fresh context window.
- Any prefactoring should be done first.

Give each ticket its **blocking edges**: the other tickets that must complete before it can start. A ticket with no blockers can start immediately.

**Wide refactors are the exception to vertical slicing.** A **wide refactor** is one mechanical change whose blast radius fans across multiple services/call sites so no single vertical slice can land green. Sequence it as **expand-contract**:
1. Expand: add the new form beside the old so nothing breaks.
2. Migrate: move call sites in small batches (per service/package), each blocked by the expand ticket, keeping tests green batch to batch.
3. Contract: delete the old form once no caller remains, blocked by every migrate batch.

### 4. Quiz the user

Present the proposed breakdown as a numbered list showing **Title**, **Blocked by**, and **What it delivers** (and which `w2_api` services each ticket touches).

Ask the user:
- Does the granularity feel right?
- Are the blocking edges accurate?
- Should any tickets be merged or split?

Iterate until the user approves the breakdown.

### 5. Publish the tickets

Save the approved tickets:
- **Local markdown (default)**: write one file per ticket under `docs/plans/<feature-slug>/<NN>-<slug>.md`, numbered from `01` in dependency order (blockers first). Never write a single combined tickets file.
- **GitHub Issues (if requested)**: publish one issue per ticket in dependency order via `gh issue create`, referencing blocking issue numbers.

<local-ticket-template>

# <NN>: <Ticket title>

**What to build:** the end-to-end behaviour this ticket makes work, from the user's perspective, not a layer-by-layer implementation list.

**Services touched:** `api` / `business` / `tgbot`

**Blocked by:** the numbers/titles of the tickets that gate this one, or "None (can start immediately)".

**Status:** ready-for-agent

- [ ] Acceptance criterion 1
- [ ] Acceptance criterion 2
- [ ] Verification passes for every touched service (`npm test`, `npm --prefix business test`, `npm --prefix tgbot run typecheck && npm --prefix tgbot test`)

</local-ticket-template>

Avoid specific file paths or code snippets unless a prototype produced a decision-rich snippet (state machine, schema, type shape).
