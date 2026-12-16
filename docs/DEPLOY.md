# Deploying Orbit Ludo with CI/CD

One self-contained folder on the VPS, `/opt/orbit-ludo`. GitHub Actions tests every push, publishes an image to GHCR and deploys `main` with a health check and automatic rollback. Other sites on the server are not touched.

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

## What happens on every push

| Job | Runs on | Does |
| --- | --- | --- |
| test | every push and pull request | lint, type check, all unit and integration tests, production build, bundled-server smoke test, two browser flows (online room, offline vs Computer) |
| image | main and the weekly schedule | builds `linux/amd64` and `linux/arm64` with layer cache, pushes `sha-<commit>` and `latest` |
| deploy | main, when `DEPLOY` is `true` | SSH with the restricted key runs `bin/deploy sha-<commit>`, then checks `https://ludo.cloudclone.io/health` |

`bin/deploy` takes a lock, pulls the image, refreshes `compose.yaml` and `bin/` from the image, backs up the database, starts the new version and waits for `/health` and `/`. If either fails it restores the previous tag and the job fails. The CI key cannot open a shell, forward ports or run anything else. A weekly rebuild picks up Alpine and Node patches. Dependabot proposes action, npm and base-image updates.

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
bin/deploy sha-1a2b3c4             # roll back or forward to any published tag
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

The server is bundled with Rolldown into one file. `node:sqlite` is built into Node, so the runtime has no node_modules. The Node binary is 133 MB of the 148 MB.

A Rust server (for example axum with socketioxide and rusqlite) would bring the image to roughly 15 to 25 MB and idle memory to under 10 MB. That saves about 130 MB of disk per kept image and about 20 MB of RAM. It would not make play noticeably faster: the earlier local load test measured a 13 ms median acknowledgement, dominated by SQLite's durable fsync, not by JavaScript. The cost is high. The same game engine in `shared/` runs in the browser for previews, offline play and the computer opponents, so a Rust server would need a second engine kept in exact agreement, a port of every validation and recovery rule, and a new test suite. The bundled Node image keeps one engine and its tests, so it is the better trade today. Revisit Rust if the VPS runs short of memory with many apps, or if one server must hold thousands of concurrent rooms.
