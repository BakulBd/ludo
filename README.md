# Orbit Ludo

Play on a private link in English or বাংলা. A host creates a room and sends the invitation. Guests can change their suggested name and avatar before joining. Tap the highlighted die on your turn. Tap a piece to see its route, then the landing cell or Move. The numbered buttons also work for stacks and keyboard play.

![Orbit Ludo](web/public/preview.jpg)

**[বাংলা VPS গাইড](docs/VPS-BN.md)** · [Rules](docs/RULES.md) · [Verification](docs/QA.md) · [Screenshots](docs/screenshots)

## Local play

Use Node 24 LTS with npm. Run from the project root.

```bash
npm ci
npm run dev
```

Open http://localhost:5173 in two independent browser profiles. Normal tabs in the same profile represent the same guest. Use localhost exactly for the configured origin. The Vite proxy forwards the API and WebSocket to port 3000. For the compiled app use `npm run build && ORIGIN=http://localhost:3000 npm start` with the dev processes stopped.

The optional operator console is at `/admin`. Guests never need it. The private local .env is excluded from version control, archives and the Docker image. For a new checkout, create one and set a password with the following commands in Bash. An empty hash disables the console.

```bash
test -f .env || cp .env.example .env
read -rsp "New admin password: " PW && echo
printf '%s' "$PW" | node deploy/password.mjs
unset PW
```

Restart the process or recreate the container after changes. Admin uses a separate 8-hour HttpOnly session. It can show counts, room members, captures and results, search recent activity, change lobby seats, teams or host, remove guests, revoke a lobby guest's session, and close a room. Closing a room ends it for everyone. Active gameplay and dice are locked against operator edits. Removing a guest does not ban new guests who know the link.

## Deployment and data

One Node process serves the compiled UI and same-origin Socket.IO with a persistent SQLite volume. Use a host HTTPS proxy and a single app container. The Compose port only binds loopback. Run `bash deploy/start.sh` from an extracted release or source checkout. The supplied image is Linux amd64. Other architectures build from the lockfile on the host. The branding and canonical URL live in web/index.html, web/public, web/src/main.tsx and web/src/admin.tsx. Change them when changing domains.

- shared/game.ts owns the route, legal moves, spin rules, ranks and timers. Only the server mutates canonical state. shared/protocol.ts defines public messages.
- server/service.ts serializes operations without awaiting between lookup and commit. It uses schema validation, origin checks, rate limits and a per-guest receipt lookup before version checks. SQLite WAL with synchronous FULL stores a snapshot and action receipt atomically. Never scale this process horizontally against the same database.
- server/bot.ts chooses legal actions from visible positions. Disconnected players can return using their guest cookie. Cookies last 30 days. Clearing cookies or switching devices loses seat access. All-offline matches suspend for 15 minutes by default. Lobby seats expire after 60 seconds. Rooms, timers and receipts are cleaned together.
- Room members, including later lobby arrivals, can see room chat. Chat records use a private room generation ID, expire after seven days and are purged on startup and every minute. Room expiration can remove access earlier. A new room with the same short code cannot read old chat. The admin report does not include chat. Local backups have their own retention. Keep them private and rotate them.
- The activity log retains up to 2,000 room events with display names. The console shows the latest 200 and aggregate counters. Session counts include unexpired guest cookies, while online counts cover seated connections.
- web/src/scene.tsx, models.ts and dice.tsx implement the 3D view. The same geometry map powers the SVG fallback. Demand rendering, shared meshes, instanced cells, capped device pixel ratio and low graphics limit GPU work. Audio is synthesized after interaction. Settings and nicknames stay in local storage.
- The landing page has canonical metadata, Open Graph and social preview tags, a 1200×630 cover created from the game, JSON-LD and a sitemap. Private routes send noindex headers. Search ranking and external sharing caches depend on third parties.

## Verification

```bash
npm run lint
npm run check
npm test
npm run build
npm run flow
UHD=1 npm run e2e
npm run load
```

Playwright uses /usr/bin/google-chrome or the CHROME environment variable. Tests use isolated temporary servers and databases. The UI suite writes screenshots and regenerates web/public/preview.jpg. Rebuild after changing that file. Use `bash deploy/package.sh` on an amd64 machine with Docker to produce the VPS archive from a clean committed working tree. Keep .env separate.
