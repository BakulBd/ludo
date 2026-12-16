# Local verification

Node 24.21, Linux amd64, Chrome via Playwright and software WebGL, Docker Engine 29.1 and Compose 2.40. All tests ran locally. No VPS, DNS or live TLS changes were made.

| Check | Observed |
| --- | --- |
| TypeScript, lint, production build | Passed. Vite reports non-fatal module directive warnings for client-only icon imports. |
| npm test | 21 passing tests, including 120 seeded complete simulations, pair protection, ranking, partner handoff and eight-piece victory, all switches, four routes, concurrent joins, stale/duplicate actions, admin, bot takeover, chat isolation and expiry. |
| Recovery | Independent Socket.IO connections, duplicate tab, suspended timer, crash checkpoint between roll and move, timeout collision and new rematch ID. SQLite tests use a private test database. |
| npm run flow | Two separate Chrome contexts created and joined a live game, sent Bengali chat, rolled, reloaded with a pending six, saw chat again, reacted, confirmed a move and compared both screens. The last run reached this in five total rolls across both players. This test uses SVG for a fast independent check. |
| UHD=1 npm run e2e | Production frontend, four contexts through an invitation to Teams, admin sign-in, WebGL loss, touch picking at four rotations, stacks, settings, Bengali persistence, top view, dice faces 1–6, preview and results. No browser error assertions or tested game-layout overflows remained. |
| Docker | Built one image, checked secure session attributes, health, private reports, room creation via WebSocket and preview image. Online backup, restore, second health check and container removal passed on a disposable test volume. |
| npm run load | Local loopback, Ryzen 5 PRO 5650U, 12 logical CPUs. 20 four-player rooms, 80 independent clients, four synchronized bursts of 20 accepted game commands, SQLite WAL and FULL sync. Setup about 430 ms. Median acknowledgement 13.4 ms, p95 23.7 ms, maximum 24.1 ms. Combined server and load driver RSS about 134 MiB. This sample ran while the browser suite was active. It is not a capacity estimate. |

Screenshots are in [screenshots](screenshots). Viewports include 320×568, 360×800, 390×844, 768×1024, 844×390, 1440×900 and a 4096×2304 landing page. Rare game states and six specific die orientations use isolated database checkpoints in tests/browser.ts. There is no game endpoint for setting die outcomes. The end-to-end browser checks are distinct from complete matches simulated in the pure engine.

The first visual pass found a canvas height issue, square socket shadows and a die covering a pawn. Subsequent checks caught narrow headers, overflow on a small phone, and control overlap after chat was added. The saved screenshots are after corrections.

No physical handset, hardware frame rate, audio quality over phone speakers, production proxy, external sharing crawler or public latency was measured. Target rendering rates are 60 fps on capable devices and 30 fps on lower-end phones. Use the two-device procedure in [VPS-BN](VPS-BN.md) and actual browser performance tracing before drawing device or capacity conclusions.
