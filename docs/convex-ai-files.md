# Convex AI files

The Convex CLI maintains backend guidance for coding assistants. This changes
documentation and skills; it does not deploy functions or change application data.

```bash
npx convex ai-files status
npx convex ai-files update
npx convex ai-files status
```

The update command also installs missing files. Commit its output together:

- The Convex marker blocks in root `AGENTS.md` and `CLAUDE.md`.
- `convex/_generated/ai/guidelines.md` and `ai-files.state.json`.
- Convex skills under `.agents/skills/` (Codex) and `.claude/skills/` (Claude Code).
- `skills-lock.json`, which records the upstream skills commit and content hashes.

Keep managed files and marker blocks unchanged by hand so a later update can
replace them. Project-specific integration instructions belong in `AGENTS.md`
outside those blocks. `CLAUDE.md` imports that file so both assistants receive
the same project conventions.

## Audit on 2026-11-30

No Convex AI files were installed before this update. The update used the
project's pinned Convex CLI `1.50.0` and installed 34 skills from
`convex/agent-skills` at commit `603f4920e15334e26614dcdca44816a4007ee255`.
The downloaded guidelines declare compatibility with Convex `^1.44.0`, which
includes the installed version.

The generic guidance differs from this app in three areas. The project-specific
instructions preserve Better Auth's live-user checks and ownership IDs, the
existing Node/jsdom test harness, and the documented environment-access exception
until typed environment codegen is deliberately introduced. The deployment
mapping remains documented in `README.md`.

The skills installer migrates `skills-lock.json` to version 2, which uses a new
content-hashing format. The existing Vercel skills stay unchanged; their version
2 hashes describe those installed copies.

Some upstream audit skills refer to `specs/finding.schema.json` and
`specs/finding-report.schema.json`, which are not included in the installed skill
directories. Treat those structured-report schemas as unavailable until retrieved
from the matching upstream source; do not claim schema validation ran. This does
not affect this app's runtime or tests.

The optional `convex-improve-convex-plugin` skill describes sending a session
transcript to Convex and explicitly requires a user request. Installing the skill
does not run it; this update sends no session transcript.
