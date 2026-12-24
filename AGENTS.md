# AGENTS.md - Coding Agent Guidelines

This document provides guidelines for AI coding agents working in this codebase.

## Project Overview

Noteworthy is a full-stack note-taking application built with:
- **Frontend**: Next.js 16 (App Router), React 19, TypeScript, Tailwind CSS 4
- **Backend**: Convex (serverless database + real-time sync)
- **Auth**: Better Auth with Convex integration
- **UI Components**: Radix UI primitives with shadcn/ui patterns

## Build, Lint, and Test Commands

```bash
npm run dev          # Start Next.js dev server (localhost:3000)
npx convex dev       # Start Convex dev server (separate terminal)
npm run build        # Build for production
npm run lint         # Run oxlint (config: oxlint.config.mts)
npm run format       # Format with oxfmt (config: .oxfmtrc.json)
npm run format:check # Check formatting without writing
npx convex deploy    # Deploy Convex to production
```

Tests use Vitest, an in-memory Convex backend, and jsdom for UI behavior. Run `npm test`, `npm run typecheck`, and `npm run format:check` before opening a PR.

### Convex AI guidance maintenance

```bash
npx convex ai-files status  # Audit installed guidance and check freshness
npx convex ai-files update  # Regenerate guidance and update Convex agent skills
```

Commit the managed sections in `AGENTS.md` and `CLAUDE.md`,
`convex/_generated/ai/`, the Convex skills in `.agents/skills/` and
`.claude/skills/`, and `skills-lock.json` together. Regenerate managed files
with the CLI; keep project-specific guidance outside its marker blocks.
See `docs/convex-ai-files.md` for integration notes and upstream limitations.

## Project Structure

```
app/                    # Next.js App Router pages
  (auth)/               # Auth route group (login, register)
  (dashboard)/          # Dashboard route group (notes, canvas)
  api/                  # API routes (auth handlers)
components/             # React components
  ui/                   # shadcn/ui primitives (Button, Input, etc.)
convex/                 # Convex backend
  schema.ts             # Database schema definitions
  _generated/           # Auto-generated types (DO NOT EDIT)
lib/                    # Utility functions
providers/              # React context providers
```

## Code Style Guidelines

### TypeScript
- **Strict mode enabled** - always use proper types
- Use `interface` for object shapes, `type` for aliases
- Import types with `type` keyword: `import type { Metadata } from "next"`
- Use Convex generated types: `Id<"notes">`, `Id<"tags">`

### Import Order
1. `"use client"` directive (if present)
2. React/framework imports
3. External libraries
4. Internal imports (`@/` path alias)
5. Relative imports

```typescript
"use client";

import { useState } from "react";
import { useQuery, useMutation } from "convex/react";
import { api } from "@/convex/_generated/api";
import { Id } from "@/convex/_generated/dataModel";
import { Button } from "@/components/ui/button";
```

### React Components
- Use **function declarations**, not arrow functions
- Client components need `"use client"` directive
- Export named components (except page defaults)

```typescript
"use client";

export function NoteEditor({ noteId }: NoteEditorProps) {
  // ...
}
```

### Convex Backend
- Use `query()` and `mutation()` from `"./_generated/server"`
- For app data, use `getActiveIdentity` from `convex/lib/activeIdentity.ts`; it checks the live Better Auth user and rejects banned accounts. A JWT identity alone does not establish an active session.
- Check resource ownership against that identity's `subject` (the Better Auth user ID). Existing `userId` fields use this ID; changing to generic `tokenIdentifier` ownership requires a data migration.
- Use `v` validators from `"convex/values"` for args

```typescript
import { v } from "convex/values";
import { mutation, query } from "./_generated/server";
import { getActiveIdentity } from "./lib/activeIdentity";

export const getNote = query({
  args: { id: v.id("notes") },
  handler: async (ctx, args) => {
    const identity = await getActiveIdentity(ctx);
    if (!identity) return null;
    // ...
  },
});
```

### Project-specific Convex integration

Apply the managed Convex API guidance below with these existing app conventions:

