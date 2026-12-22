# Running Orbit Ludo on a server

## Recommended: one folder with automatic updates

Everything lives in `/opt/orbit-ludo`: configuration, `.env`, database (`data/`), backups and scripts. A push to `main` on GitHub runs the tests, publishes the image to GHCR and updates the VPS. If the new version is not healthy, it returns to the previous one by itself. Other sites and apps are not touched.

```bash
# Once, as root on the VPS
curl -fsSL https://raw.githubusercontent.com/BakulBd/ludo/main/deploy/vps/install.sh |
  bash -s -- --ci-key "$(cat orbit-ludo-ci.pub)"
/opt/orbit-ludo/bin/password     # admin password
/opt/orbit-ludo/bin/status       # status, memory and logs
/opt/orbit-ludo/bin/uninstall    # remove everything (the last backup stays in /root)
```

GitHub secrets, the deploy key and the full steps are in [DEPLOY.md](DEPLOY.md). The manual steps below are only for a server without GitHub.

The domain is `ludo.cloudclone.io` and the VPS IP is `187.53.137.192`. One Docker container runs the game server, website and admin panel. SQLite uses the `orbit-ludo_game_data` volume. Use the HTTPS proxy that already runs on the server.

## 1. Check DNS and the server

Add an A record named `ludo` for `187.53.137.192`. Fix any wrong AAAA record first. Keep 80 and 443/TCP open for the proxy. Do not change the SSH port or the configuration of other sites. The app's port 5050 is reachable only from 127.0.0.1.

Ubuntu needs Docker Engine and Compose v2. Look at the current state first.

```bash
docker version
docker compose version
sudo ss -ltnp | grep -E ':(80|443|5050)\b' || true
getent ahostsv4 ludo.cloudclone.io
docker compose ls
```

If another app uses 5050, change APP_PORT in .env and the proxy target together. If a Compose project with the same name exists, follow the update steps below instead.

## 2. Send the package

Run this from the local project folder with your own SSH user name. Use a new folder the first time. `.env` contains the salted admin hash, so keep it private.

```bash
VPS_USER=YOUR_SSH_USER
SERVER="$VPS_USER@187.53.137.192"
ssh "$SERVER" 'umask 077 && mkdir "$HOME/orbit-ludo"' &&
scp release/orbit-ludo-vps.tar.gz release/SHA256SUMS .env "$SERVER:orbit-ludo/"
```

Sign in to the VPS and run:

```bash
cd ~/orbit-ludo
chmod 600 .env
sha256sum --check --ignore-missing SHA256SUMS &&
tar -xzf orbit-ludo-vps.tar.gz &&
bash deploy/start.sh &&
curl -fsS http://127.0.0.1:5050/health
```

The main command is `bash deploy/start.sh`. On Linux x86_64 it loads the image in the package. On ARM it builds from source and needs internet access. To run straight from source, use `docker compose up -d --build --wait`. Admin sign-in stays off without .env.

## 3. Choose one HTTPS proxy

**If Caddy already runs,** leave the other sites alone and add only a new block for this domain. Review any existing block for the same domain first. `deploy/Caddyfile` has a ready example.

```caddyfile
ludo.cloudclone.io {
    encode zstd gzip
    reverse_proxy 127.0.0.1:5050
}
```

```bash
sudo cp -a /etc/caddy/Caddyfile "/etc/caddy/Caddyfile.bak.$(date +%s)"
sudoedit /etc/caddy/Caddyfile
sudo caddy validate --config /etc/caddy/Caddyfile && sudo systemctl reload caddy
```

Caddy gets the TLS certificate itself. On a new server without a proxy, install Caddy on Ubuntu first and follow the same steps.

**If Nginx runs,** you do not need Caddy. Put the location part of `deploy/nginx.conf` in a separate HTTPS server block for this domain. Do not duplicate an existing location /. For a new site, create a separate HTTP block first and get a certificate with your current TLS setup. This example is only for a new site with Certbot and its Nginx plugin installed.

```bash
site=/etc/nginx/sites-available/ludo.cloudclone.io
sudo test ! -e "$site" && {
  { printf 'server {\n listen 80;\n server_name ludo.cloudclone.io;\n'
    cat deploy/nginx.conf
    printf '}\n'
  } | sudo tee "$site" >/dev/null &&
  sudo ln -s "$site" /etc/nginx/sites-enabled/ludo.cloudclone.io &&
  sudo nginx -t && sudo systemctl reload nginx &&
  sudo certbot --nginx -d ludo.cloudclone.io
}
```

