# Shared helpers for the Orbit Ludo VPS scripts. Sourced, not executed.
home=${ORBIT_HOME:-/opt/orbit-ludo}
say() { printf '\033[1m%s\033[0m\n' "$*"; }
die() {
  printf 'Error: %s\n' "$*" >&2
  exit 1
}
# Read KEY from .env without sourcing it, so values are never executed.
env_get() {
  local value
  value=$(grep -E "^$1=" "$home/.env" 2>/dev/null | tail -1 | cut -d= -f2-) || true
  printf '%s' "${value:-${2:-}}"
}
env_set() {
  local file="$home/.env" temp
  temp=$(mktemp "$home/.env.XXXXXX")
  grep -vE "^$1=" "$file" >"$temp" 2>/dev/null || true
  printf '%s=%s\n' "$1" "$2" >>"$temp"
  chmod 600 "$temp"
  mv "$temp" "$file"
}
compose() { docker compose --project-directory "$home" -f "$home/compose.yaml" "$@"; }
healthy() {
  local port
  port=$(env_get APP_PORT 5050)
  for _ in $(seq 1 "${1:-30}"); do
    if curl -fsS --max-time 4 "http://127.0.0.1:$port/health" >/dev/null 2>&1 &&
      curl -fsS --max-time 4 -o /dev/null "http://127.0.0.1:$port/"; then
      return 0
    fi
    sleep 2
  done
  return 1
}
