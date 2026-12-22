# Orbit Ludo

[Play online](https://ludo.cloudclone.io/) · [Launch on Discord](https://discord.com/activities/1583509243405795360) · [Join the Discord server](https://discord.gg/QK9hkfrUhS) · [Game rules](docs/RULES.md)

[![Orbit Ludo gameplay with a rolling die and a capture on the four-colour board](docs/discord/preview.gif)](https://ludo.cloudclone.io/)

Play on a private link. A host creates a room and sends the invitation. Guests can change their suggested name and avatar before joining. Tap the highlighted die on your turn. Tap a highlighted piece to move it. Enable Preview before moving in Settings to inspect a route and confirm by tapping its destination or Move. Large buttons offer one choice per distinct move, including stacked pieces. You can tap any legal piece directly. Disable Auto-move a single choice to play forced moves yourself.

<details>
<summary>See three capture animations</summary>

![Three pieces hop across the board and send opponents back to their yards](docs/discord/captures.gif)


[Watch three captures with sound](docs/capture-preview.mp4) · [Impact](docs/screenshots/capture-strike.png) · [Landing](docs/screenshots/capture-bounce.png) · [Static preview](web/public/preview.jpg)

</details>

Short captures knock the other piece into a single tumble. A move of four or more squares gives it a higher double flip. Captured stacks fan out into their own sockets. By default, one attacker can share a cell with two rivals. A second friendly piece landing there takes both. Larger groups follow the same rule. The same server clock drives the motion and the next decision. Reduce motion keeps every move visible as a gentle slide, with no jumps or flips. Mute stops queued sounds.

**[VPS guide](docs/VPS.md)** · [Deploy with CI/CD](docs/DEPLOY.md) · [Rules](docs/RULES.md) · [Verification](docs/QA.md) · [Screenshots](docs/screenshots)

## Discord Activity

One layout serves every mode (web/src/layout.ts and match.css). Names sit at the corners of the board and the die sits beside whoever plays now. On your own turn it moves to the thumb, and one line says whose turn it is and what to do.

Each online player sees their own home at the lower left. Names and place badges rotate with the colored homes when a spectator changes view. Pass & play keeps the board fixed, with a die at the active seat. The dice button opens a style picker and the gear opens gameplay and display settings.

After a disconnect, reopen the Activity to recover your seat. If you opened a different instance or lost the original tab, **Resume match** can return you to an unfinished game under the same Discord account. When more than one game is available, choose by color and players. Only the account that occupied a seat can recover it.

After leaving a table, choose **Play new game** to host a fresh lobby or **Return to Activity** to go back to the shared table. When friends are still at the original table, send your new **Share room** code or link to the people you want to join. They can enter it under **Join another room** in Discord or open the link in a browser.

[Setup, verification and rollback guide](docs/DISCORD.md) · [Activity artwork](docs/discord) · [Phone lobby](docs/screenshots/discord-lobby.png)

Launch from Discord to join the shared Activity table. **Join another room** sits below **Invite Friends**. A six-character code or private link switches only your seat, and the original room stays intact if the destination is unavailable. On smaller screens, open **Options** to review the settings. A reload in the same tab can restore a private seat when session storage is available. Keep the room code if you plan to close the Activity.

On the website, tap the home board to replay its opening capture. The preview uses the game renderer and pauses after one move. Reduced motion, Battery saver and data saver keep the preview still.

During a match, tap **Change view** (layers) to cycle through **Angled 3D**, **Top view** and **2D board**. You can also select a view directly in Settings. This preference stays on your device. Spectators can tap a player card to rotate the board and tap it again to reset. The card then shows a small eye with the number of spectators on that side. Players see only the number, never who it is. They can also send reactions, which rise from the edge of the board with an eye badge. Devices without WebGL and offline installations with only 2D assets keep the board and die playable in 2D.

Regular web play still uses guest sessions. Rich Presence runs inside the Activity. The optional Discord integration requires a server-side secret and verified proxy requests or instance membership. The public pages are available at `/privacy`, `/terms` and `/discord`. Run `npm run test:discord` after building to exercise the official SDK against a simulated client and a local TLS proxy.

## Find your seat

When playing online, your own yard is at the lower left. Look for **You** beside your name, then match the color and symbol with your pieces. The lit yard, highlighted player and turn banner move together. In a shared local game the board stays fixed.

If you close the tab, reopen the room link in the same browser profile or use **Resume Match** on the home page. With multiple rooms you can pick by code, color and names. Guest cookies last 30 days. A lobby seat is held for 60 seconds. A live match can be reclaimed while it exists, even after the bot takes over. If everyone leaves, the default suspension lasts 15 minutes. Clearing site cookies or ending a private browsing session can prevent recovery.

## Handy extras

- **Quick messages.** Tap a ready-made phrase in the room chat to send it at once.
- **Install the game.** On the website, Settings offers **Install the app** where the browser allows it. It opens in its own window and never appears inside Discord.
- **If the game stops.** A crash shows **Reload and resume**, which returns you to the same match and seat.
- **Announcements and maintenance.** The owner can give a home announcement an end time and plan maintenance. Everyone sees a countdown. New rooms pause for that time and open again by themselves. Open rooms go on.

## One phone

A host who is alone taps **Play with computers** and the match starts at once, with a computer on every free seat. With a friend in the room the host fills the seats and starts by hand. Computers play at Easy, Normal or Hard. A friend who joins before the start takes a computer's seat, and such matches never count for the leaderboard. **Alert me on my turn** in Settings plays a sound, and on the web shows a notification, when your turn comes while you are in another window.

Select **vs Computer** for an offline match against one to three computer players at Easy, Normal or Hard. Any seat on the setup screen can switch between a person and the computer. The board turns to face a single person, and the match ends when every person at the table has finished. Select **Pass & play** to start a shared game for two, three or four players, or two teams of two. Touch an avatar to change it. Edit each name, check the teams and tap Start. The board stays in one orientation. Each turn, the die lights up beside the active player’s name outside the board. Tap it, then tap a piece. There is no clock. Use Home or Back to save and exit. The latest local match is saved in this browser after every roll and move. Starting a new local game replaces it after confirmation if unfinished.

Open the production home page over HTTPS or localhost while online. Wait for **Ready to reopen offline** in Pass & play before disconnecting. Reopen the home address in the same browser and use Resume local. Clearing or evicting browser storage can remove the save or cached game. Local games run entirely on the device. Online rooms, network chat and admin reports require a connection. Both modes offer fullscreen with a compact focus view when browser fullscreen is unavailable.

Quick opening, protected pairs and playing for remaining places are enabled by default. Switch off Quick opening for independent random rolls from the start in a standard match. The host can also block passing over rival pairs. The terms explain that online settings may vary by player and during play. The dice setting for **Everyone** also applies to vs Computer and Pass & play, so browsers receive it. Personal and match settings, intervention history and analytics are restricted to the administrator. See [rules](docs/RULES.md) for the exact policy.

## Standings and board quality

Open the trophy on the home screen, Discord lobby or online result. The board and admin history mark first through fourth place as players finish. The history detail also shows whether a score was recorded. The two members of a winning team share first place. The active player has a highlighted card, a ring on their avatar and a matching marker on the board.

The top 50 and your own rank cover a rolling seven days of completed online matches. Classic uses four pieces per player. Sprint is a shorter individual game with two pieces each. The host picks **Full game** or **Sprint** in the lobby. Both forms of 2v2 count under Teams. The trophy on a completed match opens its own category. Admin filters use the same categories and distinguish ranked players from hidden players or those still below the minimum. Each winner gets three points. In ranked individual games each other finisher receives one point per player below them. Points break ties when sorting by wins, and wins break ties when sorting by points. Equal results share a rank. The list shows the rank, photo, name and points, and nobody can be tapped. Discord players appear with their display name and profile photo, web guests with their nickname and avatar. A player has one name in every category: the last one they used. Scores from before names were shown get the saved username or nickname at the first start, and the display name and photo when that player next opens the game. **Hide me** switches to a made-up name and picture at once and keeps the rank. The Discord ID, server and room never appear. Photos are small copies under a random address, removed with the last score. This is a friendly leaderboard. Room presets and temporary automatic turns are allowed. Each player must roll manually at least once. Test sessions, awarded victories, unfinished or abandoned matches and fully automated seats are excluded. The first upgrade restores verifiable results still in the seven-day archive when collection settings are untouched. It preserves the original finish time and never replays on subsequent boots. Local matches keep their own results on the device.

The owner can pause collection, change sorting and minimum games, hide or restore players, and restart scoring without deleting match history. **Restore 7 days** restores the rolling window. **Room defaults** sets the rules for new online lobbies. A host can restore those rules in Advanced settings. A live dice reset resolves the current personal default first, then the server default, then equal weights. An explicit Equal override still works for one match.

The 3D renderer sizes its buffer to the board and screen density. It keeps antialiasing even if Discord reports a low CPU count. A serious or critical thermal event temporarily reduces load. When the client reports normal temperature it restores the previous preference.

## Run locally

Use Node 24 LTS with npm. Run from the project root.

The Rust background renderer ships as `web/src/sky.wasm`. The normal client and single-container builds use that file directly. After editing `web/src/sky.rs`, rebuild it with `rustup target add wasm32-unknown-unknown` and `bash deploy/build-sky.sh` on the development machine. The release used rustc 1.100.1. Run `node --test tests/sky.test.ts` to compare the output with the JavaScript fallback.

```bash
npm ci
npm run dev
```

Open http://localhost:5173 in two independent browser profiles. Normal tabs in the same profile represent the same guest. Use localhost exactly for the configured origin. The Vite proxy forwards the API and WebSocket to port 3000. For the compiled app use `npm run build && ORIGIN=http://localhost:3000 npm start` with the dev processes stopped.

The offline cache is enabled only in the compiled build.

The optional operator console is at `/admin`. Guests never need it. The private local .env is excluded from version control, archives and the Docker image. For a new checkout, create one and set a password with the following commands in Bash. An empty hash disables the console.

```bash
test -f .env || cp .env.example .env
read -rsp "New admin password: " PW && echo
printf '%s' "$PW" | node deploy/password.mjs
unset PW
```

Restart the process or recreate the container after changes. Admin uses a separate 8-hour HttpOnly session. It survives a restart and ends when the password changes.

The panel has eight sections, and each has its own address and loads only its own data:

| Section | What it is for |
| --- | --- |
| Overview | Player reports, problems and other things that need attention, who is online, 30-day charts, player sources and all-time numbers |
| Live rooms | Every open room with seats, connection, spectators and all controls |
| Players | Who is online, everyone from the last seven days, banned players, and one page per player |
| History | All matches of the last seven days |
| Chat | Room messages of the last seven days |
| Leaderboard | Scoring, hiding a player and replacing a name |
| Settings | New rooms, the home announcement, room defaults and saved dice settings |
| System | Server health, staff sign-ins with **Sign out everywhere**, the activity log and exports |

A player page shows the matches, messages, dice, connection and leaderboard status of one person, with every action for them. The sign-in log keeps the time, the result, the browser and a code for the network for 30 days, never the address or the typed name. In the report, a match that only uses a saved dice setting counts as normal. **Admin adjusted** means someone changed the match itself.

Players and spectators can report somebody from the player’s card or their picture in the chat, with one of four fixed reasons. Reports and problems appear under **Needs attention** on the Overview, with a count in the menu, until you mark them as done. Problems are server errors, crashes on a player’s device, five failed staff sign-ins within 15 minutes, high memory and a last backup older than 36 hours. They contain no names, messages, room codes or addresses, and are kept for 30 days.

**Ban** on a player page lasts 1, 7 or 30 days or has no end. The player leaves their room at once, sees the reason and the end, and can still play on their own device. A Discord ban follows the account. A web guest gets around a ban by clearing cookies. The panel keeps a one-way identifier and the name. Erasing the player removes the name and keeps the ban.

To get reports and problems in a private Discord channel, create a webhook in the channel’s settings and set it as `ADMIN_ALERT_WEBHOOK` in the server’s `.env`. Messages have fixed words and counts only, at most once an hour for the same thing. The GitHub workflow **Site check** also asks the live site for `/health` from outside. It fails only when three different machines get no answer. It is planned twice an hour, but GitHub starts such runs only when it has room, so there can be hours between two of them. Add the same webhook as the repository secret `ADMIN_ALERT_WEBHOOK` to hear about an outage in Discord too. Start the workflow by hand with **practice** ticked to try the alert.

The panel can change lobby seats, teams or host, remove guests, revoke a lobby guest's session, and close a room. Admins can also export a JSON report, pause new room creation, post a home announcement, lock or unlock a lobby, shuffle teams, set lobby rules, mute chat and reactions for a seat, and clear a room’s chat. Confirm the room and player before taking action. Closing a room ends it for everyone. Live match controls allow color exchanges, per-player dice weights and a declared winner. Use **Settings** to save a dice setting for everyone, in all games, or for one online player. The admin report tracks actual rolls, moves, bonus turns, automatic rolls and missed moves. Pick a face for a direct percentage with equal sharing across the other five, or adjust all six relative weights. Check the preview before saving.

On the web or in a Discord Activity, use **Join another room** or **Join Room** and select **Watch match**. The eye button lists who is watching, with their place in line for the next match, and a private viewing link. The host can remove a spectator or switch off their emojis there. A host can switch viewing off immediately, including during play. A locked room also blocks public viewers. Up to 32 spectator connections can watch the board, results, rolls and player reactions without using a seat or receiving room chat. Only seated players can send chat, reactions, moves or rematch votes. A spectator connection does not extend room life.

**Spectate & chat** opens a read-only 3D or 2D board and room feed in the dashboard. The authenticated event stream has its own session and never appears as a player or changes room lifetime. The admin can start a ready lobby, pause for up to 60 seconds, resume, reset a decision clock, mute all seats and remove messages. **Chat** searches up to seven days of in-game chat by saved name, room code or text, including closed rooms. It excludes Discord messages. Chat bodies are omitted from reports and moderation logs.

**History** covers the last 1, 3 or 7 days of online play. Search by room code, guest, Discord username, verified launch server or source. Choose a player to open the page about them. It covers games with the same guest session or Discord account. Each rematch has its own record. The player list, board, statistics and results stay available for seven days after finish or closure. Each recorded turn and message expires after seven days. Removing a message also removes it from the match view. Messages from before the upgrade remain in **Chat** until expiry. Earlier moves cannot be reconstructed. Offline games stay on the device.

The source dashboard counts new seats by day over 30 UTC days. Reconnecting a seat does not add another arrival. Browser referrers and tagged links are hints. Direct includes unreported sources. The server verifies Discord accounts. The live admin directory shows the Discord handle and user ID. With permission, it matches only the verified launch guild and supports filtering by server. Numeric IDs stay out of the CSV. Channel names are never requested. Keep exported player reports private.

The server panel shows the admin HTTPS round trip, median and P95 of current WebSocket replies, CPU, memory, event loop utilization and peak connections. Expand a player’s ping to see the fastest tab in that room, the last 12 samples, average, jitter and timeouts. Measurements stay in memory and stop refreshing shortly after the dashboard stops polling. Use the slow connection, Discord and team filters to narrow rooms. Players CSV includes all seats in matching rooms. Keep downloads private. Changes are logged. See [custom match rules](docs/RULES.md#custom-online-matches). Removing a guest does not stop them from coming back. Use **Ban** for that.

## Deployment and data

**Recommended:** [docs/DEPLOY.md](docs/DEPLOY.md) installs everything in one removable folder, `/opt/orbit-ludo`, and sets up GitHub Actions to test, publish to GHCR and deploy `main` with automatic rollback. The manual archive steps below remain for servers without GitHub access.

One Node process serves the compiled UI and same-origin Socket.IO with a persistent SQLite volume. Use a host HTTPS proxy and a single app container. The Compose port only binds loopback. Run `bash deploy/start.sh` from an extracted release or source checkout. The supplied image is Linux amd64. Other architectures build from the lockfile on the host. The branding and canonical URL live in web/index.html, web/public, web/src/main.tsx and web/src/admin.tsx. Change them when changing domains.

- shared/game.ts owns the route, legal moves, spin rules, ranks and timers. Only the server mutates online match state. web/src/local.ts runs the same engine for shared-device games using Web Crypto and rejection sampling. shared/protocol.ts defines public messages.
- server/service.ts serializes operations without awaiting between lookup and commit. It uses schema validation, origin checks, rate limits and a per-guest receipt lookup before version checks. SQLite WAL with synchronous FULL stores a snapshot and action receipt atomically. Never scale this process horizontally against the same database.
- shared/ai.ts scores each legal move for progress, captures, threats from rival pieces up to twelve cells behind, safety and pressure on rivals. It sees only the board and the current die. Computer seats use it at the chosen level. server/bot.ts plays the Hard level for disconnected and timed-out players. Disconnected players can return using their guest cookie. Cookies last 30 days. Clearing cookies or switching devices loses seat access. All-offline matches suspend for 15 minutes by default. Lobby seats expire after 60 seconds. Rooms, timers and receipts are cleaned together.
- Administrators and room members, including later lobby arrivals, can see room chat in the lobby, during play and on the result screen. Tap the turn indicator to return from chat. An unsent draft stays in memory until you leave the room, close the tab or reload. New messages include a room-specific sender hash in SQLite for private attribution. Clients only see whether the message is theirs and a short identifier that matches the sender to a seat in this room, which **Mute for me** uses. The server upgrades older tables on startup and leaves earlier messages unattributed. Chat records use a private room generation ID, expire after seven days and are purged on startup and every minute. Room expiration can remove access earlier. A new room with the same short code cannot read old chat. The admin report does not include chat. While watching a room, the owner can write to it and react as **Orbit staff**. These messages carry a shield badge that no nickname can copy. Local backups have their own retention. Keep them private and rotate them.
- The activity log retains up to 2,000 room events with display names from the last seven days. The console shows the latest 200 and aggregate counters. Session counts include unexpired guest cookies, while online counts cover seated connections.
- web/src/scene.tsx, models.ts and dice.tsx implement the 3D view. The same geometry map powers the SVG fallback. Finished pieces stay in their own colour’s triangle. Choose **View board** in the standings to see the last position and **Results** to return. The board uses a shared enamel texture, baked neck shading, layered contact shadows and faceted stars. WebGL scales the pixel ratio with the visible board size. Resolution goes up to the screen's own 3× and is capped at 2048 pixels per side, or 1152 on Battery saver. web/src/quality.ts decides how much to draw. **Auto** runs at 60 fps and eases off only when the phone is hot: frame rate first, costly effects second, resolution last. **Ultra** holds the full look on a hot phone and eases off only at critical heat. Both return by themselves, one step at a time, after cooling. 90 and 120 fps appear only after the device has proved it can hold them. Nothing is drawn while the board is still. Reactions mix four [bundled recordings](docs/AUDIO.md) with synthesized Web Audio cues after interaction. Settings and nicknames stay in local storage.
- Vite precompresses the hashed JS and CSS with Brotli and gzip. Express selects the best supported encoding and keeps an uncompressed fallback. A fresh home navigation tries the server for up to 2.2 seconds before using the installed shell. The landing page has canonical metadata, Open Graph and social preview tags, a 1200×630 cover created from the game, JSON-LD and a sitemap. Private routes send noindex headers. Search ranking and external sharing caches depend on third parties.

## Verification

After building, run `npm run test:render` to measure a four-player capture at a fixed point in each animation. It counts WebGL calls on the board canvas, checks that the table texture stays cached and verifies that drawing stops when the pieces settle. Set `SHOTS` to a folder to save the frames. Frame rate depends on the device and display.

```bash
npm run lint
npm run check
npm test
npm run build
npm run flow
npm run test:capture
npm run test:local
npm run test:views
npm run test:render
npm run test:recovery
npm run test:mobile
npm run test:screens
npm run test:chat
npm run test:pairs
npm run test:table
npm run test:dice
npm run test:tap
npm run test:skins
npm run test:feedback
npm run test:finish
npm run test:opponent
npm run test:standings
npm run test:audience
npm run test:company
npm run test:sound
npm run test:sprint
npm run test:discord
npm run test:safety
npm run test:polish
npm run test:audit
UHD=1 npm run e2e
npm run load
```

Playwright uses `/usr/bin/google-chrome` or the `CHROME` environment variable. Run `THREE=1 npm run test:local` for the 3D pass-and-play screenshots. Install additional engines with `npx playwright install --with-deps firefox webkit`. For example, run `ENGINE=firefox npm run test:mobile` or `ENGINE=webkit npm run test:recovery`. The local, recovery, table, screens and mobile tests accept either engine. Set `SHOTS=/tmp/orbit-screens npm run test:screens` to save the responsive page gallery. Run `THREE=1 npm run test:table` to exercise the 3D die and touch selection from all four sides. Tests use isolated temporary servers and databases. The UI suite writes screenshots and regenerates web/public/preview.jpg. Rebuild after changing that file.

`npm run test:audit` opens every page, dialog and match state at sixteen window sizes and in a simulated Discord window, presses every button it finds and fails on script errors, buttons that do nothing, a main button that is out of sight, overflow, cut-off or overlapping text, small touch targets, missing labels and low contrast. Split it to go faster, for example `GROUP=online PART=1/3 npm run test:audit`. `SHOTS` saves the pictures.

Use `bash deploy/package.sh` on a Linux amd64 machine with Docker to build the VPS archive from the current source. Keep .env separate.