This setup assumes the proxy runs on the same host. A proxy inside Docker cannot reach the host through its own 127.0.0.1. In that case put the proxy and the game service on the same private network and use `game:3000` as the target. Do not expose the app port to the outside.

## 4. Health, admin and logs

```bash
curl -fsS https://ludo.cloudclone.io/health
docker compose ps
docker compose logs --tail 100 -f game
```

The admin panel is at `https://ludo.cloudclone.io/admin`. The user name is `Bakul`. Change any shared password before going public. Run this in Bash inside the project on the VPS. It ends existing admin sessions.

```bash
read -rsp 'New admin password: ' PW && echo
printf '%s' "$PW" | docker run -i --rm --user "$(id -u):$(id -g)" -v "$PWD:/work" -w /work orbit-ludo:local node deploy/password.mjs
unset PW
docker compose up -d --no-build --force-recreate --wait
```

In the admin panel you can find players and rooms, read the join history, download statistics and post an announcement on the home page, with an end time if you like. **Settings → Maintenance** warns everyone with a countdown, pauses new rooms and opens them again by itself. Pausing new rooms does not stop rooms that are already open. You can lock a lobby, change the host, seats, teams and rules, remove a player and revoke a session. You can mute chat and reactions for a seat. Clearing a room's chat removes it for everyone. Closing a room ends the game for everyone in it. Room members and authorized admins can read chat. Messages are deleted after seven days. Backups may still contain older messages, so keep them safe and delete them on time.

Player reports, server errors, crashes and missing backups appear under **Needs attention** on the Overview. To get them in a private Discord channel as well, open the channel's settings, choose **Integrations → Webhooks → New Webhook** and copy the address. Put it in `.env` on the VPS and recreate the container. Anyone who has the address can post in that channel, so never share it.

```bash
cd /opt/orbit-ludo   # or the folder you installed to
nano .env            # ADMIN_ALERT_WEBHOOK=https://discord.com/api/webhooks/...
docker compose up -d --no-build --wait
```

### Watching friends on the web and in Discord

- Enter the room code and choose **Watch match**. In Discord you can watch even when the room is full or the match has started. Copy the spectator link from the eye button if you need it, and keep it private.
- Spectators can send reactions. They rise from the edge of the board with an eye badge.
- Turning off **Allow spectators** closes the spectator connections. An admin can do the same with **Stop spectators**. A room has at most 32 spectator connections. Spectators take no seat, cannot read or write chat and cannot play.
- If Discord does not allow copying, press and hold the text to copy it, or open the link in a browser.

### Watch live, talk to the room and moderate

- **Spectate & chat** starts in the lobby, and the board appears when the match starts. An admin takes no seat, so the number of players and the room's expiry stay the same. Choose **2D** or **3D**.
- Write under the chat to send a message as **Orbit staff**. Players see it in room chat and on the board with a shield badge. A player who picks the same nickname never gets that badge. Quick messages can be edited before sending. If the connection drops, send again: the message is not posted twice.
- Tap an emoji in the row above to show it large on the board for players and spectators.
- Each player message has buttons to mute its sender and to delete it. **Stop spectator emojis** silences the audience only.
- **Pause 60s** pauses for up to one minute. **Resume now** continues with the time that was left. **Mute everyone** stops messages and emojis from all current seats.
- **Match history** shows online games from the last 1, 3 or 7 days. Search by room code, guest name, Discord username, verified server name or source, and filter by mode and status. A player's clock button lists matches by the same guest session or Discord account.
- Open a room to see its board, pieces, result, player statistics, moves and chat. A rematch in the same room is a new match. Records expire seven days after the match ends or an unfinished room closes. Each move and message has its own seven days. The app removes old records every minute and at startup. Old backups are rotated separately. Offline games are not sent to the server.
- Chat from before an update stays in **Room messages** until it expires. Older moves and removed data do not come back.
- **Room messages** lists the last seven days. Search by room code, part of a message or saved name. Use the trash button to delete, then confirm. This is game chat only. Discord channels and private messages never appear here.
- **Players** and the traffic sources show Google, social media, tagged links or Discord. A browser that does not report a source is shown as Direct. New seats are counted. Reconnecting is not. Totals are kept for 30 days. Active Discord seats show the username and user ID, and with permission the verified name and ID of the server where the game was started. Filter by server, or search by name or ID. Numeric IDs are not exported to CSV. Keep reports private.

