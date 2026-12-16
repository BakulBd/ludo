# Orbit Ludo চালু করার নির্দেশিকা

ডোমেইন `ludo.cloudclone.io` এবং আপনার দেওয়া VPS IP `187.53.137.192`। একটি Docker কনটেইনারে গেম সার্ভার, ওয়েবসাইট ও অ্যাডমিন প্যানেল চলবে। SQLite থাকবে `orbit-ludo_game_data` ভলিউমে। সার্ভারের বর্তমান HTTPS প্রক্সিই ব্যবহার করুন।

## ১। DNS ও সার্ভার পরীক্ষা

DNS-এ `ludo` নামে A রেকর্ড দিন `187.53.137.192`। ভুল AAAA রেকর্ড থাকলে আগে ঠিক করুন। প্রক্সির জন্য 80 ও 443/TCP খোলা রাখুন। SSH-এর বর্তমান পোর্ট বা অন্য সাইটের কনফিগ বদলাবেন না। অ্যাপের 5050 পোর্ট শুধু 127.0.0.1 থেকে পাওয়া যাবে।

Ubuntu-তে Docker Engine ও Compose v2 লাগবে। আগে বর্তমান অবস্থা দেখুন।

```bash
docker version
docker compose version
sudo ss -ltnp | grep -E ':(80|443|5050)\b' || true
getent ahostsv4 ludo.cloudclone.io
docker compose ls
```

5050 অন্য অ্যাপ ব্যবহার করলে .env-এর APP_PORT আর প্রক্সির গন্তব্য একসঙ্গে বদলান। একই নামে কোনো Compose প্রজেক্ট থাকলে নিচের আপডেট পদ্ধতি ব্যবহার করুন।

## ২। প্যাকেজ পাঠানো

লোকাল প্রজেক্ট ফোল্ডার থেকে চালান। SSH ব্যবহারকারীর নাম নিজেরটি দিন। প্রথমবার নতুন ফোল্ডার ব্যবহার করুন। `.env` ফাইলে অ্যাডমিনের সল্টেড হ্যাশ রয়েছে। এটি ব্যক্তিগত রাখুন।

```bash
VPS_USER=YOUR_SSH_USER
SERVER="$VPS_USER@187.53.137.192"
ssh "$SERVER" 'umask 077 && mkdir "$HOME/orbit-ludo"' &&
scp release/orbit-ludo-vps.tar.gz release/SHA256SUMS .env "$SERVER:orbit-ludo/"
```

VPS-এ লগইন করে চালান।

```bash
cd ~/orbit-ludo
chmod 600 .env
sha256sum -c SHA256SUMS
tar -xzf orbit-ludo-vps.tar.gz
bash deploy/start.sh
curl -fsS http://127.0.0.1:5050/health
```

প্রধান কমান্ড `bash deploy/start.sh`। Linux x86_64-এ প্যাকেজের প্রস্তুত ইমেজ লোড হবে। ARM-এ সোর্স থেকে বিল্ড হবে, ইন্টারনেট লাগবে। সরাসরি সোর্স থেকে চালাতে `docker compose up -d --build --wait`। .env ছাড়া চালালে অ্যাডমিন লগইন নিষ্ক্রিয় থাকবে।

## ৩। একটি HTTPS প্রক্সি বাছুন

**বর্তমান Caddy থাকলে** অন্য সাইট অক্ষুণ্ণ রেখে শুধু এই ডোমেইনের নতুন ব্লক যোগ করুন। একই ডোমেইনের ব্লক আগে থাকলে সেটি আগে পর্যালোচনা করুন। `deploy/Caddyfile`-এ প্রস্তুত উদাহরণ আছে।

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

Caddy নিজে TLS সার্টিফিকেট নেবে। একেবারে নতুন সার্ভারে কোনো প্রক্সি না থাকলে আগে Ubuntu-তে Caddy ইনস্টল করে একই ধাপ অনুসরণ করুন।

**Nginx থাকলে** Caddy লাগবে না। ডোমেইনের আলাদা HTTPS server ব্লকে `deploy/nginx.conf`-এর location অংশ বসান। আগে থেকে location / থাকলে ডুপ্লিকেট করবেন না। নতুন সাইটে আগে আলাদা HTTP ব্লক করে আপনার বর্তমান TLS ব্যবস্থায় সার্টিফিকেট নিন। নিচের উদাহরণ শুধু নতুন সাইটে, Certbot ও Nginx প্লাগইন ইনস্টল থাকা অবস্থায় প্রযোজ্য।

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

একই হোস্টে চলা প্রক্সি ধরে এই সেটআপ করা। প্রক্সিও Docker-এ চললে তার নিজস্ব 127.0.0.1 দিয়ে হোস্টে পৌঁছানো যাবে না। তখন একই ব্যক্তিগত নেটওয়ার্কে প্রক্সি ও game সার্ভিস যুক্ত করে `game:3000` গন্তব্য দিন। বাইরের জন্য অ্যাপ পোর্ট উন্মুক্ত করবেন না।

## ৪। স্বাস্থ্য, অ্যাডমিন ও লগ

```bash
curl -fsS https://ludo.cloudclone.io/health
docker compose ps
docker compose logs --tail 100 -f game
```

