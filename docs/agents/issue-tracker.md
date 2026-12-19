# Issue Tracker: Local Markdown (with optional GitHub Issues)

Specs, plans, and tickets for `w2_api` live as local markdown files by default so skills work reliably offline and without requiring `gh` CLI authentication.

## Conventions

- **Specs / PRDs** (from `/to-spec`): `docs/prds/<feature-slug>.md` (or `.scratch/<feature-slug>/spec.md` for exploratory work).
- **Plans / Tickets** (from `/to-tickets`): one file per ticket under `docs/plans/<feature-slug>/<NN>-<slug>.md` (or `.scratch/<feature-slug>/issues/<NN>-<slug>.md`), numbered from `01` in dependency order (blockers first). Never merge all tickets into one giant file.
- Record status near the top of each ticket as `**Status:** ready-for-agent` / `claimed` / `resolved`.
- Record dependencies as `**Blocked by:** <NN>: <title>` or `None (can start immediately)`.
- Append follow-up notes under a `## Comments` heading.

## Optional GitHub Issues

If the user explicitly asks to publish to GitHub Issues for `nikulins97/w2_backend`, use `gh issue create` / `gh issue view` instead of writing local files.

## When a skill says "publish to the issue tracker"

Write the markdown file under `docs/prds/` (for specs) or `docs/plans/<feature-slug>/` (for tickets), creating directories as needed.

## When a skill says "fetch the relevant ticket"

Read the referenced local markdown file (or fetch via `gh issue view <n>` if the user passed a GitHub issue number/URL).
