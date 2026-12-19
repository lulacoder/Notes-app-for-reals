# Noteworthy

A beautiful, modern note-taking app built with Next.js and Convex. Capture your thoughts, organize your ideas, and stay productive.

![Noteworthy](public/logo.png)

## Features

- **Rich Text Editor** - Write notes with markdown support and beautiful formatting
- **Real-time Sync** - Your notes sync instantly across all devices
- **Tags & Organization** - Organize notes with tags for easy filtering
- **Quick Search** - Find any note instantly with fuzzy search
- **Dark Mode** - Easy on the eyes with automatic theme switching
- **Trash & Recovery** - Accidentally deleted? Restore from trash
- **Version History** - View and restore previous versions of your notes
- **PWA Support** - Install on mobile for a native app experience

## Tech Stack

- **Frontend**: Next.js 16.4.0, React 19.3.0, React Compiler, TailwindCSS
- **Backend**: Convex (real-time database)
- **Authentication**: Better Auth
- **UI Components**: shadcn/ui

## Getting Started

### Prerequisites

- Node.js 22.12+ or Node.js 24
- npm or yarn
- A Convex account (free tier available)

### Installation

1. Clone the repository:
   ```bash
   git clone https://github.com/lulacoder/Notes-app-for-reals.git
   cd Notes-app-for-reals/notes-app
   ```

2. Install dependencies:
   ```bash
   npm install
   ```

3. Set up environment variables:
   Create a `.env.local` file with your Convex and auth credentials:
   ```
   CONVEX_DEPLOYMENT=your-convex-deployment
   NEXT_PUBLIC_CONVEX_URL=your-convex-url
   BETTER_AUTH_SECRET=your-auth-secret
   ```

4. Run the development server:
   ```bash
   npm run dev
   ```

5. Open [http://localhost:3000](http://localhost:3000) in your browser.

### Checks and backend updates

```bash
npm run lint -- --max-warnings=0
npm run format:check
npm run typecheck
npm test
npm audit --omit=dev
npm run build
```

Tests run against an in-memory Convex database. Configure `NEXT_PUBLIC_CONVEX_SITE_URL` for the auth proxy and `SITE_URL` on the Convex deployment for auth callbacks. Keep `BETTER_AUTH_SECRET` on the backend deployment.

This project intentionally uses the Convex **dev deployment for the hosted app** and the **prod deployment for localhost**:

| Frontend | Convex deployment | Backend `SITE_URL` |
| --- | --- | --- |
| `https://notes-app-liart-eight.vercel.app` | Dev: `calculating-seal-739` | `https://notes-app-liart-eight.vercel.app` |
| `http://localhost:3000` | Prod: `dapper-lemming-169` | `http://localhost:3000` |

Local `.env.development.local` and `.env.production.local` must point `NEXT_PUBLIC_CONVEX_URL` and `NEXT_PUBLIC_CONVEX_SITE_URL` at `dapper-lemming-169`. The hosted frontend points these variables at `calculating-seal-739`. Frontend env files do not change Convex's backend `SITE_URL`; set that separately on the named deployment. Selecting the wrong deployment or changing its `SITE_URL` to the other frontend's origin causes `403 INVALID_ORIGIN`.

Email sign-in, Google sign-in initiation, and email sign-up each allow three attempts per visitor IP before a ten-second cooldown. Before deploying, set the same random server-only `AUTH_PROXY_SECRET` on Vercel and its matching Convex deployment (for example, generate one with `openssl rand -hex 32`). The Next.js proxy uses Vercel’s visitor address, and Convex verifies the proxy credential before using that address. Localhost, direct requests, and proxies with a missing or mismatched secret share a fallback limit per endpoint. Release this change secret first, then the Vercel frontend, then Convex, so hosted visitors never share that fallback limit.

Private links send signed-out visitors to `/login?next=...`. Sign-in and sign-up preserve that destination, and active sessions skip both auth pages. Return paths are limited to notes, canvases, boards, and admin pages. Session checks read the live user on each server request, with request-local deduplication. Signing in or out starts a fresh page request to discard private client route caches.

See [the Next.js 16.4 upgrade notes](docs/next-16-4-upgrade.md) for caching behavior, authentication safeguards, and the required backend-first release order.

## Usage

1. **Create an account** - Sign up with your email
2. **Create notes** - Click the + button to create a new note
3. **Organize with tags** - Add tags to categorize your notes
4. **Search** - Use `Ctrl/Cmd + K` to quickly search all notes
5. **Dark mode** - Toggle theme in the header

## Canvas

An infinite board for sticky notes, text, drawings, shapes, arrows, mind maps, and your own notes.

- **Move around** - Scroll or drag with Space to pan, pinch or `Ctrl/Cmd` + scroll to zoom, `Shift` + `1` to see everything
- **Add things** - Pick a tool from the dock, double-click to type anywhere, or drag a note in from the sidebar
- **Connect** - Drag the dots around a selected object, or use the arrow tool between two objects
- **Find** - `Ctrl/Cmd` + `F` searches the board and flies to the result

Press `?` on a canvas for every shortcut.

## Contributing

Contributions are welcome! Feel free to open issues or submit pull requests.

## License

MIT License - feel free to use this project for your own purposes.

---

Built with ❤️ by [lulacoder](https://github.com/lulacoder)

### Offline notes

Open the production build online once and sign in. Noteworthy saves your note titles and the text of notes you open on that device. You can then reopen the site or a note URL offline, edit the text, and close the tab after “Saved on this device” appears. A note whose body has never been opened is labeled “Available online.” Images hosted on the network still require a connection.

When the app is open and your account reconnects, pending edits sync to Convex. If the note also changed elsewhere, you can review the offline draft and choose which version to keep. Sign-out hides the account’s local notes. Clearing site data removes them, including pending edits.

To exercise offline startup locally, use `npm run build` and `npm start`. The production service worker caches the offline editor on localhost or HTTPS.
