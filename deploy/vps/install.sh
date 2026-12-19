#!/usr/bin/env bash
# One-time, idempotent Orbit Ludo setup on a VPS that already runs other sites.
#   curl -fsSL https://raw.githubusercontent.com/BakulBd/ludo/main/deploy/vps/install.sh |
#     sudo bash -s -- --ci-key "ssh-ed25519 AAAA... orbit-ludo-ci"
# Options: --domain NAME  --port N  --tag TAG  --ci-key KEY  --proxy auto|caddy|nginx|docker|none  --no-pull
# --proxy docker uses an Nginx container that already owns ports 80/443 (see bin/proxy).
# Everything goes into /opt/orbit-ludo (ORBIT_HOME). bin/uninstall removes it all again.
# Without root (a docker-group user), set ORBIT_ALLOW_USER=1 and ORBIT_HOME=$HOME/orbit-ludo.
set -euo pipefail
umask 077
home=${ORBIT_HOME:-/opt/orbit-ludo}
domain='' port='' tag=latest key='' proxy=auto pull=1
image=${IMAGE:-ghcr.io/bakulbd/ludo}
while (($#)); do
  case $1 in
    --domain) domain=$2 && shift ;;
    --port) port=$2 && shift ;;
    --tag) tag=$2 && shift ;;
    --ci-key) key=$2 && shift ;;
    --proxy) proxy=$2 && shift ;;
    --no-pull) pull=0 ;;
    *) echo "Unknown option $1" >&2 && exit 64 ;;
  esac
  shift
done
die() {
  printf 'Error: %s\n' "$*" >&2
  exit 1
}
[[ $EUID -eq 0 || -n ${ORBIT_ALLOW_USER:-} ]] || die 'Run as root (sudo)'
command -v docker >/dev/null || die 'Install Docker Engine first: https://docs.docker.com/engine/install/ubuntu/'
docker compose version >/dev/null 2>&1 || die 'Install the Docker Compose v2 plugin'
command -v curl >/dev/null || die 'Install curl'
[[ $tag =~ ^(sha-[0-9a-f]{7,40}|v[0-9]+\.[0-9]+\.[0-9]+|latest)$ ]] || die "Bad tag $tag"
[[ -z $domain || $domain =~ ^[a-z0-9.-]+$ ]] || die "Bad domain $domain"
[[ -z $port || $port =~ ^[0-9]{2,5}$ ]] || die "Bad port $port"
[[ -z $key || $key =~ ^(ssh-ed25519|ecdsa-sha2-nistp256|ssh-rsa)\ [A-Za-z0-9+/=]+ ]] || die 'Bad --ci-key'