অ্যাডমিন প্যানেল `https://ludo.cloudclone.io/admin`। ব্যবহারকারী `Bakul`। শেয়ার করা পাসওয়ার্ডটি প্রকাশ্যে চালুর আগে বদলানো ভালো। নিচের কমান্ড VPS-এ প্রজেক্টের ভেতরে Bash-এ চালান। এটি চালানোর পর আগের অ্যাডমিন সেশন বন্ধ হবে।

```bash
read -rsp 'নতুন অ্যাডমিন পাসওয়ার্ড দিন ' PW && echo
printf '%s' "$PW" | docker run -i --rm --user "$(id -u):$(id -g)" -v "$PWD:/work" -w /work orbit-ludo:local node deploy/password.mjs
unset PW
docker compose up -d --no-build --force-recreate --wait
```

অ্যাডমিন লবিতে হোস্ট, আসন, দল বদলাতে ও সেশন বাতিল করতে পারেন। কোনো রুম বন্ধ করলে সবার খেলা শেষ হবে। চ্যাট কেবল রুমের সদস্যরা দেখেন। বার্তা সাত দিন পরে মুছে যায়। ব্যাকআপে পুরোনো বার্তা থাকতে পারে, সেগুলোও নিরাপদে রাখুন ও সময়মতো মুছুন।

## ৫। ব্যাকআপ ও রিস্টোর

```bash
cd ~/orbit-ludo
bash deploy/backup.sh
ls -lh backups
```

SQLite অনলাইন ব্যাকআপ থেকে `backups/*.sqlite` তৈরি হয়। অন্য নিরাপদ স্থানে কপি রাখুন। রিস্টোর করলে ব্যাকআপের পরের চাল ও বার্তা হারাবে। কেউ খেলছেন না এমন সময়ে নিচের কমান্ডে সঠিক ফাইলের নাম দিন। স্ক্রিপ্টটি আগে বর্তমান ডেটার আরেকটি ব্যাকআপ নেবে, অ্যাপ বন্ধ করবে, ফাইল পরীক্ষা করে প্রতিস্থাপন করবে এবং আবার চালাবে।

```bash
bash deploy/restore.sh backups/REPLACE_WITH_BACKUP_NAME.sqlite
```

## ৬। নিরাপদ আপডেট, রোলব্যাক ও অপসারণ

নতুন আর্কাইভ ও চেকসাম `~/orbit-next`-এ পাঠান। বর্তমান .env অক্ষুণ্ণ রাখুন। একই Compose নাম ও ডেটা ভলিউম ব্যবহার করুন। নতুন ও পুরোনো সার্ভার একসঙ্গে চালাবেন না।

```bash
cd ~/orbit-ludo
bash deploy/backup.sh
docker image tag orbit-ludo:local orbit-ludo:rollback
cd ~/orbit-next
sha256sum -c SHA256SUMS && tar -xzf orbit-ludo-vps.tar.gz
cp -p ~/orbit-ludo/.env .env
bash deploy/start.sh
curl -fsS https://ludo.cloudclone.io/health
```

সমস্যা হলে আগের ফোল্ডারে ফিরে চালান। ডেটা ফরম্যাট বদলালে আগে নেওয়া ব্যাকআপও রিস্টোর করুন।

```bash
cd ~/orbit-ludo
TAG=rollback docker compose up -d --no-build --wait
```

অ্যাপ সরানোর জন্য সক্রিয় ফোল্ডারে `docker compose down`। এতে ম্যাচের ডেটা থাকবে। আবার চালাতে `docker compose up -d --no-build --wait`। ডেটা রাখতে হলে `down -v` চালাবেন না। প্রক্সিতে শুধু এই ডোমেইনের ব্লক সরিয়ে যাচাই ও রিলোড করুন।

## ৭। দুই ফোনে শেষ পরীক্ষা

১. প্রথম ফোনে রুম খুলে দ্বিতীয় ফোনে লিংক পাঠান। দ্বিতীয় ফোনে নাম ও অ্যাভাটার বেছে যোগ দিন।

২. খেলা শুরু করে উজ্জ্বল পাশা চাপুন। প্রথম তিন রোলে ৬ এসেছে কি না দেখুন। সেটিংসে স্বয়ংক্রিয় চাল বন্ধ করে, পাশা পড়ার পর রিফ্রেশ করুন। একই ফল ও গুটি থাকার কথা।

৩. চ্যাট ও ইমোজি পাঠান। এক ফোনের ইন্টারনেট সাময়িক বন্ধ করুন। সার্ভার সংযোগ বিচ্ছিন্ন ধরা ও সেই আসনের পালা আসার পর পাঁচ সেকেন্ডের বিরতি শেষে বট খেলবে। একই ব্রাউজারে ফিরলে আসন ফেরত পাবেন।

৪. দুই পক্ষের সব গুটির অবস্থান মিলিয়ে দেখুন। রিম্যাচে সবাই সম্মতি দিন। চার বন্ধুর সঙ্গে দলীয় ম্যাচেও সঙ্গীর গুটি চালানো ও আট গুটির জয় পরীক্ষা করুন।
