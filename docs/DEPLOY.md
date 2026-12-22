# Deploying Orbit Ludo with CI/CD

One self-contained folder on the VPS, `/opt/orbit-ludo`. GitHub Actions tests pull requests and pushes to main, publishes an image to GHCR and deploys `main` with a health check and automatic rollback. Other sites on the server are not touched.

## Layout on the VPS

```
/opt/orbit-ludo/
  compose.yaml     stack definition (refreshed on every deploy)
  .env             domain, port, admin hash, live image tag (private, 600)
  data/            SQLite database (owned by uid 1000, 700)
  backups/         online backups, newest 14 kept (600)
  proxy/           this domain only (Caddyfile, or nginx.conf for a proxy container)
  bin/             deploy, status, backup, restore, password, proxy, uninstall
```

The container listens on `127.0.0.1:5050` only. It runs read-only, without capabilities, with a 256 MB memory cap and rotated logs (3 × 10 MB). Only the live and previous images are kept.

## One-time setup

1. DNS: an A record for `ludo.cloudclone.io` pointing to the VPS. Remove any wrong AAAA record.
2. Push the repository to `github.com/BakulBd/ludo`. The first run of the workflow publishes `ghcr.io/bakulbd/ludo`. In GitHub, open the package settings and set its visibility to Public, so the VPS can pull without credentials. (CI deploys also send a short-lived token, so a private package works for CI deploys.)
3. Create a deploy-only key pair on your computer:
   ```bash
   ssh-keygen -t ed25519 -N '' -C orbit-ludo-ci -f orbit-ludo-ci
   ```
4. On the VPS, as root, install with the public key. The installer detects Caddy or Nginx, adds only this domain, validates the proxy configuration and restores it if validation fails. It imports settings and match data from an earlier manual install in `~/orbit-ludo` (set `ORBIT_LEGACY_DIR` to explicitly select another settings directory).
   ```bash
   curl -fsSL https://raw.githubusercontent.com/BakulBd/ludo/main/deploy/vps/install.sh |
     bash -s -- --ci-key "$(cat orbit-ludo-ci.pub)"
   ```
   Options: `--port N` if 5050 is taken, `--proxy none` if the proxy runs in Docker, `--domain NAME`.
5. In GitHub, Settings → Secrets and variables → Actions:
   - Secret `VPS_SSH_KEY`: contents of `orbit-ludo-ci` (the private key). Then delete the local copy.
   - Secret `VPS_KNOWN_HOSTS`: output of `ssh-keyscan -t ed25519 187.53.137.192`. Compare the fingerprint with `ssh-keygen -lf /etc/ssh/ssh_host_ed25519_key.pub` on the VPS.
   - Variable `VPS_HOST`: `187.53.137.192`. Variable `VPS_USER`: `root` (default).
   - Variable `DEPLOY`: `true`, to switch deployment on. Add required reviewers to the `production` environment if every release should be approved.
6. Set the admin password once: `/opt/orbit-ludo/bin/password`.

## From main to both game clients

| Job | Runs on | Checks |
| --- | --- | --- |
| test | Pull requests, main pushes, manual runs and weekly rebuilds | Deployment scripts, Compose, lint, type checking, unit and integration tests, client build, bundled server and private routes |
| browser | Alongside test | Independent Playwright jobs for online play and recovery, Discord Activity and local play |
| image | Main after all test jobs pass | Publish Linux amd64 and arm64 to GHCR with the full commit tag. Pull the amd64 image by digest, test with an isolated database, simulate a failed backup and a crashing upgrade, then promote to `latest` only if the commit is still on top of main. |
| deploy | Current main with `DEPLOY=true` | Recheck main after any production approval. Deploy via restricted SSH and verify the live website and the actual Discord Activity proxy. |

OpenSSH tries to connect twice per runner. Only an explicit TCP connection failure before any remote output triggers a second GitHub runner. It must pass the same environment, commit, host key and live release checks. A bad host key, failed authentication, interrupted session or remote failure stops the workflow without an automatic replay.

The SSH key only runs `bin/deploy`. The tool takes a lock, verifies the full commit against the image label and saves the current database before updating any live files. If the backup fails, deployment stops. It stages the Compose definition and scripts on the same filesystem. Startup, homepage or revision failure restores the previous tools, tag and local image. The live database stays in place. Keep schema changes backward compatible and use a verified backup for any manual data recovery.

