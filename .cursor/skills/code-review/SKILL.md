---
name: code-review
description: Review changes since a fixed point (commit, branch, tag, or merge-base) along two axes: Standards (repo coding standards + Fowler smell baseline) and Spec (faithfulness to the originating spec/ticket). Use when reviewing a branch, PR, or work-in-progress changes.
---

Two-axis review of the changes since a fixed point the user supplies:

- **Standards**: does the code conform to this repo's documented coding standards and avoid code smells?
- **Spec**: does the code faithfully implement the originating issue / spec?

Both axes run as **parallel sub-agents** with fresh context windows so they don't pollute each other's context, then this skill aggregates their findings side by side.

Read `docs/agents/issue-tracker.md` for where specs and tickets live in `w2_api`.

## Process

### 1. Pin the fixed point

Whatever the user said is the fixed point (commit SHA, branch name, tag, `master`, `HEAD~5`, etc.). If not specified, ask.

Compute the diff via `git diff --merge-base <fixed-point>` plus untracked files (`git ls-files --others --exclude-standard`), and list commits with `git log <fixed-point>..HEAD --oneline`.

Confirm the fixed point resolves (`git rev-parse <fixed-point>`) and the diff is non-empty before spawning sub-agents.

### 2. Identify the spec source

Look for the originating spec in this order:

1. A path the user passed as an argument.
2. Matching files under `docs/prds/`, `docs/plans/`, or `.scratch/`.
3. Issue references in commit messages (`#123`), fetched via `gh` if applicable.
4. If nothing is found, ask the user where the spec is. If there isn't one, skip the **Spec** sub-agent and note "no spec available".

### 3. Identify the standards sources

Include `.cursor/rules/project-context.mdc`, `GLOSSARY.md` (if present), relevant `docs/adr/*.md`, and any `CODING_STANDARDS.md` / `CONTRIBUTING.md`.

Always include the **Fowler smell baseline** (a documented repo standard always overrides the baseline; each smell is a judgement call; skip anything tooling already enforces):

- **Mysterious Name**: name doesn't reveal what it does/holds -> rename.
- **Duplicated Code**: same logic shape repeated across hunks/files -> extract shared shape.
- **Feature Envy**: method reaches into another object's data more than its own -> move it.
- **Data Clumps**: same few fields/params keep travelling together -> bundle into one type/object.
- **Primitive Obsession**: primitive/string standing in for a domain concept -> give it a dedicated type.
- **Repeated Switches**: same `switch`/`if`-cascade on the same type recurs -> polymorphism or shared map.
- **Shotgun Surgery**: one logical change forces scattered edits across many files -> gather together.
- **Divergent Change**: one file/module edited for unrelated reasons -> split by reason to change.
- **Speculative Generality**: abstractions/hooks unused by the spec -> delete and inline.
- **Message Chains**: long `a.b().c().d()` chains -> hide behind one method.
- **Middle Man**: class/function mostly delegating onward -> cut the pass-through.
- **Refused Bequest**: subclass ignoring most of what it inherits -> prefer composition.

### 4. Spawn both sub-agents in parallel

- **Standards sub-agent**: pass diff commands, commit list, standards files, and the smell baseline. Report hard documented-standard breaches separately from smell judgement calls, citing file + rule/hunk.
- **Spec sub-agent** (when a spec exists): pass diff commands, commit list, and spec content. Report missing/partial requirements, scope creep, and behaviour mismatches, quoting the spec line.

### 5. Aggregate

Present the two reports under `## Standards` and `## Spec` headings without merging or reranking across axes. End with a one-line summary: total findings per axis and the worst issue within each axis.
