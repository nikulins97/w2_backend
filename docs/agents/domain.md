# Domain Docs

How engineering skills consume domain documentation in `w2_api`.

## Before exploring, read these

- **`GLOSSARY.md`** at the repo root (if it exists).
- **`docs/adr/`** (if it exists): read ADRs touching the area you are about to modify.

If these files do not exist yet, **proceed silently**. Do not suggest creating them upfront; `/domain-modeling` (via `/grill-with-docs` or `/improve-codebase-architecture`) creates them lazily when real domain terms or hard-to-reverse trade-offs crystallise.

## File structure (single-context)

```
/
├── GLOSSARY.md
└── docs/
    └── adr/
        └── 0001-example-decision.md
```

## Vocabulary & ADR discipline

- Use canonical terms from `GLOSSARY.md` consistently across Russian Telegram copy, English code identifiers, tests, specs, and tickets (e.g., avoid drifting between `ad`, `listing`, and `vehicle` once defined).
- If a proposal contradicts an existing ADR, flag it explicitly:
  > _Contradicts ADR-XXXX, worth reopening because…_