A single game container serves both clients. Running clients keep their loaded code. Reopen Discord to load a new Activity. Portal metadata and artwork are managed separately.

### Managed Nginx handover

With the Docker proxy and Nginx's [auth request module](https://nginx.org/en/docs/http/ngx_http_auth_request_module.html), a failed connection during replacement triggers one bounded retry for GET, HEAD and WebSocket handshakes. A temporary readiness container shares the edge network and polls the game. It receives a fixed internal request with no forwarded client headers or body. It has no host port, volume, game database or credentials. The deployment stops it on success or rollback. An independent five-minute timeout removes it if the deployment process disappears.

The deployed proxy template enables this on new installations. For an older managed proxy, run `bin/proxy apply` once after upgrading the tools and verify the resulting `proxy/nginx.conf` contains `auth_request /__orbit_ready`. The current VPS has this setting. The temporary process only runs for deployments with that setting. CI stops a disposable game under Nginx to exercise this path before promotion.

Established sockets can disconnect and resume. POST requests are never replayed by this fallback. A long outage can still fail a read. The single game process remains the only database writer.

Run `EXPECT_REVISION=$(git rev-parse HEAD) node deploy/verify-discord.mjs` from the deployed checkout using Node 24. The live check verifies HTTPS, legal links, the OAuth route, framing, WebSocket upgrades, the expected commit and matching SHA-256 hashes for JS and CSS including the Discord SDK chunk. CI retries transient network failures. External check failures mark the run failed for investigation. They do not automatically revert a locally healthy game during a Discord outage.

Weekly rebuilds pick up Alpine and Node patches. Dependabot proposes action, npm and base-image updates.

### Tell search engines about new pages