### Connections and server status

- **Server health** shows the round trip from your browser to the server, the median and P95 ping of players, and the game server's CPU, event loop and memory. CPU is relative to one core. Open the row below for web and Discord connections, the peak, timeouts and uptime.
- Tap the ping next to a name for up to the last 12 samples, the average, the average difference between consecutive pings, and timeouts. It measures how long a reply takes over WebSocket. With several tabs open, a seat shows its fastest connection. Ping history is not saved in the database.
- **Slow or timed out** finds rooms with a connection at 180 ms or more, or without a reply within 4 seconds. A sleeping phone or an old browser tab can also time out. If it says **Testing**, wait for the next update.
- **Refresh** loads a report now. Automatic updates run every 3, 6 or 15 seconds, or choose **Manual**. **Players CSV** exports players from every room that matches the search and filters. **Export JSON** contains the full report. Keep both files private.

### Controls during a match

Find the room and open **Live match controls**. The Terms say in general that online settings can be changed. Individual chances and statistics stay in the admin report and are not sent to players.

- In **Dice chances**, choose everyone or one player. Select the 6 button and enter 33 to make a six 33% likely and every other face 13.4%. Any face can be set from 1 to 95 percent this way, with up to two decimals, such as 22.67. You can also enter the six relative weights yourself, each from 0.1 to 100 with at most one decimal. Check the percentages, then choose **Apply odds**. A roll that already happened does not change. The same rule applies to bots. With Quick start on, one six is guaranteed within the first three rolls.
- Each face must end up at 1% or more. Old profiles that no longer work are removed at startup. **Reset odds** restores equal chances. A rematch drops the changes made during the match. Saved defaults for future matches then apply.
- **Exchange colors** lets two online players take over each other's color, pieces and score. Personal chances and statistics stay with the player. It is unavailable once first place is decided.
- **Declare winner** ends the match at once for the chosen player or team and cancels earlier provisional places. The decision is kept in the admin log. The result of a finished match cannot be changed.
- The home icon above the board, or Back on a phone, offers a way home. A game on one phone stays saved. In an online game a bot plays until the player returns.

### Settings and statistics for future matches

- In **Future matches**, choose **Everyone** or one player. Compare the current and proposed chances, then choose **Save default**. **Everyone** applies to every new match and rematch: online, vs Computer and Pass & play. Open pages receive a change at once, and a device without a connection keeps the last setting it received. A setting for one player applies only to their online matches. A star marks saved settings.
- Personal settings come first. Removing one with **Remove default** falls back to the setting for everyone. With both removed, every face is equally likely. Quick start is a separate rule.
- Browser guests are recognized by their session. Personal settings are deleted when it is revoked or expires. Discord players are recognized by a one-way identifier, and their settings stay until removed. A matching name never transfers settings.
- **Player statistics** shows actual rolls, automatic rolls, blocked turns, bonuses, captures and pieces home. Personal counts restart in a rematch. **Dice statistics** covers all online games since this feature was enabled. Keep the report file private.
- With **Block passing over rival pairs** on, a piece cannot pass two or more rival pieces of the same color outside a star. It can land on that cell, and it can pass a partner's pieces.

## 5. Backup and restore

```bash
cd ~/orbit-ludo
bash deploy/backup.sh
ls -lh backups
```

SQLite's online backup creates `backups/*.sqlite`. Keep a copy somewhere else that is safe. A restore loses moves and messages made after the backup. Run it when nobody is playing, with the right file name. The script first makes another backup of the current data, stops the app, checks and replaces the file, and starts the app again.

```bash
bash deploy/restore.sh backups/REPLACE_WITH_BACKUP_NAME.sqlite
```

## 6. Safe update, rollback and removal

Send the new archive and checksums to `~/orbit-next`. Keep the current .env, Compose name and data volume. Never run the old and new servers together.

