# Orbit Ludo · Discord Activity

এই গাইডটি অ্যাপ `1583509243405795360` এবং `https://ludo.cloudclone.io` ডোমেইনের জন্য। কোড ও Portal-এর সেটিং আলাদা। Portal-এ মালিকের কাজ সম্পন্ন না হওয়া পর্যন্ত Activity প্রকাশ করবেন না। ব্রাউজার গেম চালাতে Discord লাগে না।

## খেলতে শুরু করুন

[Discord-এ Orbit Ludo খুলুন](https://discord.com/activities/1583509243405795360) অথবা [Discord-এর জন্য যোগ করুন](https://discord.com/oauth2/authorize?client_id=1583509243405795360)। ব্রাউজারে Discord App Launched দেখালে Continue to Discord বেছে নিন। Activity খুললে Invite Friends থেকে বন্ধুকে ডাকুন। ব্রাউজার থেকে বন্ধুকে আনতে Copy link দিয়ে ব্যক্তিগত রুমের লিংক শেয়ার করুন।

[বাংলা নির্দেশিকা](https://ludo.cloudclone.io/discord?lang=bn) · [বাংলায় খেলুন](https://ludo.cloudclone.io/bn) · [English](https://ludo.cloudclone.io/)

১৯ ডিসেম্বর ২০২৬ তারিখে Discord Web-এ অ্যাকাউন্ট দিয়ে সরাসরি লিংক থেকে আসল Activity চালু করা হয়েছে। দ্বিতীয় একটি ব্রাউজার থেকে অতিথি একই রুমে যোগ দিয়ে দুই খেলোয়াড়ের ম্যাচ খেলেছেন। দুই প্রান্তের পাশার ফল ও পালা মিলেছে। গেস্ট পেজ পুনরায় খুললে একই আসনে ও পালায় ফেরা গেছে। অন্য ব্যক্তিকে কোনো আমন্ত্রণ পাঠানো হয়নি।

## দর্শক ও আমন্ত্রণ

**Join by code** থেকে কোড বা লিংক দিয়ে **Watch match** চাপলে বর্তমান লবি ছেড়ে দর্শক হিসেবে অন্য রুমে যাওয়া যায়। লক্ষ্য রুমে প্রবেশ ব্যর্থ হলে আগের আসন থাকে। খেলা শুরু হয়ে গেলে বা রুম পূর্ণ হলে নতুন দর্শক Activity থেকেই সরাসরি দেখতে পারেন। রিলোডের জন্য কেবল ওই ব্যক্তি, রুম ও Activity-এর সঙ্গে যুক্ত অস্থায়ী চিহ্ন থাকে। দর্শকের Rich Presence-এ রুম কোড বা খেলোয়াড় হিসেবে আসন দেখানো হয় না।

দর্শক খেলোয়াড়ের নাম চাপলে বোর্ড তাঁর দিক থেকে দেখা যায়। আবার চাপলে আগের কোণে ফিরে যায়। চোখের বোতাম থেকে দর্শক লিংক নিন। **Copy link** ব্রাউজারের অনুমতি মেনে কাজ করে। অনুমতি না পেলে লেখাটি নির্বাচন করে কপি করুন বা ব্রাউজারে খুলুন। **Invite Friends** Discord-এর নিজস্ব আমন্ত্রণ উইন্ডো ব্যবহার করে। ওয়েবের অন্য রুমে যোগ দিলে সেই রুমের লিংক দেখায়।

## প্রোডাকশন সেটিংস

১৮ ডিসেম্বর ২০২৬ তারিখে [প্রথম Discord রিলিজ](https://github.com/BakulBd/ludo/actions/runs/50342577787) প্রকাশিত হয়েছে। Developer Portal-এ অ্যাপের Verification সম্পন্ন হয়েছে। [Discovery](https://discord.com/developers/applications/1583509243405795360/discovery/status) চালু আছে। ১৯ ডিসেম্বর ২০২৬ তারিখে Developer Portal-এ Orbit Ludo Community Server, অ্যাপের লিংক ও সেভ করা বর্ণনা পুনরায় যাচাই করা হয়েছে। নতুন তথ্য Discovery-তে দেখা দিতে ২৪ ঘণ্টা পর্যন্ত লাগতে পারে।

`main` থেকে [CI/CD](DEPLOY.md) একই বিল্ড ওয়েব ও Discord Activity-তে প্রকাশ করে। চলতি খেলার মাঝখানে পেজ নিজে থেকে রিলোড হয় না। Discord Activity আবার খুললে নতুন কোড লোড হয়। Portal-এর আইকন, ট্যাগ, বিবরণ বা নীতির সেটিং বদলাতে হলে আলাদাভাবে Portal-এ সংরক্ষণ করতে হয়।

| সেটিং | সংরক্ষিত মান |
| --- | --- |
| Activity URL Mapping | `/` → `ludo.cloudclone.io` |
| OAuth2 Redirect | `https://ludo.cloudclone.io/discord` |
| Install | User Install ও Guild Install, `applications.commands` |
| Launch | Discord পরিচালিত `launch`, type 4, handler 2 |
| Platform | Web, iOS ও Android চালু। ফোন ও ট্যাবলেটের orientation Unlocked |
| Maximum Participants | ৩৬ জন। খেলোয়াড়ের আসন ৪টি, দর্শক সংযোগ সর্বোচ্চ ৩২টি। হোস্ট দর্শক প্রবেশ বন্ধ রাখতে পারেন। |
| Proxy Authentication | চালু |
| Rich Presence | `orbit_ludo` অ্যাসেট ও আমন্ত্রণের কভার |

সরাসরি HTTPS, দুই origin-এর WSS upgrade, Discord-এর আসল প্রক্সি দিয়ে পেজ ও Engine.IO সংযোগ যাচাই করা হয়েছে। Orbit Ludo সার্ভার থেকে আসল Activity খুলে ওয়েব অতিথির যোগদান, রিলোড, প্রস্থান ও আলাদা দর্শক সংযোগ যাচাই করা হয়েছে। অনুমোদিত অ্যাডমিন রিপোর্টে ইউজারনেম, অ্যাকাউন্ট আইডি ও সঠিক সার্ভার মিলেছে। চ্যানেলের তথ্য রিপোর্টে নেই। একটি স্থানীয় পরীক্ষার parent দিয়ে আসল প্রক্সি থেকে SDK চালু করে অনুমতি বাতিলের পথও পরীক্ষা করা হয়েছে। সত্যিকারের দুই Discord অ্যাকাউন্টে অনুমোদন, নেটিভ আমন্ত্রণ ও প্রোফাইলের অবস্থা আলাদা করে পরীক্ষা করতে হবে। অ্যাপের মালিকের ব্যক্তিগত পরিচয় যাচাই এবং ঘোষণায় সম্মতি কোনো স্বয়ংক্রিয় পরীক্ষার অংশ নয়।

## সাপোর্ট সার্ভার

সার্ভারে ঢুকে **#rules** থেকে বাংলা ও ইংরেজি নিয়ম পড়ুন। সাধারণ সদস্যদের জন্য এই চ্যানেল শুধু পড়ার। খেলা খুলুন **#play-ludo** থেকে। সাধারণ সহায়তার জন্য **#support** ব্যবহার করুন। ব্যক্তিগত রিপোর্ট বা তথ্য মোছার অনুরোধের জন্য [যোগাযোগ ফর্ম](https://www.bakul.tech/contact) ব্যবহার করুন। চ্যাটে ব্যক্তিগত তথ্য বা রুমের লিংক প্রকাশ করবেন না।

## Discovery প্রোফাইল

[Discovery Settings](https://discord.com/developers/applications/1583509243405795360/discovery/settings) পাতায় সাপোর্ট সার্ভার Orbit Ludo ও ভাষা English, US। [Play Orbit Ludo](https://ludo.cloudclone.io/), [GitHub](https://github.com/BakulBd/ludo), [Support](https://www.bakul.tech/contact), [How to play](https://ludo.cloudclone.io/discord) ও [প্রচ্ছদ](https://ludo.cloudclone.io/preview.jpg) ব্যবহার করা হয়েছে।

**Summary**

Play free 3D Ludo with 2–4 players. Start a private Classic or 2v2 game, invite web friends or watch live. No ads.

**Expanded description**

```markdown
## Bring friends to the same board
Open Orbit Ludo in Discord and choose **Invite Friends**, or share a private link with someone playing on the web. Already have a room? Choose **Join by code** and paste the code or invite link.

## Choose your match
Play Classic with two to four players or team up for 2v2. Check the rules in the lobby. When your color lights up, tap the die and then a glowing piece.

## Watch with friends
Open a spectator link or choose **Watch match** with a room code. Up to 32 spectators can follow the board and reactions. Room chat stays with the players. Keep your links private.

## Come back to your seat
If your connection drops, a bot can take your turns until you return. Switch between 3D and 2D boards and play in English or বাংলা.
```

[Visualizer](https://discord.com/developers/applications/1583509243405795360/rich-presence/visualizer) প্রিভিউ দেখায়। প্রোফাইলে কী দেখা যাবে তা খেলা থেকে [Embedded App SDK](https://docs.discord.com/developers/rich-presence/using-with-the-embedded-app-sdk) দিয়ে পাঠানো হয়। খালি আসন কেবল একই Activity-র লবির জন্য দেখায়। বোর্ডের খেলোয়াড় ও দর্শকের অবস্থা আলাদা। রুম কোড, চ্যানেল, আইডি, ব্যক্তিগত লিংক বা Join secret পাঠানো হয় না। যোগ দেওয়ার যোগ্যতা অনুযায়ী Discord নিজে Join বা Ask to Join দেখায়। প্রয়োজনে লবির Invite Friends ব্যবহার করুন।

[Claim Game](https://docs.discord.com/developers/platform/claim-your-game) প্রকাশিত Steam গেমের জন্য আলাদা প্রক্রিয়া। Activity চালাতে এর প্রয়োজন নেই।

## অ্যাপের তথ্য

[General Information](https://discord.com/developers/applications/1583509243405795360/information) পাতায় প্রকাশের আগে নিচের তথ্য পর্যালোচনা করুন।

| ক্ষেত্র | মান |
| --- | --- |
| Name | Orbit Ludo |
| Description | Play free 3D Ludo with friends on Discord and the web. Start a private Classic or 2v2 match for 2–4 players, watch live, and return to your seat after a disconnect. No extra signup or ads. |
| Tags | Ludo, Board Games, Multiplayer, Casual, Strategy |
| Terms of Service | https://ludo.cloudclone.io/terms |
| Privacy Policy | https://ludo.cloudclone.io/privacy |
| Install Link | https://discord.com/oauth2/authorize?client_id=1583509243405795360 |
| ওয়েব থেকে Discord চালুর সহায়তা | https://ludo.cloudclone.io/discord |
| Icon ও Rich Presence asset | [orbit_ludo.png](discord/orbit_ludo.png) · 1024 × 1024 · asset key `orbit_ludo` |
| Activities → Art Assets | [Cover](discord/cover.png) ও [Background](discord/background.png) · 1600 × 900 |
| Video Preview | [preview.mp4](discord/preview.mp4) · 640 × 360 · ১০ সেকেন্ডের কম |

Privacy এবং Terms পাতায় ওয়েব ও Activity, প্রোফাইল, চ্যাট, প্রশাসকের ক্ষমতা, তথ্য মোছা ও অপব্যবহার রিপোর্ট করার পথ রয়েছে। বাংলা সংস্করণে `?lang=bn` যুক্ত করুন। রিপোর্ট ও তথ্য মোছার অনুরোধের জন্য [ব্যক্তিগত যোগাযোগ ফর্ম](https://www.bakul.tech/contact) ব্যবহার করা হয়েছে। প্রকাশের আগে অপারেটর, যোগাযোগ ফর্ম, তারিখ, তথ্য সংরক্ষণের সময় ও প্রযোজ্য আইন মিলিয়ে নিন। পাবলিক লিংক দুটোতে HTTPS দিয়ে লগইন ছাড়া 200 আসার পর Portal-এ দিন।

## মালিক ও যাচাই

1. আগে থেকেই সঠিক টিমের মালিকানায় থাকলে আর Transfer করার দরকার নেই। প্রয়োজনে [Developer Teams](https://discord.com/developers/teams) থেকে নিজের নিয়ন্ত্রণে থাকা টিম তৈরি বা নির্বাচন করুন। বর্তমান মালিকের অ্যাকাউন্টে General Information → Change Owner দিয়ে সঠিক টিমে Transfer নিশ্চিত করুন। টিমের সদস্যরা কোন অ্যাপ দেখতে পারবেন তা আগে পর্যালোচনা করুন। [Discord Teams](https://docs.discord.com/developers/topics/teams#adding-apps-to-a-team)
2. মালিকসহ প্রত্যেক সদস্যের ইমেইল যাচাই এবং [2FA](https://support.discord.com/hc/en-us/articles/219576828-Setting-up-Two-Factor-Authentication) সম্পন্ন করুন। ব্যাকআপ কোড নিজের কাছে রাখুন।
3. অ্যাপের নাম, বিবরণ, কমান্ড, অনুবাদ ও role connection metadata পর্যালোচনা করুন। প্রস্তাবিত নাম Orbit Ludo ও ডিফল্ট Launch যথেষ্ট। অপ্রয়োজনীয় metadata তৈরি করবেন না। Portal কোন শর্ত অসম্পূর্ণ দেখাচ্ছে তা সেখানেই মিলিয়ে নিন।
4. নিচের Installation, Activity ও পরীক্ষার ধাপ শেষ করুন। দলীয় মালিক [App Verification](https://discord.com/developers/applications/1583509243405795360/verification-onboarding) খুলে পরিচয় যাচাই সম্পন্ন করবেন। নাম ও মালিকানা যাচাইয়ের পরে বদলাতে Discord সহায়তার প্রয়োজন হতে পারে।
5. মালিক নিজে [Developer Terms](https://support-dev.discord.com/hc/en-us/articles/8562894815383-Discord-Developer-Terms-of-Service) এবং [Developer Policy](https://support-dev.discord.com/hc/en-us/articles/8563934450327-Discord-Developer-Policy) পর্যালোচনা করে প্রযোজ্য হলে সম্মতি দেবেন। সব যোগ্যতা পূরণ হলে Verify App চাপুন। [Discord-এর যাচাই নির্দেশনা](https://support-dev.discord.com/hc/en-us/articles/23926564536471)
6. যাচাই ও ব্যক্তিগত পরীক্ষার পরে Discovery পাতার শর্ত, প্রোফাইল, সহায়তার তথ্য ও প্রচ্ছদ সম্পন্ন করে Enable Discovery দিন। তালিকায় দেখা দিতে সময় লাগতে পারে। [Discovery নির্দেশনা](https://docs.discord.com/developers/discovery/enabling-discovery)

## Installation ও Activity

- [Installation](https://discord.com/developers/applications/1583509243405795360/installation) থেকে User Install ও Guild Install চালু করুন। Install Link-এ **Discord Provided Link** এবং উভয়ের Default Install Settings-এ `applications.commands` নির্বাচন করুন। Save করে লিংকটি উপরেরটির সঙ্গে মিলিয়ে নিন। কোনো Administrator permission চায় না। [Install link](https://docs.discord.com/developers/resources/application#install-links)
- [OAuth2](https://discord.com/developers/applications/1583509243405795360/oauth2) এর Redirects-এ `https://ludo.cloudclone.io/discord` রাখুন। এটি এই অ্যাপের একমাত্র নিবন্ধিত Redirect URI। Activity-তে SDK নিজে অনুমোদনের ফল নেয় এবং নিজেই খেলায় ফেরায়। ওয়েবের অতিথিদের জন্য Discord OAuth লাগে না। খেলা `identify` ও `rpc.activities.write` চায়। সার্ভার থেকে চালু করলে ঐচ্ছিক `guilds` অনুমতি চায়। স্বাক্ষরিত `guild_id` বা যাচাই করা Activity instance-এর সার্ভার আইডির ঠিক আগের আইডি থেকে [Discord API](https://docs.discord.com/developers/resources/user#get-current-user-guilds) দিয়ে একটি ফল চাওয়া হয়। আইডি মিললেই নাম ও সার্ভার আইডি কেবল অ্যাডমিনের সক্রিয় তালিকায় দেখা যায়। অনুমতি না দিলে বা যাচাই না হলে খেলা চলে। চ্যানেলের নাম পড়া হয় না। Discord চ্যাট বা ব্যক্তিগত বার্তা সংগ্রহ করা হয় না। ডিফল্ট ইনস্টল স্কোপ আলাদা। [Discord Activity setup](https://docs.discord.com/developers/activities/building-an-activity)
- [Activities → Settings](https://discord.com/developers/applications/1583509243405795360/embedded/settings) থেকে Activities চালু করুন। Web, Desktop, iOS ও Android-এর উপলব্ধ অপশন নির্বাচন করুন। ডিফল্ট Entry Point **Launch** এবং Discord-এর নিজস্ব Activity launch handler রাখুন। কোনো আলাদা interactions endpoint বা Gateway প্রক্রিয়া লাগে না।
- [URL Mappings](https://discord.com/developers/applications/1583509243405795360/embedded/url-mappings) এ একটিমাত্র root mapping দিন। Prefix `/` এবং Target `ludo.cloudclone.io`। Target-এ protocol, path বা 5050 লিখবেন না। ব্যক্তিগত staging hostname থাকলে প্রথমে সেটি ব্যবহার করুন। বর্তমান অপরিচিত mapping মুছে ফেলবেন না। একই origin দিয়ে `/assets/`, `/portraits/`, `/api/discord/exchange` ও `/socket.io/` চলে। [Discord networking](https://docs.discord.com/developers/activities/development-guides/networking)
- সার্ভারের Public Key পদ্ধতিতে **Proxy Authentication** চালু করুন। এই সুবিধা beta। স্বাক্ষর দিয়ে অ্যাপ, ব্যবহারকারী ও চ্যানেল যাচাই হয়। Discord-এর স্বাক্ষরে instance ID নেই। তাই যাচাই করা চ্যানেলের ভেতরে SDK instance ID অনুযায়ী রুম বাছাই হয়। নির্দিষ্ট instance-এর সদস্যপদও যাচাই করতে একই অ্যাপের server-only Bot token ব্যবহার করুন। Proxy Authentication অনুপলব্ধ হলে Bot token প্রয়োজন। Bot token সেট করলে সব সময় সদস্যপদ যাচাই হয়। স্বাক্ষর পাঠিয়ে থাকলে সেটিও সঠিক হতে হবে। অপরিচিত পরিচয় দিয়ে প্রবেশ বন্ধ থাকে। [Discord multiplayer verification](https://docs.discord.com/developers/activities/development-guides/multiplayer-experience)
- [Activity Art Assets](https://discord.com/developers/applications/1583509243405795360/embedded/assets) এ উপরের প্রচ্ছদ, ব্যাকগ্রাউন্ড ও ভিডিও দিন। Rich Presence → Art Assets-এ PNG-টির নাম `orbit_ludo` রাখুন। অ্যাপের নাম থেকেই Playing Orbit Ludo আসে। রুম কোড, আমন্ত্রণ URL বা OAuth তথ্য presence-এ যায় না। কার প্রোফাইলে Join বা Ask to Join দেখা যাবে Discord নির্ধারণ করে। [Rich Presence](https://docs.discord.com/developers/rich-presence/using-with-the-embedded-app-sdk)

## সার্ভারের পরিবেশ

পূর্বে প্রকাশিত client secret Portal-এর OAuth2 পাতা থেকে Reset করুন। নতুনটি শুধু সার্ভারের ব্যক্তিগত `.env`-তে দিন। পুরোনো ফাইলের অন্য সেটিং অক্ষত রাখুন। নতুন secret, ID key বা Bot token চ্যাটে, ক্লায়েন্টে, CI build arguments বা আর্কাইভে দেবেন না।

| চলক | ব্যবহার |
| --- | --- |
| DOMAIN, APP_PORT | `ludo.cloudclone.io`, `5050`। শুধু লোকাল পোর্টে Docker |
| DISCORD_CLIENT_ID | `1583509243405795360` |
| DISCORD_PUBLIC_KEY | `08f4a1580e5c49cbc95b8921148de9f47212b37cf8f22a202d539fde9ae133d8` |
| DISCORD_CLIENT_SECRET | নতুন OAuth2 secret। ফাঁকা থাকলে ওয়েব গেম চলে, Activity বন্ধ |
| DISCORD_ID_KEY | প্রথম চালুর আগে `openssl rand -hex 32` দিয়ে তৈরি করুন। স্থায়ীভাবে ও নিরাপদে রাখুন। ফাঁকা থাকলে client secret দিয়ে একমুখী পরিচয় তৈরি হয়। পরিচয় তৈরির কী বদলালে আগের আসন ও রুমের মিল হারায় |
| DISCORD_BOT_TOKEN | ঐচ্ছিক। নির্দিষ্ট instance-এর সদস্য যাচাইয়ের জন্য সুপারিশকৃত। প্রয়োজন না হলে ফাঁকা রাখুন |
| ADMIN_USERNAME, ADMIN_HASH | বিদ্যমান অ্যাডমিন কনফিগ রাখুন। আগে শেয়ার করা পাসওয়ার্ড বদলান |

`chmod 600 .env` দিন। রুম, ব্যাকআপ ও সার্ভার লগের জন্য এনক্রিপ্ট করা ডিস্ক ও সীমিত প্রবেশাধিকার ব্যবহার করুন। Authorization, request body, proxy headers বা query-তে থাকা ticket লগ করবেন না। HTTP origin ও WebSocket upgrade পাস করতে হবে। সাইটব্যাপী X-Frame-Options জোর করে বসাবেন না। গেমের সার্ভার শুধুমাত্র Activity launch-এর জন্য Discord frame অনুমোদন করে। অন্য সাইট বা Nginx-এর অন্য ব্লক বদলানোর দরকার নেই।

স্বল্পমেয়াদি টিকিট মেমরিতে থাকে। রিস্টার্টে SDK আবার অনুমতি যাচাই করে। SQLite-তে Discord-এর অ্যাকাউন্ট বা সার্ভারের সংখ্যার আইডি, প্রদর্শিত নাম বা ছবির URL রাখা হয় না। অ্যাডমিনের ম্যাচের ইতিহাসে ইউজারনেম, অনুমতি নিয়ে যাচাই করা সার্ভারের নাম ও একমুখী পরিচয়চিহ্ন ম্যাচ শেষ বা রুম বন্ধের পর সাত দিন পর্যন্ত থাকে। চ্যানেলের নাম বা Discord-এর বার্তা সংগ্রহ করা হয় না। রিস্টার্টের পর প্লেয়ার ফেরার আগে নাম Discord player দেখা যেতে পারে। চ্যাট ৭ দিন থাকে। ব্যবহারকারীর অনুরোধ যাচাই করে নির্দিষ্ট রুমের চ্যাট/আসন অপসারণ, সক্রিয় টিকিট বাতিল ও ব্যাকআপ থেকে পুনরুদ্ধারের ক্ষেত্রে মুছতে বলা তথ্যের ব্যবস্থা নিন।

## একই টেবিলে খেলুন

- একই Activity-তে ২–৪ জনকে স্বয়ংক্রিয়ভাবে একত্র করা হয়। ৪ জন হলে Classic বা 2v2 বাছা যায়। হোস্ট বিচ্ছিন্ন হলে স্বাভাবিক ৬০ সেকেন্ডের সুযোগ ও বটের নিয়ম প্রযোজ্য।
- লবিতে Invite Friends চাপলে অনুমোদিত চ্যানেলে Discord-এর ডায়ালগ খোলে। DM, অনুমতির সীমা বা ব্যক্তিগত ব্রাউজার রুমে লিংক কপি করা যায়। লিংক যাঁর কাছে যাবে, রুম খোলা থাকলে তিনি যোগ দিতে পারবেন। [Discord invites](https://docs.discord.com/developers/activities/development-guides/user-actions)
- Activity লবিতে **Invite Friends**-এর পাশেই **Join by code** আছে। ছয় অক্ষরের রুম কোড বা আমন্ত্রণের লিংক দিন। নতুন রুমে ঢুকতে না পারলে আগের আসন থাকবে। অন্যরা আগের রুমেই খেলা চালিয়ে যেতে পারবেন। ছোট পর্দায় **Rules** চাপলে গেমের নিয়ম ও হোস্টের সেটিংস পাওয়া যাবে।
- নাম ও ছবি Discord থেকে আসে। ব্রাউজারে আগের নাম ও অ্যাভাটার বাছাই থাকে। এক Discord ব্যবহারকারী এক রুমে এক আসন পান। আলাদা ওয়েব গেস্টের সঙ্গে Discord পরিচয় স্বয়ংক্রিয়ভাবে মেলানো হয় না।
- সবাই Activity বন্ধ করলে পরবর্তী launch-এ Discord নতুন instance দিতে পারে। চলমান রুমের কোড রেখে দিন। রুম সচল থাকলে কোড দিয়ে একই Discord পরিচয়ে আবার যোগ দেওয়া যায়।

## স্টেজিং, প্রকাশ ও রোলব্যাক

1. [VPS গাইড](VPS-BN.md) অথবা [পরিচালিত ইনস্টলেশন](DEPLOY.md) অনুযায়ী বর্তমান ইনস্টলেশন চিহ্নিত করুন। একই ডোমেইনের জন্য দ্বিতীয় প্রোডাকশন স্ট্যাক চালাবেন না। আলাদা staging project, port, data ও HTTPS hostname দিয়ে প্রথম পরীক্ষা করুন। স্থানীয় পরীক্ষায় আলাদা Compose project, TLS ও Nginx ব্যবহার করা হয়েছে। প্রোডাকশনের আগে VPS-এও আলাদা অস্থায়ী কনটেইনার ও ডেটাবেস দিয়ে পরীক্ষা করা হয়েছে।
2. চালু সংস্করণের image tag ও Compose কপি রাখুন। এই পরিচালিত সার্ভারে `cd ~/orbit-ludo && bin/backup`, ম্যানুয়াল ইনস্টলে `bash deploy/backup.sh` ব্যবহার করুন। ম্যানুয়াল ও পরিচালিত সেটআপে ডেটার অবস্থান আলাদা।
3. ম্যানুয়াল প্যাকেজে `sha256sum -c SHA256SUMS` মিলিয়ে খালি ডিরেক্টরিতে extract করুন। আগের project name, volume, port ও গোপন সেটিং বজায় রেখে `bash deploy/start.sh` চালান। আগে থেকেই পরিচালিত VPS হলে অনুমোদনের পর CI-এর নির্দিষ্ট build tag দিয়ে `bin/deploy sha-<commit>` ব্যবহার করুন। মূল শাখায় push করার আগে DEPLOY সেটিং দেখুন।
4. ডিপ্লয়ের পর Node 24 থাকা যেকোনো বিশ্বাসযোগ্য মেশিন থেকে `node deploy/verify-discord.mjs` চালান। staging-এর জন্য শেষে `https://staging-hostname` দিন। প্রোডাকশনে এই পরীক্ষা Discord প্রক্সি দিয়ে WSS, ওয়েব ও Activity-র রিলিজ নম্বর এবং JS ও CSS ফাইলের SHA-256 মিলিয়ে দেখে। প্রত্যাশিত কমিট নির্দিষ্ট করতে `EXPECT_REVISION=$(git rev-parse HEAD) node deploy/verify-discord.mjs` চালান। আসল OAuth ও আমন্ত্রণ দুই অ্যাকাউন্টে আলাদাভাবে যাচাই করুন।
5. ফেরাতে হলে আগের সফল ডিপ্লয়ের ট্যাগ দেখুন। Discord সমর্থনসহ আগের সংস্করণে ফিরতে একই অ্যাপ ডিরেক্টরিতে উদাহরণস্বরূপ `ORBIT_NO_PULL=1 bin/deploy sha-c2fbb42` (স্থানীয় ইমেজ থাকলে) অথবা `bin/deploy sha-<previous>` অথবা আগের ম্যানুয়াল Compose ডিরেক্টরি থেকে একই project/volume রেখে `TAG=previous-tag docker compose up -d --no-build --wait` চালান। আগের image tag বসান। প্রয়োজনে পুরোনো আর্কাইভ থেকে image লোড করুন। ডেটা volume সরাবেন না। নতুন সংস্করণে নতুন টেবিল প্রয়োজন হয় না। ডেটা ক্ষতিগ্রস্ত হলেই ব্যাকআপ restore নিয়ে সিদ্ধান্ত নিন। Discord সমর্থনবিহীন সার্ভারে Discord খেলোয়াড় পুনঃসংযোগ করতে পারবেন না।

## ব্যক্তিগত সার্ভারে মালিকের চূড়ান্ত পরীক্ষা

একটি ব্যক্তিগত test server-এ সীমিত voice ও text channel ব্যবহার করুন। প্রথমে মালিক ও অনুমোদিত development team সদস্য দিয়ে চালু করুন। প্রকাশের আগে Desktop, Web, iOS ও Android-এ যাচাই করুন।

- [ ] অনুমতি বাতিল ও পুনরায় চালু, নাম ও ছবি, প্রোফাইলের artwork, সময়, mode, player count ও অনুমোদিত Ask to Join।
- [ ] Invite Friends থেকে দ্বিতীয় অ্যাকাউন্ট, ব্রাউজার লিংক থেকে গেস্ট, চারজনের Teams, পূর্ণ ও লক করা রুম, ম্যাচ চলাকালে নতুন অতিথি প্রত্যাখ্যান।
- [ ] ফোন ঘোরানো, Discord ছোট করা, ট্যাব বন্ধ করা, নেটওয়ার্ক বদল, হোস্ট ফেরা, টিকিট নবায়ন, নিজস্ব প্রক্সির WebSocket ও Discord-এর proxy headers।
- [ ] ওয়েবের Privacy ও Terms, Settings-এর লিংক, রিপোর্ট গ্রহণের ফর্ম, লিমিটেড অনুমতি ও ডেটা মুছতে পারা।

## কোড ও পরীক্ষার মানচিত্র

| অংশ | পরিবর্তিত ফাইল |
| --- | --- |
| পরিচয় ও গেম | `server/discord.ts`, `server/service.ts`, `shared/discord.ts`, `shared/protocol.ts` |
| ওয়েব ও Activity | `web/src/discord.ts`, `main.tsx`, `avatar.tsx`, `chat.tsx`, `admin.tsx`, `style.css`, `mobile.css`, `finish.css`, `web/vite.config.ts` |
| পাবলিক পাতা | `server/pages.ts`, `web/public/pages.css`, `robots.txt`, `sitemap.xml` |
| বিল্ড ও ডিপ্লয় | `package.json`, `package-lock.json`, `.env.example`, দুই Compose ফাইল, `deploy/vps/env.example`, `deploy/package.sh`, `deploy/verify-discord.mjs`, `.github/workflows/ci.yml` |
| পরীক্ষা | `tests/discord.test.ts`, `discord-fixture.ts`, `discord-browser.ts`, `client.ts`, `flow.ts`, `smoke.mjs` |
| গাইড ও ছবি | `README.md`, `docs/QA.md`, `docs/DISCORD.md`, `docs/discord/`, `docs/screenshots/discord-*.png` |

`npm test` এবং `npm run build && npm run test:discord` চালাতে Node 24, OpenSSL ও Chrome লাগবে। SDK, গেম, ডেটাবেস ও স্থানীয় TLS সংযোগ বাস্তব। Discord parent, OAuth, server API এবং avatar CDN সিমুলেট করা হয়। পরীক্ষার জন্য আসল credentials লাগে না। [লবি](screenshots/discord-lobby.png) · [বোর্ড](screenshots/discord-game.png) · [ল্যান্ডস্কেপ](screenshots/discord-landscape.png)

## টেবিল ছাড়ার পর নতুন খেলা

**Home → Go home → Play new game** চাপলে নতুন লবি তৈরি হয়। **Return to Activity** চাপলে মূল টেবিলে ফেরা যায়। রুম পূর্ণ থাকলে বা খেলা শুরু হয়ে গেলে অন্য টেবিলও খোলা যায়।

- মূল টেবিলে খেলোয়াড় থাকলে নতুন লবির **Share room** থেকে কোড বা লিংক পাঠান। বন্ধুরা **Join by code** দিয়ে ঢুকতে পারবেন। সরাসরি Discord আমন্ত্রণ মূল টেবিলেই যায়।
- সবাই নিজে টেবিল ছেড়ে গেলে প্রথম নতুন খেলাটি Discord-এর মূল টেবিল হয়। কারও সংযোগ সাময়িক বিচ্ছিন্ন হলে আগের টেবিলের আমন্ত্রণ অক্ষুণ্ণ থাকে।
- সক্রিয় খেলা থেকে বের হলে আপনার জায়গায় বট খেলতে পারে। ব্যক্তিগত রুমে ফেরার জন্য কোড বা লিংকটি রেখে দিন।
