---
name: diagnosing-bugs
description: Diagnosis loop for hard bugs and performance regressions. Use when the user says "diagnose" or "debug this", or reports something broken, throwing, failing, or slow.
---

# Diagnosing Bugs

A discipline for hard bugs. Skip phases only when explicitly justified.

When exploring the codebase, read `GLOSSARY.md` (if it exists) and check `docs/adr/` in the area you're touching.

## Redact

This skill has you show commands, outputs, and captured artifacts. **Redact every secret first**: write `<REDACTED>` in its place (especially `.env` secrets such as `JWT_ACCESS_SECRET`, `JWT_REFRESH_SECRET`, `INTERNAL_SERVICE_TOKEN`, `BOT_TOKEN`, cookies, and auth headers).

## Phase 1: Build a feedback loop

**This is the skill.** If you have a **tight**, deterministic, fast pass/fail command that goes red on _this_ exact bug, you will find the cause. Spend disproportionate effort here before reading code to theorise.

Ways to construct one (in order):
1. Failing test at the seam that reaches the bug (`npm test`, `npm --prefix business test`, `npm --prefix tgbot test`).
2. `curl` / HTTP script against a running service (`api` :3000, `business` :4000, `tgbot` :4100).
3. CLI / fixture invocation (e.g., `npm --prefix business run verify:ad`, or replaying saved HTML from `DEBUG_UNSUPPORTED_HTML_DIR`).
4. Headless browser / Playwright script or throwaway minimal harness.
5. Differential loop or `git bisect run`.
6. HITL bash script using `scripts/hitl-loop.template.sh` (last resort when human interaction is required).

Phase 1 is done only when you have **one command** you have already run at least once that is **red-capable**, **deterministic**, **fast**, and **agent-runnable**. No red-capable command, no Phase 2.

## Phase 2: Reproduce + minimise

Confirm the loop reproduces the **user's exact symptom**, then shrink inputs/config/steps one at a time until every remaining element is load-bearing.

## Phase 3: Hypothesise

Generate **3-5 ranked falsifiable hypotheses** before testing any of them:
> "If <X> is the cause, then <changing Y> will make the bug disappear / <changing Z> will make it worse."

Show the ranked list to the user before testing.

## Phase 4: Instrument

Probe one variable at a time (debugger/REPL first, then targeted logs). Tag every temporary debug log with a unique prefix like `[DEBUG-a4f2]` so cleanup is a single grep. For perf regressions, measure first (`performance.now()`, profiler, query plan) before changing anything.

## Phase 5: Fix + regression test

Write a failing regression test at the **correct seam** before applying the fix, watch it fail, apply the fix, watch it pass, and re-run the Phase 1 feedback loop against the un-minimised scenario. If no clean seam exists, flag that architectural finding explicitly.

## Phase 6: Cleanup

Before declaring done:
- [ ] Original Phase 1 repro no longer reproduces
- [ ] Regression test passes across affected `w2_api` services
- [ ] All `[DEBUG-...]` instrumentation removed
- [ ] Throwaway prototypes removed
- [ ] Root-cause hypothesis recorded in the commit / PR summary
