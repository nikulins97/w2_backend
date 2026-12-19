---
name: implement
description: Implement a piece of work based on a spec or set of tickets using TDD at pre-agreed seams and closing with a two-axis code review.
disable-model-invocation: true
---

Implement the work described by the user in the spec or tickets.

If the user passes a ticket or spec reference (e.g., `docs/plans/<feature>/<NN>-<slug>.md`, `docs/prds/<feature>.md`, or a GitHub issue), read it first and state its title before starting. If the reference is ambiguous, ask.

Follow the `tdd` skill (`.cursor/skills/tdd/SKILL.md`) where possible, at pre-agreed seams.

Run typechecking and single test files regularly during the loop, then run the full test suite for every touched `w2_api` service at the end:

- Root `api`: `npm test`
- `business`: `npm --prefix business test`
- `tgbot`: `npm --prefix tgbot run typecheck && npm --prefix tgbot test`

Once implementation is verified, follow the `code-review` skill (`.cursor/skills/code-review/SKILL.md`) against the base commit to review Standards and Spec compliance before committing.
