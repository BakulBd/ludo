#!/usr/bin/env bash
# Installs a browser engine and its system packages for the nightly checks.
# The package mirror of GitHub's machines can crawl for half an hour without an error,
# so a slow attempt is stopped and the next one uses Ubuntu's own server.
set -euo pipefail
engine=${1:?usage: browser.sh ENGINE}
npx --no-install playwright install "$engine"
for limit in 240 240 900; do
  if timeout "$limit" npx --no-install playwright install-deps "$engine"; then exit 0; fi
  echo "::warning::The packages for $engine took longer than $limit seconds. Trying another server."
  sudo pkill -x apt-get || true
  sleep 3
  sudo dpkg --configure -a
  printf 'https://archive.ubuntu.com/ubuntu/\tpriority:1\nhttps://security.ubuntu.com/ubuntu/\tpriority:2\n' |
    sudo tee /etc/apt/apt-mirrors.txt >/dev/null
done
exit 1