```bash
cd ~/orbit-ludo || exit 1
bash deploy/backup.sh || exit 1
previous=$(docker compose images -q game)
test -n "$previous" && docker image tag "$previous" orbit-ludo:rollback || exit 1
cd ~/orbit-next &&
sha256sum --check --ignore-missing SHA256SUMS && tar -xzf orbit-ludo-vps.tar.gz &&
cp -p ~/orbit-ludo/.env .env &&
bash deploy/start.sh &&
curl -fsS https://ludo.cloudclone.io/health
```

If there is a problem, return to the old folder. If the data format changed, also restore the earlier backup.

```bash
cd ~/orbit-ludo
TAG=rollback docker compose up -d --no-build --wait
```

To remove the app, run `docker compose down` in the active folder. Match data stays. Start again with `docker compose up -d --no-build --wait`. Do not run `down -v` if you want to keep the data. In the proxy, remove only this domain's block, then validate and reload.

## 7. Final check with two phones

1. Create a room on the first phone and send the link to the second. Choose a name and avatar there and join.
2. Start the match and tap the glowing die. Check that a 6 comes within the first three rolls. Turn off automatic moves in Settings and refresh after a roll. The result and pieces should be the same.
3. Send chat and emojis. Turn off the internet on one phone for a moment. Once the server notices and that seat's turn comes, a bot plays after a five-second pause. Returning in the same browser gives the seat back.
4. Compare every piece on both phones. Have everyone accept a rematch. With four friends, also check moving a partner's pieces and winning with eight pieces in a team match.

## 8. Offline check on one phone

1. Open the home page over HTTPS and choose **Pass & play**. When it says the game works offline, turn off the internet and reload the home page. Private links and server chat need the internet.
2. Choose two, three or four players, or 2v2. Give everyone a name. Tap a picture to change the avatar. There is no time limit offline. The die lights up beside the name of the player whose turn it is. Tap it, then tap a piece. With the preview on, tap the destination or the same piece again to confirm. Turning the phone does not move the colors.
3. Enter and leave fullscreen. If the browser does not allow it, focus view is used. Pause, save and leave, then return to the game from the home page. One local match is saved in this browser after every roll and move. Clearing browser data can remove the offline game and its save. Local games never appear in the admin report.
4. Quick start is on for everyone. If the first two rolls are not a 6, the third one is. Turn it off before the match to roll without that help from the first roll.

## Several pieces on one cell, and chat

- A single blue piece can land on an ordinary cell with two green ones. If a second blue piece lands there while the first is still there, both green pieces are captured. Capturing three needs at least three. In team games a partner's pieces count too. Nobody can be captured on a star.
- Chat works in the lobby, during the match and on the results page. Tap the turn line above the chat to return to the board. A draft is kept while you stay in the room. Reloading or leaving clears it.
- The first start with an older database adds a column that identifies senders. Earlier messages stay until they expire and are never matched to a player by name. Messages are normally kept for seven days. An admin can delete them earlier.

## Admin permissions and data removal

The owner's existing user name and password keep working. Use `bin/password` to change the owner's password. Two optional accounts are off by default. To turn one on, run `bin/password viewer` or `bin/password moderator` in the game's folder on the VPS. Their user names are `viewer` and `moderator`. Setting a password restarts the game container and ends earlier admin sessions. To turn an account off, empty `ADMIN_VIEWER_HASH` or `ADMIN_MODERATOR_HASH` and recreate the container.

- A viewer sees server status and totals, but no private rooms, history or chat.
- A moderator can read chat, delete messages and mute or unmute players. They cannot change rules, results, dice or site settings, or write as staff.
- The owner confirms their password with a reason for sensitive actions and gets five minutes of access. This is not a second factor. The admin log keeps the type of action and the reason.
- Verify who is asking before removing data. After the current room has closed or expired, choose the player in History and select **Erase player records**. This removes personal details from saved matches and chat for the same identity. Do not assume that a matching name is the same person.
- Removal receipts stay in `data/orbit.sqlite.deletions` for seven days. Always keep the newest receipt file when restoring an old backup. When moving to another server, stop the game and take the newest receipts too. Never replace this file with one from an old database.
- `bin/drill` starts the latest backup from the last 24 hours in a separate container and checks its health, expiry and integrity. The live database is not changed. Run `bin/backup` first if there is no backup.

### Server memory

The container's normal limit is 384 MiB. A server installed earlier with 256 MiB in its private configuration keeps that value after an update. For busy servers, check the free memory and set `MEM_LIMIT=384m` in `.env` before the next deploy. The limit does not reserve memory in advance.