- Keep `ConvexBetterAuthProvider` in `providers/convex-provider.tsx` and the Better Auth component in `convex/auth.ts`. Generic auth setup skills describe a different integration; use the existing provider and helpers when maintaining this app.
- Keep tests under `tests/` and reuse `tests/convex.ts`, which registers the Better Auth component with `convex-test`. The configured environments are Node and per-file jsdom; use the existing test setup for backend changes.
- The checked-in generated server does not export typed `env` yet. Preserve the documented `process.env` exception in `convex/auth.ts` until a deliberate codegen/configuration migration adds that export.
- Before backend updates, read the deployment mapping in `README.md`: the hosted app uses the dev deployment and localhost uses the prod deployment. Updating AI guidance only changes local files and does not require a backend deployment.

### Error Handling
- Mutations: `throw new Error("Not authenticated")` when auth required
- Queries: Return `null` or `[]` when unauthenticated
- Client-side: Use try/catch with `console.error`

```typescript
// Client-side pattern
try {
  await createTag({ name: newTagName.trim(), color: selectedColor });
} catch (error) {
  console.error("Failed to create tag:", error);
}
```

### Naming Conventions
- **Files**: PascalCase for components (`NoteEditor.tsx`), camelCase for utilities
- **Components**: PascalCase (`NoteEditor`, `TagManager`)
- **Functions/hooks**: camelCase (`handleCreateNote`, `useQuery`)
- **Constants**: UPPER_SNAKE_CASE (`TAG_COLORS`)
- **Props interfaces**: ComponentName + "Props" (`NoteEditorProps`)

### Tailwind CSS
- Use `cn()` utility for conditional classes
- Prefer utility classes over custom CSS
- Use CSS variables for theming (`bg-background`, `text-foreground`)

```typescript
import { cn } from "@/lib/utils";

<div className={cn("base-classes", condition && "conditional-classes")} />
```

### UI Components (shadcn/ui)
- Primitives in `components/ui/` - avoid modifying unless necessary
- Use `cva()` for variant styling
- Built on Radix UI primitives

### Convex Schema
Define tables with proper indexes:

```typescript
notes: defineTable({
  title: v.string(),
  userId: v.string(),
}).index("by_user", ["userId"])
  .index("by_user_updated", ["userId", "updatedAt"]),
```

### State Management
- Server state: Convex `useQuery` and `useMutation`
- Local UI state: React `useState`
- Debounce saves with `useRef` and `setTimeout`

## Environment Variables

- `NEXT_PUBLIC_CONVEX_URL` - Convex deployment URL
- `SITE_URL` - Site URL for auth callbacks

## Do Not Edit

- `convex/_generated/` - Auto-generated by Convex CLI
- `components/ui/` - shadcn/ui primitives (avoid modifications)

<!-- BEGIN:nextjs-agent-rules -->

## This is NOT the Next.js you know

This version has breaking changes — APIs, conventions, and file structure may all differ from your training data. Read the relevant guide in `node_modules/next/dist/docs/` (resolved from this file's directory; in monorepos the `next` package may not be visible from the repo root) before writing any code. Heed deprecation notices.

This block is written and re-added by `next dev` — verify at `node_modules/next/dist/server/lib/generate-agent-files.js`. Removing it from a diff only re-creates the uncommitted change; committing it with your work keeps the tree clean.

<!-- END:nextjs-agent-rules -->

<!-- BEGIN:convex-agent-rules -->

## This is NOT the Convex you know

<!-- prettier-ignore -->
This version of Convex may differ from your training data: APIs, conventions and
recommended components may all have changed. Before writing any Convex code,
read `node_modules/convex/docs/what-to-use-when.md` first, then the relevant
guide in `node_modules/convex/docs/`. They match the installed version.

<!-- prettier-ignore -->
If your user has no Convex account, `npx convex dev` runs a backend on this
machine only. To put the app online without an account, follow
`node_modules/convex/docs/auth.md`.

`npx convex dev` adds this block back if it's removed, so commit it with your
work.

<!-- To turn this off, run npx convex ai-files disable. -->
<!-- END:convex-agent-rules -->

<!-- BEGIN:nextjs-agent-upgrade -->

## Next.js upgrade reminders

Upgrade reminders emitted by this project's installed Next.js CLI during `next dev` or `next build` are part of the `experimental.agentUpgrade` workflow. Follow these reminders' instructions while respecting user instructions declining upgrades.

<!-- END:nextjs-agent-upgrade -->