Bing, Yandex, Naver and Seznam accept a notice after a deploy that changes public pages. The key is public and must match the text file at the root of the site. Change `lastmod` in `web/public/sitemap.xml` in the same release. Google does not take part. It reads the sitemap that is submitted once in [Search Console](https://search.google.com/search-console).

```bash
curl -fsS -H 'Content-Type: application/json' https://api.indexnow.org/indexnow -d '{
  "host": "ludo.cloudclone.io", "key": "d008edc019a282e2d9460210f1649d1a",
  "urlList": ["https://ludo.cloudclone.io/", "https://ludo.cloudclone.io/discord", "https://ludo.cloudclone.io/guide"]}'
```

## Next to an app whose Nginx container owns ports 80 and 443

On the current VPS, the WerTrader stack's `wertrader-nginx-1` container publishes ports 80 and 443, and the login user `deploy` (Docker group, no sudo) cannot write to `/opt`. Orbit Ludo is therefore installed in `/home/deploy/orbit-ludo` with `--proxy docker` (selected automatically when no host Caddy or Nginx runs and a container publishes port 443):

```bash
ORBIT_ALLOW_USER=1 ORBIT_HOME=$HOME/orbit-ludo bash install.sh --proxy docker --ci-key "ssh-ed25519 AAAA... orbit-ludo-ci"
```

- `compose.edge.yaml` adds the game to the proxy's public network (`wertrader_public`) under the alias `orbit-ludo`. Nothing else is shared, and the database stays private.
- `bin/proxy apply` serves the ACME challenge, asks the stack's certbot container for a Let's Encrypt certificate (its 12-hour renewal loop renews it with the others), then copies one file, `conf.d/orbit-ludo.conf`, into the proxy container. The file is self-contained (own resolver, map and upstream variable). Nginx must pass `nginx -t` and is reloaded gracefully, so WerTrader never restarts. If validation fails, the previous state is restored.
- WerTrader's Nginx mounts `/opt/wertrader/sites` at `/etc/nginx/sites` and includes `*.conf` from it. The site file lives there as `orbit-ludo.conf`, so it survives every WerTrader release and weekly rebuild. `bin/proxy` detects the mount, writes the file there, validates it with `nginx -t` and reloads gracefully. If validation fails, the previous file is restored. WerTrader's deploy creates the folder, and switches extra sites off (instead of failing) if Nginx would not start with them.
- Without such a mount (any other proxy container), the file is copied into the container's `conf.d` instead. A cron entry for `deploy` (`bin/proxy ensure`, every 5 minutes) and every Orbit Ludo deploy put it back after the container is recreated. With the mount, the same check simply confirms the file.
- When the game is stopped, Nginx still starts and answers 502 for this domain only.
- GitHub variable `VPS_USER` is `deploy`, and the CI key's forced command is `/home/deploy/orbit-ludo/bin/deploy`.
- `bin/uninstall` also removes the site from the proxy container and the cron entry.

## Operating

```bash
cd /opt/orbit-ludo
bin/status                         # tag, health, memory, disk, recent logs
bin/backup                         # online SQLite backup into backups/
bin/restore backups/FILE.sqlite    # takes a fresh backup first
bin/deploy sha-c2fbb42            # example only, use a published tag
bin/password                       # change the admin password
```

## Removing everything

```bash
/opt/orbit-ludo/bin/uninstall
```

It asks you to type the domain, saves a final database copy to your home folder, then removes the container, network and images, the proxy include, the CI key line and the folder. The final backup works with a stopped game as well. An older manual installation retains its separate `orbit-ludo_game_data` volume. Delete the DNS record and the GitHub variable `DEPLOY` afterwards.

## Image size, memory and the Rust question

| | Before | Now |
| --- | --- | --- |
| Image on disk | 356 MB | about 148 MB |
| Download per release | 85 MB | 55 MB |
| Runtime contents | Debian, npm, 20 MB node_modules, TypeScript sources | Alpine, the Node binary, one 1.2 MB server bundle, 2 MB web client |
| Idle memory in the container | not capped | about 29 MB, capped at 256 MB |

Rolldown builds the server and a separate read-only history worker. `node:sqlite` is built into Node, so the runtime has no node_modules. The Node binary is 133 MB of the 148 MB.

A Rust server (for example axum with socketioxide and rusqlite) would bring the image to roughly 15 to 25 MB and idle memory to under 10 MB. That saves about 130 MB of disk per kept image and about 20 MB of RAM. It would not make play noticeably faster: the earlier local load test measured a 13 ms median acknowledgement, dominated by SQLite's durable fsync, not by JavaScript. In the shared engine a roll takes about 0.4 µs, a move about 2 µs and a Hard computer decision about 11 µs. On 22 December 2026 the live container used 0.02% CPU and 58 MB. The cost is high. The same game engine in `shared/` runs in the browser for previews, offline play and the computer opponents, so a Rust server would need a second engine kept in exact agreement, a port of every validation and recovery rule, and a new test suite. The bundled Node image keeps one engine and its tests, so it is the better trade today. Rust already draws the background sky, where it is about three times faster than JavaScript. Use it for similar one-time pixel work when a measurement shows a gain. Revisit a Rust server if the VPS runs short of memory with many apps, or if one server must hold thousands of concurrent rooms.

## Restore checks and access

Use `bin/drill` in the installation directory to check the latest backup in a temporary, isolated container. A snapshot older than 24 hours fails the drill. The script checks SQLite integrity, references, expiry and HTTP readiness, then removes only the drill container and its private working directory. For a real restore, preserve the most recent `orbit.sqlite.deletions` file separately from the database snapshot. Never overwrite the deletion journal with an earlier copy. Protect both files and restrict access to backups.

The existing owner login is unchanged. Additional roles are disabled unless an operator explicitly runs `bin/password viewer` or `bin/password moderator`. These commands replace only the selected hash and restart the service. Username and password prompts never belong in CI logs. Admin API clients must handle HTTP 428 for sensitive changes by confirming the owner password and an enumerated reason via the same-origin session. Confirmation lasts five minutes, and logout terminates the private observer stream.

Deployments containing a schema change should be staged with the old and new images before promotion. The rollback test includes a legacy messages table, a fresh message and an expired message. It verifies migration and retention after a failed release. A rollback to a build predating Sprint must wait for active Sprint rooms to finish. Restoring an older snapshot can discard moves accepted after that snapshot.

The standard Compose memory limit is 384 MiB. Existing installations that pin MEM_LIMIT in .env keep their prior value. For the higher-concurrency profile, set MEM_LIMIT=384m before the next deployment. Check actual available host memory first. The change is a ceiling, and does not preallocate RAM.
