import type { Express } from 'express'
import { installLink, launchLink, website } from '../shared/discord.ts'

const contact = 'https://www.bakul.tech/contact'
type Section = [title: string, body: string]
export function publicPages(app: Express) {
  // Static copy only. Never interpolate a Host header, invite, query value or user data.
  app.get(['/terms', '/privacy', '/discord', '/guide'], (req, res) => {
    const bn = req.query.lang === 'bn'
    const l = (en: string, bengali: string) => (bn ? bengali : en)
    const lang = bn ? '?lang=bn' : ''
    const form =
      '<a rel="noreferrer" href="' +
      contact +
      '">' +
      l('Bakul Ahmed’s contact form', 'বাকুল আহমেদের যোগাযোগ ফর্ম') +
      '</a>'
    const reporting: Section = [
      l('Reports and data requests', 'রিপোর্ট ও তথ্য সংক্রান্ত অনুরোধ'),
      l(
        'Use ' +
          form +
          ' to report abuse, ask a question or request access, correction or deletion. Mention Orbit Ludo, the approximate time, your display name and enough context to locate the issue. We may need to confirm ownership. Never send a password, a token or a private invite link.',
        'অপব্যবহার জানাতে, প্রশ্ন করতে, তথ্য দেখতে, সংশোধন বা মুছে ফেলতে ' +
          form +
          ' ব্যবহার করুন। Orbit Ludo-এর নাম, খেলার আনুমানিক সময়, প্রদর্শিত নাম ও ঘটনার বিবরণ দিন। পরিচয় নিশ্চিত করতে হতে পারে। পাসওয়ার্ড, টোকেন বা ব্যক্তিগত আমন্ত্রণ লিংক পাঠাবেন না।',
      ),
    ]
    const privacy: Section[] = [
      [
        l('Weekly leaderboard', 'সাত দিনের লিডারবোর্ড'),
        l(
          'Completed online matches can contribute points, wins and captures for seven days. Other players see a generated game alias and an illustrated avatar. Your room name, Discord profile and chat stay off this board. You can request removal through the contact link below.',
          'অনলাইন ম্যাচ শেষ হলে সাত দিন পর্যন্ত পয়েন্ট, জয় ও গুটি কাটার হিসাব দেখানো হতে পারে। অন্যরা একটি স্বয়ংক্রিয় খেলার নাম ও আঁকা অবতার দেখেন। রুমে ব্যবহৃত নাম, Discord প্রোফাইল ও চ্যাট এখানে দেখানো হয় না। তথ্য সরাতে নিচের যোগাযোগের লিংক ব্যবহার করুন।',
        ),
      ],
      [
        l('Service counts and deletion', 'সমষ্টিগত হিসাব ও তথ্য মোছা'),
        l(
          'We keep daily counts for game starts, invite use, outcomes and rematches for up to 90 days. These counts have no player IDs or messages. After a deletion, a separate record of opaque deletion keys lasts up to seven days so restoring a backup does not bring the content back.',
          'খেলা শুরু, আমন্ত্রণের ব্যবহার, ফল ও রিম্যাচের দৈনিক মোট সংখ্যা ৯০ দিন পর্যন্ত রাখা হয়। এই হিসাবে খেলোয়াড়ের আইডি বা বার্তা থাকে না। ব্যাকআপ ফেরালে মোছা তথ্য যেন ফিরে না আসে, সে জন্য তথ্যবিহীন শনাক্তকরণ কী আলাদাভাবে সাত দিন পর্যন্ত রাখা হয়।',
        ),
      ],
      [
        l('On your device', 'আপনার ডিভাইসে'),
        l(
          'Your browser can save a nickname, avatar choice, language, sound and display settings and the latest local game. The web version caches game files for offline play. A browser guest cookie lasts up to 30 days and lets you reclaim an online seat. Clear site data to remove local saves and cookies. This may prevent reconnection.',
          'ব্রাউজারে ডাকনাম, পছন্দের ছবি, ভাষা, শব্দ, ডিসপ্লে সেটিংস ও সর্বশেষ স্থানীয় খেলা রাখা যায়। ওয়েব সংস্করণ অফলাইনের জন্য গেমের ফাইল রাখে। অনলাইন আসনে ফেরার কুকি সর্বোচ্চ ৩০ দিন থাকে। সাইট ডেটা মুছে দিলে স্থানীয় খেলা ও কুকি মুছে যায় এবং অনলাইন আসনে ফেরা কঠিন হতে পারে।',
        ),
      ],
      [
        l('When you play online', 'অনলাইনে খেলার সময়'),
        l(
          'The game server stores your room, seat, moves, timing, results and guest profile to run the game and restore connections. Players in the room see names, avatars, moves, reactions and room chat. Unless viewing is disabled, anyone with the room code can spectate. Spectators see the board, names, avatars and reactions. Spectators cannot read room chat. The table shows the number of spectator connections. Administrators can watch live online games and reactions, check connection delays, and read, search or remove in-game room messages for moderation, including after a room closes. The server keeps the latest 12 latency readings per live connection in memory. Anyone you share a browser invite with may forward it.',
          'খেলা পরিচালনা ও সংযোগ ফেরাতে সার্ভার রুম, আসন, চাল, সময়, ফলাফল ও অতিথির প্রোফাইল রাখে। রুমের খেলোয়াড়রা নাম, ছবি, চাল, প্রতিক্রিয়া ও চ্যাট দেখতে পান। দর্শক প্রবেশ চালু থাকলে কোড পাওয়া যে কেউ বোর্ড, নাম, ছবি ও ইমোজি দেখতে পারেন। দর্শক চ্যাট পড়তে পারেন না। রুমে দর্শক সংযোগের সংখ্যা দেখা যায়। অ্যাডমিন অনলাইন খেলা ও প্রতিক্রিয়া সরাসরি দেখতে এবং সংযোগের বিলম্ব পরীক্ষা করতে পারেন। চ্যাট পরিচালনার জন্য রুম বন্ধ হওয়ার পরও নির্ধারিত মেয়াদে গেমের বার্তা পড়তে, খুঁজতে ও মুছতে পারেন। সার্ভার প্রতিটি সক্রিয় সংযোগের সর্বশেষ ১২টি পিংয়ের নমুনা মেমোরিতে রাখে। ব্রাউজারের আমন্ত্রণ অন্যকে পাঠানো যায়।',
        ),
      ],
      [
        l('Room sources', 'রুমে আসার উৎস'),
        l(
          'For each seat the game records a broad source label, how you joined and the time of entry. The web app checks the referring site or a campaign tag and keeps the label for this tab. It sends no full referrer address or search terms for this feature. The seat and its match record include these details. We retain daily source totals for 30 UTC days.',
          'প্রতিটি আসনের জন্য রুমে আসার উৎসের নাম, পদ্ধতি ও যোগদানের সময় রাখা হয়। ওয়েব অ্যাপ রেফারার বা ক্যাম্পেইন ট্যাগ থেকে উৎসের নাম নিয়ে এই ট্যাবে রাখে। এই সুবিধার জন্য রেফারারের পুরো ঠিকানা বা সার্চের শব্দ পাঠানো হয় না। আসন ও ম্যাচের রেকর্ডে এই তথ্য থাকে। দৈনিক মোট সংখ্যা ৩০ দিন রাখা হয়, UTC হিসাবে।',
        ),
      ],
      [
        l('Discord Activity', 'Discord Activity'),
        l(
          'With your authorization, we use your Discord ID, username or display name and profile picture to identify your seat. We check the app, channel and Activity instance to route players. Discord may supply a signed request or a participant list. The game uses a one-way identifier for reconnection. When you join another room by code, the Activity tab temporarily remembers an opaque seat or spectator reference so you can reload. Your Discord display name and avatar path stay in server memory. The match record includes your username and the verified launch server name when available. Your device may cache the picture for an hour. Administrators can see a connected player’s Discord username and user ID. With the optional guilds permission, we check the launch server against Discord and show its name and ID to administrators. Other server names are discarded. We do not request channel names or private messages. Reports for moderation can include usernames and server names. The game database does not store OAuth tokens, Discord account IDs or server IDs.',
          'অনুমতি দিলে আসন চিনতে Discord আইডি, নাম ও ছবি ব্যবহার করি। সঠিক রুম পেতে অ্যাপ, চ্যানেল ও Activity-এর পরিচয় যাচাই করি। Discord স্বাক্ষরিত অনুরোধ বা অংশগ্রহণকারীর তালিকা পাঠাতে পারে। পুনঃসংযোগে একমুখী পরিচয়চিহ্ন ব্যবহৃত হয়। কোড দিয়ে অন্য রুমে যোগ দিলে রিলোডের পর ফিরে আসার জন্য Activity ট্যাবে আসন বা দর্শকের একটি অস্থায়ী চিহ্ন রাখা হয়। Discord-এর প্রদর্শিত নাম ও ছবির ঠিকানা সার্ভারের মেমরিতে থাকে। ম্যাচের রেকর্ডে ইউজারনেম এবং অনুমতি পেলে যে সার্ভার থেকে খেলছেন তার যাচাইকৃত নাম থাকে। ডিভাইসে ছবি এক ঘণ্টা ক্যাশ হতে পারে। অ্যাডমিন সংযুক্ত খেলোয়াড়ের Discord ইউজারনেম ও ইউজার আইডি দেখতে পারেন। ঐচ্ছিক guilds অনুমতি পেলে যে সার্ভার থেকে খেলা খুলেছেন সেটি Discord-এর মাধ্যমে যাচাই করে অ্যাডমিনকে তার নাম ও আইডি দেখাই। অন্য সার্ভারের তথ্য বাদ দিই। চ্যানেলের নাম বা ব্যক্তিগত বার্তা চাওয়া হয় না। পরিচালনার রিপোর্টে ইউজারনেম ও সার্ভারের নাম থাকতে পারে। গেমের ডেটাবেসে OAuth টোকেন, Discord অ্যাকাউন্ট বা সার্ভারের আইডি রাখা হয় না।',
        ),
      ],
      [
        l('Activity sharing', 'খেলার অবস্থা শেয়ার'),
        l(
          'Discord receives the mode, session start time, room status and player count for Rich Presence. Visibility depends on your Discord settings. We do not publish room codes in presence or read your Discord messages. You can remove authorization in Discord under User Settings → Authorized Apps. See the <a href="https://discord.com/privacy">Discord Privacy Policy</a>.',
          'Rich Presence-এর জন্য Discord খেলার ধরন, শুরুর সময়, অবস্থা ও খেলোয়াড়ের সংখ্যা পায়। কারা দেখবেন তা Discord সেটিংসের ওপর নির্ভর করে। রুম কোড সেখানে প্রকাশ হয় না এবং আমরা Discord-এর মেসেজ পড়ি না। Discord-এর User Settings → Authorized Apps থেকে অনুমতি সরাতে পারেন। <a href="https://discord.com/privacy">Discord-এর গোপনীয়তা নীতি</a> দেখুন।',
        ),
      ],
      [
        l('How long data stays', 'কতদিন তথ্য থাকে'),
        l(
          'Administrators can review online games for seven days after a match ends or an unfinished room closes. Records include guest nicknames, avatar choices, room sources, seats, results and statistics. A one-way identifier links games played with the same guest session or Discord account. Each move and in-game message expires seven days after it was made. The server cleans up expired records every minute and on startup. Offline games stay on your device. A room normally expires 15 minutes after everyone disconnects. The activity log keeps up to 2,000 entries from the last seven days, which may include guest names and results. Aggregate statistics may remain. A saved match preference uses a one-way identifier. It lasts until the browser guest session expires or, for Discord, until cleared by an administrator or through a deletion request. Restricted backups can contain older records until rotated. The managed deployment keeps the latest 14 backups by default.',
          'অনলাইন ম্যাচ শেষ হলে বা অসমাপ্ত রুম বন্ধ হলে পরবর্তী সাত দিন অ্যাডমিন তার রেকর্ড দেখতে পারেন। এতে অতিথির ডাকনাম, বেছে নেওয়া ছবি, আসার উৎস, আসন, ফল ও পরিসংখ্যান থাকে। একই অতিথি সেশন বা Discord অ্যাকাউন্টের খেলাগুলো একমুখী পরিচয়চিহ্ন দিয়ে মেলানো হয়। প্রতিটি চাল ও গেমের বার্তার মেয়াদ সেই সময় থেকে সাত দিন। সার্ভার প্রতি মিনিটে এবং চালু হওয়ার সময় মেয়াদোত্তীর্ণ রেকর্ড মুছে দেয়। অফলাইন খেলা আপনার ডিভাইসেই থাকে। সবাই চলে যাওয়ার সাধারণত ১৫ মিনিট পর রুমের মেয়াদ শেষ হয়। গত সাত দিনের সর্বশেষ ২,০০০টি ঘটনার লগে অতিথির নাম ও ফলাফল থাকতে পারে। মোট পরিসংখ্যান রাখা হতে পারে। ভবিষ্যৎ খেলার সেটিংস একমুখী পরিচয়চিহ্ন দিয়ে রাখা হয়। ব্রাউজারে অতিথির সেশনের মেয়াদ শেষ হলে তা মুছে যায়। Discord-এর ক্ষেত্রে অ্যাডমিন মুছলে বা মুছে ফেলার অনুরোধ কার্যকর হলে তা মুছে যায়। সুরক্ষিত ব্যাকআপে পুরোনো রেকর্ড থাকতে পারে। পরিচালিত সার্ভারে ডিফল্টভাবে সর্বশেষ ১৪টি ব্যাকআপ থাকে।',
        ),
      ],
      [
        l('Hosting and safety', 'হোস্টিং ও নিরাপত্তা'),
        l(
          'The server and hosting providers process network addresses and request metadata to deliver the service, limit abuse and diagnose failures. We do not sell player data or use advertising trackers. We may share information when legally required. We use support correspondence to address your request. Avoid putting sensitive information in your name or chat.',
          'সেবা দেওয়া, অপব্যবহার কমানো ও সমস্যা নির্ণয়ে সার্ভার ও হোস্টিং সেবাদাতা নেটওয়ার্ক ঠিকানা ও অনুরোধের তথ্য প্রক্রিয়া করে। খেলোয়াড়ের তথ্য বিক্রি বা বিজ্ঞাপনের জন্য ট্র্যাক করি না। আইনি প্রয়োজনে তথ্য দিতে হতে পারে। সহায়তার বার্তা আপনার অনুরোধ সমাধানে ব্যবহৃত হয়। নাম বা চ্যাটে সংবেদনশীল তথ্য দেবেন না।',
        ),
      ],
      reporting,
    ]
    const terms: Section[] = [
      [
        l('Who can play', 'কারা খেলতে পারেন'),
        l(
          'Bakul Ahmed operates Orbit Ludo for personal, recreational play. By playing, you agree to these terms. Meet the minimum age and consent rules where you live. Get permission from a parent or guardian where required. Discord players must also meet Discord’s age requirements and follow its <a href="https://discord.com/terms">Terms</a> and <a href="https://discord.com/guidelines">Community Guidelines</a>.',
          'বাকুল আহমেদ ব্যক্তিগত বিনোদনের জন্য Orbit Ludo পরিচালনা করেন। খেললে আপনি এই শর্ত মেনে নিচ্ছেন। আপনার এলাকার বয়স ও সম্মতির নিয়ম মানুন। প্রয়োজন হলে অভিভাবকের অনুমতি নিন। Discord-এ খেললে তাদের বয়সের নিয়ম, <a href="https://discord.com/terms">শর্ত</a> ও <a href="https://discord.com/guidelines">কমিউনিটি নির্দেশিকা</a> মানতে হবে।',
        ),
      ],
      [
        l('Play fairly', 'সবার সঙ্গে ভালো আচরণ করুন'),
        l(
          'Invite people you trust. Keep room links private. Do not harass, threaten, impersonate, spam, share unlawful content, expose personal information, exploit bugs or disrupt the service. Do not use Orbit Ludo to place bets or play for money or prizes.',
          'বিশ্বস্ত মানুষকে আমন্ত্রণ দিন এবং লিংক গোপন রাখুন। হয়রানি, হুমকি, ভুয়া পরিচয়, স্প্যাম, বেআইনি বিষয়বস্তু, ব্যক্তিগত তথ্য প্রকাশ, ত্রুটির অপব্যবহার বা সেবায় বিঘ্ন ঘটানো নিষিদ্ধ। টাকা, বাজি বা পুরস্কারের জন্য খেলবেন না।',
        ),
      ],
      [
        l('Rules and results', 'নিয়ম ও ফলাফল'),
        l(
          'Review the lobby rules before starting. Quick opening can guarantee a six within three rolls. Bots can take over disconnected seats. Administrators may lock or close rooms, change colors or dice odds and award results. Settings may differ by player or change during a match without an on-screen notice. Results have no cash value.',
          'শুরুর আগে রুমের নিয়ম দেখুন। দ্রুত শুরুর নিয়মে প্রথম তিন দানে ছয় নিশ্চিত হতে পারে। সংযোগ বিচ্ছিন্ন হলে বট খেলতে পারে। অ্যাডমিন রুম বন্ধ বা লক করতে, রং বা পাশার সম্ভাবনা বদলাতে এবং ফল নির্ধারণ করতে পারেন। খেলোয়াড়ভেদে সেটিংস আলাদা হতে পারে এবং খেলা চলাকালে স্ক্রিনে বিজ্ঞপ্তি ছাড়াই বদলাতে পারে। ফলাফলের আর্থিক মূল্য নেই।',
        ),
      ],
      [
        l('Chat and moderation', 'চ্যাট ও নিয়ন্ত্রণ'),
        l(
          'You are responsible for what you send. You allow us to store and show messages to operate room chat. We may mute players, clear chat, remove seats or restrict access to address abuse or protect the game. See our <a href="/privacy">Privacy Policy</a> for data handling and removal requests.',
          'নিজের পাঠানো বার্তার জন্য আপনি দায়ী। রুমে চ্যাট চালাতে বার্তা সংরক্ষণ ও দেখানোর অনুমতি দিচ্ছেন। অপব্যবহারে চ্যাট বন্ধ বা মুছে দেওয়া, আসন বাতিল বা প্রবেশ সীমিত করা হতে পারে। তথ্য রাখা ও মুছতে <a href="/privacy?lang=bn">গোপনীয়তা নীতি</a> দেখুন।',
        ),
      ],
      [
        l('Availability and changes', 'সেবা ও পরিবর্তন'),
        l(
          'We may update the game or these terms. Changes appear here with a revised date. Network failures, maintenance or expiry may interrupt play or cause lost progress. We cannot guarantee uninterrupted service. These terms do not limit rights that apply by law.',
          'গেম বা শর্ত পরিবর্তন হলে এখানে নতুন তারিখসহ জানানো হবে। নেটওয়ার্ক, রক্ষণাবেক্ষণ বা মেয়াদ শেষ হলে খেলা বন্ধ হতে পারে বা অগ্রগতি হারাতে পারেন। নিরবচ্ছিন্ন সেবার নিশ্চয়তা দেওয়া যায় না। আইনগত অধিকার এই শর্তে সীমিত হয় না।',
        ),
      ],
      reporting,
    ]
    const guide: Section[] = [
      [
        l('Open the Activity', 'Activity চালু করুন'),
        l(
          'Choose Play on Discord. Open the app or select Continue to Discord in your browser. You can also add Orbit Ludo to your account or server and launch it from Apps in a channel.',
          'Discord-এ খেলুন চাপুন। অ্যাপে খুলুন অথবা ব্রাউজারে Continue to Discord বেছে নিন। চাইলে অ্যাকাউন্ট বা সার্ভারে Orbit Ludo যোগ করে চ্যানেলের Apps থেকেও খেলতে পারেন।',
        ),
      ],
      [
        l('Meet at one board', 'এক বোর্ডে সবাই'),
        l(
          'Allow profile identification and activity status. The Activity opens a shared table. Choose Invite Friends to bring friends in. To switch tables, choose Join by code and paste a room code or a private link.',
          'প্রোফাইল পরিচয় ও খেলার অবস্থা দেখানোর অনুমতি দিন। একই Activity থেকে সবাই একই টেবিলে আসবেন। বন্ধুদের ডাকতে Invite Friends চাপুন। অন্য টেবিলে যেতে Join by code বা কোড দিয়ে যোগ দিন চাপুন। তারপর রুম কোড বা ব্যক্তিগত লিংক দিন।',
        ),
      ],
      [
        l('Start a new table', 'নতুন টেবিলে খেলুন'),
        l(
          'Choose Home, then Go home and Play new game. If others are still playing, use Share room to send friends the new code or link. They can paste it into Join by code. Return to Activity takes you back to the shared table.',
          'হোম থেকে হোমে ফিরুন চাপুন। তারপর নতুন খেলা শুরু করুন বেছে নিন। আগের টেবিলে অন্যরা থাকলে রুম শেয়ার করুন থেকে নতুন কোড বা লিংক পাঠান। বন্ধুরা কোড দিয়ে যোগ দিন বেছে নিয়ে সেটি দিতে পারবেন। আগের টেবিলে যেতে Activity-তে ফিরুন চাপুন।',
        ),
      ],
      [
        l('Choose your game', 'খেলার ধরন বাছুন'),
        l(
          'Play Classic with 2–4 people or pair up for 2v2. On your turn, tap the die and then a glowing piece.',
          '২–৪ জন ক্লাসিক বা চারজন মিলে দুই দলে খেলুন। নিজের পালায় পাশা ও তারপর উজ্জ্বল গুটি চাপুন।',
        ),
      ],
      [
        l('Watch a live match', 'সরাসরি খেলা দেখুন'),
        l(
          'Open a spectator link or enter the room code and choose Watch match. Tap a player’s card to see the board from their side. Tap again to reset. Up to 32 spectators can watch the board and reactions. Chat stays with the players.',
          'দর্শক লিংক খুলুন অথবা রুম কোড দিয়ে খেলা দেখার অপশন বাছুন। যে খেলোয়াড়ের দিক থেকে বোর্ড দেখতে চান তাঁর নাম চাপুন। আবার চাপলে আগের অবস্থায় ফিরবেন। সর্বোচ্চ ৩২ জন বোর্ড ও ইমোজি দেখতে পারেন। চ্যাট শুধু খেলোয়াড়দের জন্য।',
        ),
      ],
    ]
    const path = req.path.replace(/\/$/, '').toLowerCase()
    const how = path === '/discord'
    const rules = path === '/guide'
    const play: Section[] = [
      [
        l('How do I invite friends?', 'বন্ধুদের কীভাবে ডাকব?'),
        l(
          'Choose Create Room, pick a nickname and copy the private link next to the room code. A friend can open it or paste the six-character code into Join Room. Wait for their color to appear, then start. A watch link opens a spectator seat without chat.',
          'রুম খুলে নাম বেছে নিন। রুম কোডের পাশে লিংক কপি করে বন্ধুকে দিন। তিনি লিংক খুলে অথবা যোগ দেওয়ার ঘরে ছয় অক্ষরের কোড দিয়ে বসতে পারবেন। তাঁর রং দেখা গেলে শুরু করুন। দেখার লিংকে দর্শক চ্যাট পান না।',
        ),
      ],
      [
        l('Can I land on two pieces?', 'জোড়া গুটির ঘরে ওঠা যায়?'),
        l(
          'Yes. With the default pair rule, a single blue piece may land beside two green pieces. It cannot capture them alone. If a second blue piece lands there, both green pieces return to their yard. A star is always safe. Blocking passage over pairs is a separate option.',
          'হ্যাঁ। সাধারণ নিয়মে দুটি সবুজ গুটির পাশে একটি নীল গুটি উঠতে পারে। একা সে জোড়া কাটতে পারবে না। সেখানে দ্বিতীয় নীল গুটি এলে দুটি সবুজ গুটি কাটা পড়বে। তারার ঘরে কাটা যায় না। জোড়া টপকানো বন্ধ করা আলাদা নিয়ম।',
        ),
      ],
      [
        l('How do teams and Sprint work?', 'দল ও দ্রুত ম্যাচের নিয়ম কী?'),
        l(
          'Opposite colors are partners. Your pieces count together in a capture and cannot capture each other. After finishing, you move your partner’s pieces. Each color starts with four pieces, or two if Sprint is on. In Classic, Play for all places keeps the table open after first place.',
          'মুখোমুখি দুই রং এক দল। সঙ্গীর গুটি কাটা যায় না। প্রতিপক্ষের গুটি কাটার সময় দুজনের গুটি একসঙ্গে গোনা হয়। নিজের গুটি শেষ করে সঙ্গীর গুটি চালান। প্রতি রঙের চারটি গুটি, দ্রুত ম্যাচে দুটি। ক্লাসিকে সবার স্থান নির্ধারণ চালু থাকলে প্রথম জন জেতার পরও খেলা চলবে।',
        ),
      ],
      [
        l('What if the Discord invite fails?', 'Discord আমন্ত্রণ কাজ না করলে?'),
        l(
          'Open Orbit Ludo in the same Discord Activity. Use Invite Friends in the lobby, or Join by Code to reach a different table. If a room is full, ask for a watch link. If disconnected, return with the same account. On the web, reopen the same browser profile.',
          'একই Discord Activity থেকে Orbit Ludo খুলুন। লবি থেকে বন্ধুদের ডাকুন বা অন্য টেবিলের কোড দিয়ে যোগ দিন। আসন পূর্ণ হলে দেখার লিংক নিন। সংযোগ হারালে একই অ্যাকাউন্ট বা ওয়েবে একই ব্রাউজার প্রোফাইল ব্যবহার করুন।',
        ),
      ],
      [
        l('Playing on one phone', 'এক ফোনে খেলা'),
        l(
          'Choose local play before passing the phone around. Switch on the 2D board for a lighter download. For offline play, wait for the offline indicator before disconnecting.',
          'এক ফোনে খেলার জন্য স্থানীয় খেলা বাছুন। কম ডেটা খরচ করতে ২ডি বোর্ড চালু করুন। ইন্টারনেট বন্ধ করার আগে অফলাইনে খেলার প্রস্তুতি শেষ হওয়া পর্যন্ত অপেক্ষা করুন।',
        ),
      ],
    ]
    const title = rules
      ? l('How to play Ludo with friends', 'বন্ধুদের সঙ্গে লুডু খেলার নিয়ম')
      : how
        ? l('Play on Discord', 'Discord-এ খেলুন')
        : path === '/privacy'
          ? l('Privacy Policy', 'গোপনীয়তা নীতি')
          : l('Terms of Service', 'ব্যবহারের শর্ত')
    if (rules || how)
      (rules ? play : guide).push([
        l('How does the leaderboard work?', 'লিডারবোর্ড কীভাবে কাজ করে?'),
        l(
          'Tap the trophy for the last seven days of friendly online results. Classic uses 4 pieces per player. For a shorter game, the host can enable Sprint in Advanced settings. Sprint uses 2 pieces each. All 2v2 results appear under Teams, including Sprint. Each player must roll at least once. A missed turn or reconnect is fine. A win earns three points for each winner. In ranked Classic or Sprint, other players earn one point per opponent below them. Players with equal points and wins share a rank. A shared first place in 2v2 gives both partners the gold badge.',
          'ট্রফিতে চাপুন। ক্লাসিকে জনপ্রতি ৪টি গুটি। কম সময়ে খেলতে হোস্ট অতিরিক্ত সেটিংস থেকে দ্রুত ম্যাচ চালু করতে পারেন। তখন জনপ্রতি ২টি গুটি থাকে। ২ বনাম ২ খেললে দ্রুত ম্যাচের ফলও দল বিভাগে যায়। বন্ধুরা প্রত্যেকে অন্তত একবার নিজে দান দিলে অনলাইন ম্যাচের ফল সাত দিন থাকে। মাঝখানে দান মিস করলে বা আবার যোগ দিলে ফল বাদ যায় না। জয়ে ৩ পয়েন্ট। পয়েন্ট ও জয় সমান হলে স্থানও সমান। ক্লাসিক ও দ্রুত ম্যাচে স্থান নির্ধারণ চালু থাকলে অন্যরা নিজের নিচের প্রতি প্রতিদ্বন্দ্বীর জন্য ১ পয়েন্ট পান। দল জিতলে দুজনই সোনালি ব্যাজ ও ৩ পয়েন্ট পান।',
        ),
      ])
    const sections = rules ? play : how ? guide : path === '/privacy' ? privacy : terms
    const desc = rules
      ? l(
          'Learn how to start a private Ludo game, capture pairs, play 2v2, reconnect and invite friends on Discord. Includes an example and Sprint rules.',
          'বন্ধুদের নিয়ে লুডু খেলা, জোড়া কাটা, দলীয় ম্যাচ, দ্রুত খেলা, পুনরায় যোগদান ও Discord আমন্ত্রণের নিয়ম উদাহরণসহ জেনে নিন।',
        )
      : how
        ? l(
            'Play free 3D Ludo with friends in Discord. Start a private Classic or 2v2 match, invite web players or watch live. No extra signup or ads.',
            'Discord-এ ২–৪ জন মিলে ব্যক্তিগত রুমে থ্রিডি লুডু খেলুন। ক্লাসিক বা দুই দলের ম্যাচ বেছে নিন। বন্ধুরা ওয়েব থেকে যোগ দিতে বা সরাসরি খেলা দেখতে পারবেন।',
          )
        : path === '/privacy'
          ? l(
              'See how Orbit Ludo handles Discord profiles, guest sessions and seven days of online match history and room chat. Learn how to request deletion.',
              'Orbit Ludo কীভাবে Discord প্রোফাইল, অতিথির তথ্য, সাত দিনের অনলাইন ম্যাচ ও চ্যাটের ইতিহাস রাখে এবং তথ্য মোছার অনুরোধ নেয় তা জানুন।',
            )
          : l(
              'Read the rules for playing Orbit Ludo on the web and Discord, including private invites, fair play, chat and reporting abuse.',
              'ওয়েব ও Discord-এ Orbit Ludo খেলার নিয়ম, ব্যক্তিগত আমন্ত্রণ, চ্যাট, ন্যায্য খেলা ও অভিযোগ জানানোর পদ্ধতি পড়ুন।',
            )
    const socialTitle = how
      ? l('Play Free 3D Ludo on Discord with Friends', 'Discord-এ বন্ধুদের সঙ্গে থ্রিডি লুডু খেলুন')
      : title
    const imageAlt = l(
      'Orbit Ludo board with four colors of pieces and a die in space',
      'মহাকাশের পটভূমিতে চার রঙের গুটি আর পাশাসহ Orbit Ludo বোর্ড',
    )
    const canonical = website + path + lang
    res
      .set({
        'Cache-Control': 'public, max-age=300',
        'Content-Language': bn ? 'bn' : 'en',
        'Content-Security-Policy':
          "default-src 'none'; style-src 'self'; img-src 'self'; media-src 'self'; frame-ancestors 'none'; base-uri 'none'; form-action 'none'",
      })
      .type('html').send(`<!doctype html>
<html lang="${bn ? 'bn' : 'en'}"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1,viewport-fit=cover">
<title>${socialTitle} · Orbit Ludo</title><meta name="description" content="${desc}">
<meta name="robots" content="max-image-preview:large">
<link rel="canonical" href="${canonical}">
<link rel="alternate" hreflang="bn" href="${website + path}?lang=bn">
<link rel="alternate" hreflang="en" href="${website + path}">
<link rel="alternate" hreflang="x-default" href="${website + path}">
<meta property="og:site_name" content="Orbit Ludo">
<meta property="og:type" content="website">
<meta property="og:title" content="${socialTitle} · Orbit Ludo">
<meta property="og:description" content="${desc}">
<meta property="og:url" content="${canonical}">
<meta property="og:locale" content="${bn ? 'bn_BD' : 'en_US'}">
<meta property="og:locale:alternate" content="${bn ? 'en_US' : 'bn_BD'}">
<meta property="og:image" content="${website}/preview.jpg">
<meta property="og:image:secure_url" content="${website}/preview.jpg">
<meta property="og:image:type" content="image/jpeg">
<meta property="og:image:width" content="1200"><meta property="og:image:height" content="630">
<meta property="og:image:alt" content="${imageAlt}">
<meta name="twitter:card" content="summary_large_image">
<meta name="twitter:title" content="${socialTitle} · Orbit Ludo"><meta name="twitter:description" content="${desc}">
<meta name="twitter:image" content="${website}/preview.jpg"><meta name="twitter:image:alt" content="${imageAlt}">
<meta name="theme-color" content="#0c0c29">
<link rel="icon" href="/orbit.svg"><link rel="apple-touch-icon" sizes="1024x1024" href="/orbit_ludo.png"><link rel="stylesheet" href="/pages.css"></head>
<body><header><a href="${bn ? '/bn' : '/'}"><img src="/orbit.svg" alt="" width="40" height="40">Orbit <b>Ludo</b></a><a lang="${bn ? 'en' : 'bn'}" href="${path + (bn ? '' : '?lang=bn')}">${l('বাংলা', 'English')}</a></header>
<main>${how ? `<video class="cover" width="640" height="360" muted controls playsinline preload="none" poster="/preview.jpg" aria-label="${l('Orbit Ludo gameplay preview', 'Orbit Ludo খেলার এক ঝলক')}" src="/preview.mp4"></video>` : ''}<h1>${title}</h1><p>${desc}</p>${how ? `<div class="launch"><a class="cta" href="${launchLink}">${l('Play on Discord', 'Discord-এ খেলুন')} ↗</a><a class="install" href="${installLink}">${l('Add to Discord', 'Discord-এ যোগ করুন')}</a></div>` : `<small>${path === '/privacy' ? l('Effective 19 December 2026', 'কার্যকর ১৯ ডিসেম্বর ২০২৬') : l('Effective 18 December 2026', 'কার্যকর ১৮ ডিসেম্বর ২০২৬')}</small>`}
${sections.map(([heading, copy], i) => `<section><h2><span aria-hidden="true">0${i + 1}</span>${heading}</h2><p>${copy}</p></section>`).join('')}
</main><nav><a href="${bn ? '/bn' : '/'}">${l('Play on web', 'ওয়েবে খেলুন')}</a><a href="/guide${lang}">${l('How to play', 'খেলার নিয়ম')}</a><a href="/discord${lang}">Discord</a><a href="/privacy${lang}">${l('Privacy', 'গোপনীয়তা')}</a><a href="/terms${lang}">${l('Terms', 'শর্ত')}</a></nav></body></html>`)
  })
}
