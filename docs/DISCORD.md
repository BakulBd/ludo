# Orbit Ludo · Discord Activity

This guide covers app `1583509243405795360` on `https://ludo.cloudclone.io`. The code and the Developer Portal settings are separate. Do not publish the Activity until the owner has finished the Portal steps. The browser game works without Discord.

## Start playing

[Open Orbit Ludo in Discord](https://discord.com/activities/1583509243405795360) or [add it to Discord](https://discord.com/oauth2/authorize?client_id=1583509243405795360). If the browser says Discord App Launched, choose Continue to Discord. Inside the Activity, use Invite Friends. To bring in a friend from the web, share the private room link with Copy link.

[How to play](https://ludo.cloudclone.io/discord) · [Web game](https://ludo.cloudclone.io/)

On 19 December 2026 the real Activity was started from the direct link in Discord Web with a signed-in account. A guest in a second browser joined the same room and played a two-player match. Dice results and turns matched on both sides, and reopening the guest page returned to the same seat and turn. No invitation was sent to anyone else.

## Spectators and invitations

Under **Join another room**, enter a code or link and choose **Watch match** to leave the current lobby and watch another room. If the target room cannot be opened, the old seat stays. New visitors can watch from the Activity when a match has started or the room is full. A reload uses a temporary marker tied to that person, room and Activity. A spectator's Rich Presence never shows a room code or a player seat.

Spectators can send reactions. These rise from the edge of the board with an eye badge, so they never look like a player's own. Up to three per person every four seconds and eight per room every four seconds are shown. Room chat stays with the players and moderators.

Tap a player's card to see the board from their side. Tap again to go back. Everybody sees how many spectators chose that player, without names. The eye button has the spectator link. **Share** offers the private link. **Copy link** follows browser permissions. Without permission, select the text to copy it, or open it in a browser. **Invite Friends** uses Discord's own invitation window. After joining a different web room, it shows that room's link.

## Production settings

| Setting | Saved value |
| --- | --- |
| Activity URL Mapping | `/` → `ludo.cloudclone.io` |
| OAuth2 Redirect | `https://ludo.cloudclone.io/discord` |
| Install | User Install and Guild Install, `applications.commands` |
| Launch | Discord-managed `launch`, type 4, handler 2 |
| Platform | Web, iOS and Android enabled. Phone and tablet orientation Unlocked |
| Maximum Participants | 36: four player seats and up to 32 spectator connections. The host can turn spectators off. |
| Proxy Authentication | Enabled |
| Rich Presence | `orbit_ludo` asset and the invitation cover |

Direct HTTPS, WSS upgrades from both origins, and the page and Engine.IO connection through Discord's real proxy were checked. A real Activity was opened from the Orbit Ludo server to check a web guest joining, reloading and leaving, and a separate spectator connection. The authorized admin report showed the right username, account ID and server, and no channel information. A local test parent also started the SDK through the real proxy to check the cancelled-permission path. Authorization, native invitations and profile status still need a separate check with two real Discord accounts. The app owner's identity verification and acceptance of the declarations are not part of any automated test.

## Support server

[Join the Orbit Ludo server](https://discord.gg/QK9hkfrUhS). Read the rules in **#rules**. Regular members can only read that channel. Start a game from **#play-ludo**, look for players in **#find-players** and use **#support** for general help. For private reports or data removal, use the [contact form](https://www.bakul.tech/contact). Do not post personal information or room links in chat.

### Set up the support server

`npm run discord:setup` prepares the server: the channels Start here, Play, Community and a private Staff area, a Moderator role, five AutoMod rules, stricter defaults for new members, the welcome screen, starter posts with buttons, and the webhook for game alerts. It only adds what is missing. Your own channels, topics, posts and rules stay, nothing is ever deleted, and a second run changes nothing. The default categories of a new server get new names, the channels are put in order, and a topic in Bangla is replaced because the game is in English only.

1. In the Portal, open [Bot](https://discord.com/developers/applications/1583509243405795360/bot) and choose **Reset Token**. The game does not use this token unless `DISCORD_BOT_TOKEN` is set on the server.
2. Save it in a private file on your own computer. Nothing appears while you paste.
   ```sh
   mkdir -p ~/.config/orbit-ludo && (umask 077; read -rsp 'Bot token: ' t && printf '%s' "$t" > ~/.config/orbit-ludo/bot-token)
   ```
3. Run `npm run discord:setup`. If the bot is not in the server yet, open the [invitation for the setup](https://discord.com/oauth2/authorize?client_id=1583509243405795360&scope=bot&permissions=2045234113779&guild_id=1583552459740020831&disable_guild_select=true). It never asks for Administrator. Read the plan.
4. Run `npm run discord:setup -- --apply`. The alert webhook is saved in `~/.config/orbit-ludo/alert-webhook`. Put it into `ADMIN_ALERT_WEBHOOK` as described in the [VPS guide](VPS.md).
5. Delete the token file and choose **Reset Token** once more, so the token that was used no longer works.

Give trusted people the Moderator role in Discord. They can remove messages, time out and kick members, and read the Staff area. AutoMod does not check them.

## Discovery profile

The [Discovery Settings](https://discord.com/developers/applications/1583509243405795360/discovery/settings) page uses the Orbit Ludo support server and English, US. It links to [Play Orbit Ludo](https://ludo.cloudclone.io/), [GitHub](https://github.com/BakulBd/ludo), [Support](https://www.bakul.tech/contact), [How to play](https://ludo.cloudclone.io/discord) and the [cover](https://ludo.cloudclone.io/preview.jpg).

**Summary**

Play free 3D Ludo with 2–4 players. Start a private Classic or 2v2 game, invite web friends or watch live. No ads.

**Expanded description**

```markdown
## Bring friends to the same board
Open Orbit Ludo in Discord and choose **Invite Friends**, or share a private link with someone playing on the web. Already have a room? Choose **Join another room** and paste the code or invite link.

## Choose your match
Play Classic with two to four players or team up for 2v2. Check the rules in the lobby. When your color lights up, tap the die and then a piece.

## Watch with friends
Open a spectator link or choose **Watch match** with a room code. Up to 32 spectators can follow the board and reactions. Room chat stays with the players. Keep your links private.

## Come back to your seat
If your connection drops, a bot can take your turns until you return. Switch between 3D and 2D boards at any time.
```

[Visualizer](https://discord.com/developers/applications/1583509243405795360/rich-presence/visualizer) shows a preview. The game sends the profile status through the [Embedded App SDK](https://docs.discord.com/developers/rich-presence/using-with-the-embedded-app-sdk). Open seats are shown only for a lobby in the same Activity. Players and spectators have different statuses. Room codes, channels, IDs, private links and join secrets are never sent. Discord decides who sees Join or Ask to Join. Use Invite Friends in the lobby when needed.

[Claim Game](https://docs.discord.com/developers/platform/claim-your-game) is a separate process for published Steam games. An Activity does not need it.

## App information

Review these values on the [General Information](https://discord.com/developers/applications/1583509243405795360/information) page before publishing.

| Field | Value |
| --- | --- |
| Name | Orbit Ludo |
| Description | Play free 3D Ludo with friends on Discord and the web. Start a private Classic or 2v2 match for 2–4 players, watch live, and return to your seat after a disconnect. No extra signup or ads. |
| Tags | Ludo, Board Games, Multiplayer, Casual, Strategy |
| Terms of Service | https://ludo.cloudclone.io/terms |
| Privacy Policy | https://ludo.cloudclone.io/privacy |
| Install Link | https://discord.com/oauth2/authorize?client_id=1583509243405795360 |
| Help for starting Discord from the web | https://ludo.cloudclone.io/discord |
| Icon and Rich Presence asset | [orbit_ludo.png](discord/orbit_ludo.png) · 1024 × 1024 · asset key `orbit_ludo` |
| Activities → Art Assets | [Cover](discord/cover.png) and [Background](discord/background.png) · 1600 × 900 |
| Profile banner | [banner.gif](discord/banner.gif), animated, 1360 × 480. [banner.png](discord/banner.png) is the still version. A server banner needs boosts |
| Video Preview | [preview.mp4](discord/preview.mp4) · 640 × 360 · under 10 seconds |

The Privacy and Terms pages cover the web game and the Activity, profiles, chat, admin powers, data removal and reporting abuse. Reports and removal requests go to the [private contact form](https://www.bakul.tech/contact). Before publishing, check the operator, contact form, dates, retention periods and applicable law. Add the two public links to the Portal once they return 200 over HTTPS without signing in.

## Ownership and verification

1. No transfer is needed if the right team already owns the app. Otherwise create or choose a team you control in [Developer Teams](https://discord.com/developers/teams), then confirm the transfer from the current owner's account in General Information → Change Owner. First review which apps team members will see. [Discord Teams](https://docs.discord.com/developers/topics/teams#adding-apps-to-a-team)
2. Every member, including the owner, must verify their email and enable [2FA](https://support.discord.com/hc/en-us/articles/219576828-Setting-up-Two-Factor-Authentication). Keep the backup codes.
3. Review the app name, description, commands, translations and role connection metadata. The name Orbit Ludo and the default Launch are enough. Do not create metadata you do not need. The Portal shows which requirements are still open.
4. Finish the Installation, Activity and test steps below. The team owner then opens [App Verification](https://discord.com/developers/applications/1583509243405795360/verification-onboarding) and completes identity verification. Changing the name or owner after verification may need Discord support.
5. The owner personally reviews the [Developer Terms](https://support-dev.discord.com/hc/en-us/articles/8562894815383-Discord-Developer-Terms-of-Service) and [Developer Policy](https://support-dev.discord.com/hc/en-us/articles/8563934450327-Discord-Developer-Policy) and accepts them if they apply. Choose Verify App when every requirement is met. [Discord's verification guide](https://support-dev.discord.com/hc/en-us/articles/23926564536471)
6. After verification and private testing, complete the Discovery requirements, profile, support details and cover, then choose Enable Discovery. The listing may take time to appear. [Discovery guide](https://docs.discord.com/developers/discovery/enabling-discovery)

## Installation and Activity

- In [Installation](https://discord.com/developers/applications/1583509243405795360/installation), enable User Install and Guild Install. Choose **Discord Provided Link** for the Install Link and `applications.commands` in both Default Install Settings. Save, then compare the link with the one above. No Administrator permission is requested. [Install link](https://docs.discord.com/developers/resources/application#install-links)
- In [OAuth2](https://discord.com/developers/applications/1583509243405795360/oauth2), keep `https://ludo.cloudclone.io/discord` under Redirects. It is this app's only registered redirect URI. Inside the Activity the SDK receives the authorization result and returns to the game by itself. Web guests do not need Discord OAuth. The game asks for `identify` and `rpc.activities.write`. When started from a server it also asks for the optional `guilds` permission. One result is requested from the [Discord API](https://docs.discord.com/developers/resources/user#get-current-user-guilds), starting just before the signed `guild_id` or the server ID of the verified Activity instance. The name and server ID appear only in the admin's active list, and only if the ID matches. The game works if permission is refused or the check fails. Channel names are not read. Discord chat and private messages are not collected. The default install scopes are separate. [Discord Activity setup](https://docs.discord.com/developers/activities/building-an-activity)
- In [Activities → Settings](https://discord.com/developers/applications/1583509243405795360/embedded/settings), enable Activities and the available options for Web, Desktop, iOS and Android. Keep the default Entry Point **Launch** and Discord's own Activity launch handler. No interactions endpoint or Gateway process is needed.
- In [URL Mappings](https://discord.com/developers/applications/1583509243405795360/embedded/url-mappings), add one root mapping: prefix `/`, target `ludo.cloudclone.io`. Do not put a protocol, path or 5050 in the target. Use a private staging hostname first if you have one. Do not delete a mapping you do not recognize. `/assets/`, `/portraits/`, `/api/discord/exchange` and `/socket.io/` all use the same origin. [Discord networking](https://docs.discord.com/developers/activities/development-guides/networking)
- Enable **Proxy Authentication** with the server's Public Key method. This feature is in beta. The signature verifies the app, user and channel. It has no instance ID, so the room is chosen by the SDK instance ID inside the verified channel. To verify membership of a specific instance as well, use a server-only bot token from the same app. A bot token is required when Proxy Authentication is unavailable. With a bot token set, membership is always checked, and a signature must also be valid if one is sent. Unknown identities are refused. [Discord multiplayer verification](https://docs.discord.com/developers/activities/development-guides/multiplayer-experience)
- In [Activity Art Assets](https://discord.com/developers/applications/1583509243405795360/embedded/assets), add the cover, background and video above. Name the PNG `orbit_ludo` under Rich Presence → Art Assets. Playing Orbit Ludo comes from the app name. Room codes, invitation URLs and OAuth data never go into presence. Discord decides whose profile shows Join or Ask to Join. [Rich Presence](https://docs.discord.com/developers/rich-presence/using-with-the-embedded-app-sdk)

## Server environment

Reset any client secret that was ever published on the Portal's OAuth2 page. Put the new one only in the server's private `.env` and leave the other settings in that file alone. Never put a secret, ID key or bot token in chat, the client, CI build arguments or an archive.

| Variable | Use |
| --- | --- |
| DOMAIN, APP_PORT | `ludo.cloudclone.io`, `5050`. Docker listens on a local port only |
| DISCORD_CLIENT_ID | `1583509243405795360` |
| DISCORD_PUBLIC_KEY | `08f4a1580e5c49cbc95b8921148de9f47212b37cf8f22a202d539fde9ae133d8` |
| DISCORD_CLIENT_SECRET | The new OAuth2 secret. When empty, the web game works and the Activity is off |
| DISCORD_ID_KEY | Create it with `openssl rand -hex 32` before the first start. Keep it safe and permanent. When empty, the client secret creates the one-way identity. Changing the key breaks the match with earlier seats and rooms |
| DISCORD_BOT_TOKEN | Optional. Recommended for verifying members of a specific instance. Leave empty if not needed |
| ADMIN_USERNAME, ADMIN_HASH | Keep the current admin settings. Change any password that was shared before |

Run `chmod 600 .env`. Use an encrypted disk and limited access for rooms, backups and server logs. Do not log Authorization, request bodies, proxy headers or tickets in a query. The proxy must pass the HTTP origin and WebSocket upgrades. Do not force a site-wide X-Frame-Options header. The game server allows Discord frames only for an Activity launch. Other sites and other Nginx blocks do not need any change.

Short-lived tickets stay in memory. After a restart the SDK verifies permission again. SQLite does not keep the numeric Discord account or server ID, display name or picture URL. The admin match history keeps the username, a server name verified with permission, and a one-way identifier for up to seven days after a match ends or its room closes. Channel names and Discord messages are not collected. After a restart a player may appear as Discord player until they return. Chat is kept for seven days. When a user's removal request is verified, remove their chat and seat from the room, cancel active tickets, and make sure removed data does not return from a backup.

## Play at the same table

- Two to four people in the same Activity are seated together automatically. With four, the host can choose Classic or 2v2. If the host disconnects, the usual 60-second window and bot rules apply.
- Invite Friends in the lobby opens Discord's dialog in channels that allow it. In a DM, with limited permissions or in a private browser room, copy the link instead. Anyone who receives the link can join while the room is open. [Discord invites](https://docs.discord.com/developers/activities/development-guides/user-actions)
- **Join another room** is below **Invite Friends**. The code and the **Share** button have a row of their own. Enter the six-character room code or an invitation link. If the new room cannot be joined, the old seat stays. Everyone else can continue in the original room. On small screens, **Options** opens the rules and host settings.
- Names and pictures come from Discord. The browser keeps its own name and avatar. A Discord user gets one seat per room. Separate web guests are never matched to a Discord identity automatically.
- When everyone closes the Activity, Discord may create a new instance at the next launch. Keep the code of a running room. While the room is active, the same Discord identity can rejoin with it.

## Staging, release and rollback

1. Identify the current installation with the [VPS guide](VPS.md) or the [managed installation](DEPLOY.md). Do not run a second production stack for the same domain. Test first with a separate staging project, port, data and HTTPS hostname. Local tests used a separate Compose project, TLS and Nginx. A temporary container and database were also tested on the VPS before production.
2. Keep the running image tag and a copy of the Compose file. Use `cd ~/orbit-ludo && bin/backup` on this managed server, or `bash deploy/backup.sh` for a manual installation. The data location differs between the two.
3. For a manual package, check `sha256sum -c SHA256SUMS` and extract into an empty directory. Keep the earlier project name, volume, port and private settings, then run `bash deploy/start.sh`. On a managed VPS, use `bin/deploy sha-<commit>` with the tag built by CI after approval. Check the DEPLOY setting before pushing to the main branch.
4. After a deploy, run `node deploy/verify-discord.mjs` from any trusted machine with Node 24. Add `https://staging-hostname` at the end for staging. In production it checks WSS through the Discord proxy, compares the web and Activity release numbers, and compares the SHA-256 of the JS and CSS files. To require a specific commit, run `EXPECT_REVISION=$(git rev-parse HEAD) node deploy/verify-discord.mjs`. Check real OAuth and invitations separately with two accounts.
5. To roll back, find the last good tag. In the same app directory run `bin/deploy sha-<previous>`, or `ORBIT_NO_PULL=1 bin/deploy sha-<previous>` if the image is already local. For a manual Compose directory, keep the same project and volume and run `TAG=previous-tag docker compose up -d --no-build --wait`. Load the image from an old archive if needed. Do not remove the data volume. Restore a backup only if data is damaged. Discord players cannot reconnect to a version without Discord support.

## Owner's final check in a private server

Use limited voice and text channels in a private test server. Start with the owner and approved development team members. Check Desktop, Web, iOS and Android before publishing.

- [ ] Cancel and retry permission. Check name and picture, profile artwork, time, mode, player count and an allowed Ask to Join.
- [ ] Join a second account through Invite Friends and a guest through a browser link. Check four-player Teams, full and locked rooms, and a new guest being refused during a match.
- [ ] Rotate the phone, minimize Discord, close the tab, switch networks, bring the host back and renew the ticket. Check WebSocket through your own proxy and Discord's proxy headers.
- [ ] Check Privacy and Terms on the web, the links in Settings, the report form, limited permissions and data removal.

## Code and test map

| Part | Files |
| --- | --- |
| Identity and game | `server/discord.ts`, `server/service.ts`, `shared/discord.ts`, `shared/protocol.ts` |
| Web and Activity | `web/src/discord.ts`, `main.tsx`, `layout.ts`, `match.css`, `avatar.tsx`, `chat.tsx`, `admin.tsx`, `style.css`, `mobile.css`, `finish.css`, `web/vite.config.ts` |
| Public pages | `server/pages.ts`, `web/src/pages.css`, `shared/how.ts`, `robots.txt`, `sitemap.xml` |
| Build and deploy | `package.json`, `package-lock.json`, `.env.example`, both Compose files, `deploy/vps/env.example`, `deploy/package.sh`, `deploy/verify-discord.mjs`, `.github/workflows/ci.yml` |
| Tests | `tests/discord.test.ts`, `discord-fixture.ts`, `discord-browser.ts`, `client.ts`, `flow.ts`, `smoke.mjs` |
| Guides and pictures | `README.md`, `docs/QA.md`, `docs/DISCORD.md`, `docs/discord/`, `docs/screenshots/discord-*.png` |

`npm test` and `npm run build && npm run test:discord` need Node 24, OpenSSL and Chrome. The SDK, game, database and local TLS connection are real. The Discord parent, OAuth, server API and avatar CDN are simulated. No real credentials are needed. [Lobby](screenshots/discord-lobby.png) · [Board](screenshots/discord-game.png) · [Landscape](screenshots/discord-landscape.png)

## A new game after leaving a table

**Home → Go home → Play new game** creates a new lobby. **Return to Activity** goes back to the original table. You can also open another table when the room is full or the match has started.

- If players are still at the original table, send the code or link from the new lobby's **Share room**. Friends enter it under **Join another room**. Direct Discord invitations always go to the original table.
- When everyone has left the table themselves, the first new game becomes Discord's main table. If someone only lost their connection, the earlier table keeps its invitation.
- When you leave an active match, a bot can play in your place. Keep the code or link to return to a private room.