mkdir -p "$home"/{data,backups,bin,proxy}
chmod 700 "$home" "$home/backups"
((pull == 0)) || docker pull -q "$image:$tag" >/dev/null || die "Cannot pull $image:$tag. Make the GHCR package public or run: docker login ghcr.io"
stage=$(mktemp -d)
box=$(docker create "$image:$tag")
docker cp -q "$box:/app/deploy/vps/." "$stage"
docker rm "$box" >/dev/null
install -m 600 "$stage/compose.yaml" "$stage/env.example" "$home/"
install -m 700 "$stage"/bin/* "$home/bin/"
rm -rf "$stage"
# shellcheck source=bin/lib.sh
. "$home/bin/lib.sh"

# Settings. Carry over a previous manual install in ~/orbit-ludo, never overwrite existing values.
legacy=${ORBIT_LEGACY_DIR:-${HOME:-/root}/orbit-ludo}
if [[ ! -f $legacy/.env || $legacy == "$home" ]]; then legacy=''; fi
fresh=0
[[ -f $home/.env ]] || { install -m 600 "$home/env.example" "$home/.env" && fresh=1; }
if [[ -n $legacy ]]; then
  for k in DOMAIN APP_PORT RETENTION_MINUTES ADMIN_USERNAME ADMIN_HASH ADMIN_VIEWER_HASH ADMIN_MODERATOR_HASH; do
    v=$(grep -E "^$k=" "$legacy/.env" | tail -1 | cut -d= -f2-) || true
    if [[ -n $v ]] && ((fresh)) || [[ -z $(env_get "$k") ]]; then env_set "$k" "$v"; fi
  done
  say "Settings imported from $legacy/.env"
fi
[[ -z $domain ]] || env_set DOMAIN "$domain"
[[ -z $port ]] || env_set APP_PORT "$port"
env_set IMAGE "$image"
env_set TAG "$tag"
domain=$(env_get DOMAIN ludo.cloudclone.io)
port=$(env_get APP_PORT 5050)

# Data. Move matches from the old Docker volume into data/ once.
if [[ ! -s $home/data/orbit.sqlite ]] && docker volume inspect orbit-ludo_game_data >/dev/null 2>&1; then
  say 'Moving data from the orbit-ludo_game_data volume'
  docker compose -p orbit-ludo stop >/dev/null 2>&1 || true
  docker run --rm --user 0 --entrypoint sh -v orbit-ludo_game_data:/from:ro -v "$home/data:/to" "$image:$tag" \
    -c 'cp -a /from/. /to/'
  say 'Copied. The previous installation retains its original volume.'
fi
# The container runs as uid 1000. Without root, let Docker fix ownership.
chown -R 1000:1000 "$home/data" 2>/dev/null ||
  docker run --rm --user 0 --entrypoint chown -v "$home/data:/data" "$image:$tag" -R 1000:1000 /data
chmod 700 "$home/data"

# Port. Refuse to collide with another service.
owner=$(docker ps --filter "publish=$port" --format '{{.Names}}' | head -1)
if [[ -n $owner && $owner != orbit-ludo-game-1 ]] || [[ -z $owner && -n $(ss -Htln "sport = :$port") ]]; then
  die "Port $port is in use by ${owner:-another process}. Re-run with --port N"
fi
# Proxy choice. Host Caddy or Nginx first; otherwise an Nginx container that publishes 443.
if [[ $proxy == auto ]]; then
  if systemctl is-active -q caddy 2>/dev/null; then
    proxy=caddy
  elif systemctl is-active -q nginx 2>/dev/null; then
    proxy=nginx
  elif grep -qv '^orbit-ludo' < <(docker ps --filter publish=443 --format '{{.Names}}'); then
    proxy=docker
  else
    proxy=none
  fi
fi
if [[ $proxy == docker ]]; then
  edge=${PROXY_CONTAINER:-$(env_get PROXY_CONTAINER)}
  [[ -n $edge ]] || edge=$(docker ps --filter publish=443 --format '{{.Names}}' | grep -v '^orbit-ludo' | head -1 || true)
  [[ -n $edge ]] || die 'No container publishes port 443. Use --proxy none'
  docker exec "$edge" nginx -v >/dev/null 2>&1 || die "$edge does not run Nginx"
  net=$(docker inspect -f '{{range $k, $v := .NetworkSettings.Networks}}{{println $k}}{{end}}' "$edge" |
    grep -v -e '^$' -e internal | head -1 || true)
  [[ -n $net ]] || die "Cannot find a shared network on $edge"
  project=$(docker inspect -f '{{index .Config.Labels "com.docker.compose.project"}}' "$edge")
  bot=$(docker ps --filter "label=com.docker.compose.project=$project" --format '{{.Names}} {{.Image}}' |
    awk '$2 ~ /certbot/ && !n++ {print $1}')
  env_set PROXY_CONTAINER "$edge"
  env_set CERTBOT_CONTAINER "$bot"
  # The game joins the proxy's network under the alias orbit-ludo. Nothing else is shared.
  printf 'services:\n  game:\n    networks:\n      default: {}\n      edge: {aliases: [orbit-ludo]}\nnetworks:\n  edge:\n    external: true\n    name: %s\n' \
    "$net" >"$home/compose.edge.yaml"
  chmod 600 "$home/compose.edge.yaml"
fi
compose up -d --wait --wait-timeout 120
healthy 20 || die 'Started, but the health check failed. See: bin/status'
say "Game is healthy on 127.0.0.1:$port"

# Proxy. Add only this domain, validate, and roll back the edit if validation fails.
case $proxy in
  docker)
    "$home/bin/proxy" apply
    # Re-install the site within five minutes if the other app recreates its proxy container.
    line="*/5 * * * * $home/bin/proxy ensure >/dev/null 2>&1 # orbit-ludo"
    { crontab -l 2>/dev/null | grep -v '# orbit-ludo$' || true; echo "$line"; } | crontab -
    ;;
  caddy)
    conf=/etc/caddy/Caddyfile
    printf '%s {\n\tencode zstd gzip\n\treverse_proxy 127.0.0.1:%s\n}\n' "$domain" "$port" >"$home/proxy/Caddyfile"
    chmod 644 "$home/proxy/Caddyfile"
    chmod 711 "$home" "$home/proxy"
    if grep -q '# orbit-ludo$' "$conf"; then
      systemctl reload caddy
    elif grep -rqsF "$domain" /etc/caddy; then
      say "Caddy already has a block for $domain. Remove it, then re-run this installer to use the managed one."
    else
      cp -a "$conf" "$conf.bak.$(date +%s)"
      printf '\nimport %s # orbit-ludo\n' "$home/proxy/Caddyfile" >>"$conf"
      if caddy validate --config "$conf" >/dev/null 2>&1; then
        systemctl reload caddy && say "Caddy now serves https://$domain"
      else
        sed -i '/# orbit-ludo$/d' "$conf"
        die 'Caddy rejected the new site. The Caddyfile was restored.'
      fi
    fi
    ;;
  nginx)
    site=/etc/nginx/conf.d/orbit-ludo.conf
    if [[ ! -e $site ]] && grep -rqsE "server_name[^;]*\b$domain\b" /etc/nginx; then
      say "Nginx already serves $domain. Point that block at 127.0.0.1:$port (see deploy/nginx.conf)."
    else
      cert=/etc/letsencrypt/live/$domain
      body="location / { proxy_pass http://127.0.0.1:$port; proxy_http_version 1.1; proxy_set_header Host \$host;
    proxy_set_header X-Forwarded-Proto \$scheme; proxy_set_header X-Forwarded-For \$remote_addr;
    proxy_set_header Upgrade \$http_upgrade; proxy_set_header Connection \"upgrade\"; proxy_read_timeout 90s; }"
      if [[ -f $cert/fullchain.pem ]]; then
        # shellcheck disable=SC2016 # $host and $request_uri are Nginx variables.
        printf 'server { listen 80; listen [::]:80; server_name %s; return 301 https://$host$request_uri; }\nserver { listen 443 ssl; listen [::]:443 ssl; http2 on; server_name %s;\n  ssl_certificate %s/fullchain.pem; ssl_certificate_key %s/privkey.pem;\n  %s\n}\n' \
          "$domain" "$domain" "$cert" "$cert" "$body" >"$site"
      else
        printf 'server { listen 80; listen [::]:80; server_name %s;\n  %s\n}\n' "$domain" "$body" >"$site"
      fi
      if nginx -t >/dev/null 2>&1; then
        systemctl reload nginx
        if [[ ! -f $cert/fullchain.pem ]]; then
          if command -v certbot >/dev/null && certbot --nginx -n --redirect -d "$domain"; then
            say "Nginx now serves https://$domain"
          else
            say "Nginx serves http://$domain. Get a certificate with: certbot --nginx -d $domain"
          fi
        else
          say "Nginx now serves https://$domain"
        fi
      else
        rm -f "$site"
        die 'Nginx rejected the new site. Nothing was changed.'
      fi
    fi
    ;;
  none) say "No proxy changed. Send HTTPS for $domain to 127.0.0.1:$port, with WebSocket upgrade." ;;
  *) die "Unknown proxy $proxy" ;;
esac

# CI key. It can only run bin/deploy, with no shell, forwarding or terminal.
if [[ -n $key ]]; then
  keys=${HOME:-/root}/.ssh/authorized_keys
  mkdir -p "$(dirname "$keys")" && chmod 700 "$(dirname "$keys")" && touch "$keys" && chmod 600 "$keys"
  sed -i '/orbit-ludo-ci$/d' "$keys"
  printf 'restrict,command="%s/bin/deploy" %s orbit-ludo-ci\n' "$home" "$(cut -d' ' -f1,2 <<<"$key")" >>"$keys"
  say 'CI deploy key installed (deploy only)'
fi
say "Done. Status: $home/bin/status  Remove everything: $home/bin/uninstall"
[[ -n $(env_get ADMIN_HASH) ]] || say "Admin is off. Set a password with: $home/bin/password"
