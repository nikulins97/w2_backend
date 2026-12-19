---
name: to-spec
description: Turn the current conversation into a spec and save it to docs/prds/ (or optionally GitHub Issues): no interview, just synthesis of what has already been discussed.
disable-model-invocation: true
---

This skill takes the current conversation context and codebase understanding and produces a spec. Do NOT interview the user; just synthesize what you already know.

Read `docs/agents/issue-tracker.md` and `docs/agents/domain.md` for storage conventions (default in `w2_api`: local markdown under `docs/prds/<feature-slug>.md`; GitHub Issues via `gh` only when explicitly requested).

## Process

1. Explore the repo to understand the current state of the codebase, if you haven't already. Use `GLOSSARY.md` vocabulary (if present) throughout the spec, and respect any ADRs in `docs/adr/` in the area you're touching.

2. Sketch out the seams at which you're going to test the feature. Existing seams should be preferred to new ones. Use the highest seam possible. If new seams are needed, propose them at the highest point you can. The fewer seams across the codebase, the better - the ideal number is one.

Check with the user that these seams match their expectations.

3. Write the spec using the template below, then save it to `docs/prds/<feature-slug>.md` (or publish to GitHub Issues with `gh` if the user requested it).

<spec-template>

## Problem Statement

The problem that the user is facing, from the user's perspective.

## Solution

The solution to the problem, from the user's perspective.

## User Stories

A numbered list of user stories covering all aspects of the feature:

1. As an <actor>, I want a <feature>, so that <benefit>

## Implementation Decisions

A list of implementation decisions that were made:

- The modules that will be built/modified
- The interfaces of those modules that will be modified
- Technical clarifications from the developer
- Architectural decisions
- Schema changes
- API contracts (including cross-service `tgbot` <-> `api` <-> `business` contracts)
- Specific interactions

Do NOT include specific file paths or code snippets unless a prototype produced a decision-rich snippet (state machine, schema, type shape).

## Testing Decisions

- A description of what makes a good test (only test external behavior, not implementation details)
- Which modules and seams will be tested (and which service test runners apply: `api`, `business`, `tgbot`)
- Prior art for the tests (similar tests in the codebase)

## Out of Scope

What is explicitly excluded from this spec.

## Further Notes

Any further notes, env variables, or Docker/deployment constraints.

</spec-template>
