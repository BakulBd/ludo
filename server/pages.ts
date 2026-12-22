import type { Express } from 'express'
import { communityLink, installLink, launchLink, website } from '../shared/discord.ts'
import { steps } from '../shared/how.ts'
import { built } from './assets.ts'

const contact = 'https://www.bakul.tech/contact'
type Section = [title: string, body: string]
// Privacy and Terms carry the date of their last change.
const revised = '23 December 2026'
export function publicPages(app: Express) {
  // Static copy only. Never interpolate a Host header, invite, query value or user data.
  app.get(['/terms', '/privacy', '/discord', '/guide'], (req, res) => {
    const form = '<a rel="noreferrer" href="' + contact + '">' + 'Bakul Ahmed’s contact form' + '</a>'
    const reporting: Section = [
      'Reports and data requests',
      'Use ' +
        form +
        ' to report abuse, ask a question or request access, correction or deletion. Mention Orbit Ludo, the approximate time, your display name and enough context to locate the issue. We may need to confirm ownership. Never send a password, a token or a private invite link.',
    ]
    const privacy: Section[] = [
      [
        'Weekly leaderboard',
        'Completed online matches count for points, wins and captures for seven days. Everyone who opens it sees your name and picture: your Discord display name and profile photo, or your nickname and avatar on the web. All your scores show the last name you used. Your Discord ID, server, room and chat never appear there. To show a photo, the server keeps a small copy under a random address and removes it with your last score. Choose Hide me on the leaderboard, or turn off “Show my name and photo” in Settings, to appear with a made-up name and picture. This works at once, removes the stored copy and keeps your rank. A photo already loaded on another device can stay in its cache for up to an hour. We remember that choice with a one-way identifier for up to 400 days after your last match, or until you change it. Administrators can hide a player or replace a name. Scores from before 23 December 2026 first show the Discord username or nickname saved with the match. They change to your display name and photo when you next open the game. You can also request removal through the contact link below.',
      ],
      [
        'Service counts and deletion',
        'We keep daily counts for game starts, invite use, outcomes and rematches for up to 90 days. These counts have no player IDs or messages. After a deletion, a separate record of opaque deletion keys lasts up to seven days so restoring a backup does not bring the content back.',
      ],
      [
        'On your device',
        'Your browser can save a nickname, avatar choice, sound and display settings, the players you muted, the dice setting for everyone and the latest local game. The web version caches game files for offline play. A browser guest cookie lasts up to 30 days and lets you reclaim an online seat. Clear site data to remove local saves and cookies. This may prevent reconnection.',
      ],
      [
        'When you play online',
        'The game server stores your room, seat, moves, timing, results and guest profile to run the game and restore connections. Players in the room see names, avatars, moves, reactions and room chat. Unless viewing is disabled, anyone with the room code can spectate. Spectators see the board, names, avatars and reactions. Everyone in the room sees each spectator’s name and picture, who is waiting for a seat, and the name on a spectator’s emoji. The host can remove a spectator from the room. Spectators cannot read room chat. Administrators can watch live online games and reactions, send messages marked “Orbit staff” and emojis to a table, check connection delays, and read, search or remove in-game room messages for moderation, including after a room closes. The server keeps the latest 12 latency readings per live connection in memory. Anyone you share a browser invite with may forward it.',
      ],
      [
        'Reports, bans and problems',
        'Players and spectators can report somebody in their room with one of four fixed reasons. A report keeps the time, the room code, the reported name and avatar, and one-way identifiers of both people for 30 days. The reported person is not told who sent it. Administrators can ban a player from online play. A ban keeps the name, the reason, the dates and a one-way identifier until it ends or is lifted. After a deletion request we remove the name and keep the ban. Mute for me stays on your device. If the game crashes, your browser sends the technical error message and its position in our code. It has no name, room or account and is kept for up to 30 days. Administrators can receive a notice about reports and problems in a private Discord channel. It contains counts, never names or messages.',
      ],
      [
        'Room sources',
        'For each seat the game records a broad source label, how you joined and the time of entry. The web app checks the referring site or a campaign tag and keeps the label for this tab. It sends no full referrer address or search terms for this feature. The seat and its match record include these details. We retain daily source totals for 30 UTC days.',
      ],
      [
        'Discord Activity',
        'With your authorization, we use your Discord ID, username or display name and profile picture to identify your seat. We check the app, channel and Activity instance to route players. Discord may supply a signed request or a participant list. The game uses a one-way identifier for reconnection. When you join another room by code, the Activity tab temporarily remembers an opaque seat or spectator reference so you can reload. Your avatar path stays in server memory. Your display name is stored with your seat, your matches and your leaderboard scores, and a copy of the picture only for the weekly leaderboard, as described above. The match record includes your username and the verified launch server name when available. Your device may cache the picture for an hour. Administrators can see a connected player’s Discord username and user ID. With the optional guilds permission, we check the launch server against Discord and show its name and ID to administrators. Other server names are discarded. We do not request channel names or private messages. Reports for moderation can include usernames and server names. The game database does not store OAuth tokens, Discord account IDs or server IDs.',
      ],
      [
        'Activity sharing',
        'Discord receives the mode, session start time, room status and player count for Rich Presence. Visibility depends on your Discord settings. We do not publish room codes in presence or read your Discord messages. You can remove authorization in Discord under User Settings → Authorized Apps. See the <a href="https://discord.com/privacy">Discord Privacy Policy</a>.',
      ],
      [
        'How long data stays',
        'Administrators can review online games for seven days after a match ends or an unfinished room closes. Records include guest nicknames, avatar choices, room sources, seats, results and statistics. A one-way identifier links games played with the same guest session or Discord account. Each move and in-game message expires seven days after it was made. The server cleans up expired records every minute and on startup. Offline games stay on your device. A room normally expires 15 minutes after everyone disconnects. The activity log keeps up to 2,000 entries from the last seven days, which may include guest names and results. Aggregate statistics may remain. A saved match preference uses a one-way identifier. It lasts until the browser guest session expires or, for Discord, until cleared by an administrator or through a deletion request. Restricted backups can contain older records until rotated. The managed deployment keeps the latest 14 backups by default.',
      ],
      [
        'Hosting and safety',
        'The server and hosting providers process network addresses and request metadata to deliver the service, limit abuse and diagnose failures. The staff panel keeps a log of sign-ins and failed tries for 30 days, with the time, the type of device and a one-way code for the network. We do not sell player data or use advertising trackers. We may share information when legally required. We use support correspondence to address your request. Avoid putting sensitive information in your name or chat.',
      ],
      reporting,
    ]
    const terms: Section[] = [
      [
        'Who can play',
        'Bakul Ahmed operates Orbit Ludo for personal, recreational play. By playing, you agree to these terms. Meet the minimum age and consent rules where you live. Get permission from a parent or guardian where required. Discord players must also meet Discord’s age requirements and follow its <a href="https://discord.com/terms">Terms</a> and <a href="https://discord.com/guidelines">Community Guidelines</a>.',
      ],
      [
        'Play fairly',
        'Invite people you trust. Keep room links private. Do not harass, threaten, impersonate, spam, share unlawful content, expose personal information, exploit bugs or disrupt the service. Do not use Orbit Ludo to place bets or play for money or prizes.',
      ],
      [
        'Rules and results',
        'Review the lobby rules before starting. Quick opening can guarantee a six within three rolls. Bots can take over disconnected seats. Administrators may lock or close rooms, change colors or dice odds and award results. Settings may differ by player or change during a match without an on-screen notice. The dice odds set for everyone also apply to vs Computer and Pass &amp; play. Results have no cash value.',
      ],
      [
        'Chat and moderation',
        'You are responsible for what you send. Tap a player’s card, or their picture in the chat, to mute them for yourself or report them. You allow us to store and show messages to operate room chat. We may mute players, clear chat, remove seats or ban players for a time or permanently to address abuse or protect the game. See our <a href="/privacy">Privacy Policy</a> for data handling and removal requests.',
      ],
      [
        'Availability and changes',
        'We may update the game or these terms. Changes appear here with a revised date. Network failures, maintenance or expiry may interrupt play or cause lost progress. We cannot guarantee uninterrupted service. These terms do not limit rights that apply by law.',
      ],
      reporting,
    ]
    const guide: Section[] = [
      [
        'Open the Activity',
        'Choose Play on Discord. Open the app or select Continue to Discord in your browser. You can also add Orbit Ludo to your account or server and launch it from Apps in a channel.',
      ],
      [
        'Meet at one board',
        'Allow profile identification and activity status. The Activity opens a shared table. Choose Invite Friends to bring friends in. To switch tables, choose Join another room and paste a room code or a private link.',
      ],
      [
        'Start a new table',
        'Choose Home, then Go home and Play new game. If others are still playing, use Share room to send friends the new code or link. They can paste it under Join another room. Return to Activity takes you back to the shared table.',
      ],
      [
        'Choose your game',
        'Play Classic with 2–4 people or pair up for 2v2. On your turn, tap the die and then a piece.',
      ],
      [
        'Watch a live match',
        'Open a spectator link or enter the room code and choose Watch match. Tap a player’s card to see the board from their side. Tap again to reset. Up to 32 spectators can watch the board and send emoji reactions. Everyone in the room sees who is watching. Choose Join next to line up for a free seat in the next match. The host can remove a spectator. Chat stays with the players.',
      ],
    ]
    const path = req.path.replace(/\/$/, '').toLowerCase()
    const how = path === '/discord'
    const rules = path === '/guide'
    const play: Section[] = [
      [
        'How do I invite friends?',
        'Choose Create Room, pick a nickname and copy the private link next to the room code. A friend can open it or paste the six-character code into Join Room. Wait for their color to appear, then start. If nobody is around, tap Play with computers and the match starts at once. A friend who joins before the start takes a computer’s seat. Matches with computers do not count for the leaderboard. A watch link opens a spectator seat without chat.',
      ],
      [
        'Can I land on two pieces?',
        'Yes. With the default pair rule, a single blue piece may land beside two green pieces. It cannot capture them alone. If a second blue piece lands there, both green pieces return to their yard. A star is always safe. Blocking passage over pairs is a separate option.',
      ],
      [
        'How do teams and Sprint work?',
        'Opposite colors are partners. Your pieces count together in a capture and cannot capture each other. After finishing, you move your partner’s pieces. Each color starts with four pieces, or two if Sprint is on. In Classic, Play for all places keeps the table open after first place.',
      ],
      [
        'What if the Discord invite fails?',
        'Open Orbit Ludo in the same Discord Activity. Use Invite Friends in the lobby, or Join another room to reach a different table. If a room is full, ask for a watch link. If disconnected, return with the same account. On the web, reopen the same browser profile.',
      ],
      [
        'Playing on one phone',
        'Choose local play before passing the phone around. Switch on the 2D board for a lighter download. For offline play, wait for the offline indicator before disconnecting.',
      ],
    ]
    const title = rules
      ? 'How to play Ludo with friends'
      : how
        ? 'Play on Discord'
        : path === '/privacy'
          ? 'Privacy Policy'
          : 'Terms of Service'
    if (rules || how)
      (rules ? play : guide).push([
        'How does the leaderboard work?',
        'Tap the trophy for the last seven days of friendly online results. Classic uses 4 pieces per player. For a shorter game, the host can choose Sprint in the lobby. Sprint uses 2 pieces each. All 2v2 results appear under Teams, including Sprint. Each player must roll at least once. A missed turn or reconnect is fine. A win earns three points for each winner. In ranked Classic or Sprint, other players earn one point per opponent below them. Players with equal points and wins share a rank. A shared first place in 2v2 gives both partners the gold badge.',
      ])
    const sections = rules ? play : how ? guide : path === '/privacy' ? privacy : terms
    const legal = !rules && !how
    // Pictures of the real board, the same as in the help window of the game.
    const lesson = steps()
      .map(({ key, title, text }) => {
        const picture = built(key, 'webp')
        return `<li>${picture ? `<img src="${picture}" width="480" height="360" alt="" loading="lazy">` : ''}<div><h3>${title}</h3><p>${text}</p></div></li>`
      })
      .join('')
    const styles = built('pages', 'css')
    const desc = rules
      ? 'Learn how to start a private Ludo game, capture pairs, play 2v2, reconnect and invite friends on Discord. Includes an example and Sprint rules.'
      : how
        ? 'Play free 3D Ludo with friends in Discord. Start a private Classic or 2v2 match, invite web players or watch live. No extra signup or ads.'
        : path === '/privacy'
          ? 'See how Orbit Ludo handles Discord profiles, guest sessions and seven days of online match history and room chat. Learn how to request deletion.'
          : 'Read the rules for playing Orbit Ludo on the web and Discord, including private invites, fair play, chat and reporting abuse.'
    const socialTitle = how ? 'Play Free 3D Ludo on Discord with Friends' : title
    const imageAlt = 'Orbit Ludo board with four colors of pieces and a die in space'
    const canonical = website + path
    // Tells search engines where the page belongs and that it has a short film.
    const facts = [
      {
        '@type': 'BreadcrumbList',
        itemListElement: [
          { '@type': 'ListItem', position: 1, name: 'Orbit Ludo', item: website + '/' },
          { '@type': 'ListItem', position: 2, name: title, item: canonical },
        ],
      },
      ...(how
        ? [
            {
              '@type': 'VideoObject',
              name: 'Orbit Ludo gameplay',
              description: 'A 3D Ludo match with a rolling die and a capture.',
              thumbnailUrl: website + '/preview.jpg',
              contentUrl: website + '/preview.mp4',
              uploadDate: '2026-12-22T00:00:00+00:00',
              duration: 'PT8S',
            },
          ]
        : []),
    ]
    res
      .set({
        'Cache-Control': 'public, max-age=300',
        'Content-Language': 'en',
        'Content-Security-Policy':
          "default-src 'none'; style-src 'self'; img-src 'self'; font-src 'self'; media-src 'self'; frame-ancestors 'none'; base-uri 'none'; form-action 'none'",
      })
      .type('html').send(`<!doctype html>
<html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1,viewport-fit=cover">
<title>${socialTitle} · Orbit Ludo</title><meta name="description" content="${desc}">
<meta name="robots" content="max-image-preview:large">
<link rel="canonical" href="${canonical}">
<meta property="og:site_name" content="Orbit Ludo">
<meta property="og:type" content="website">
<meta property="og:title" content="${socialTitle} · Orbit Ludo">
<meta property="og:description" content="${desc}">
<meta property="og:url" content="${canonical}">
<meta property="og:locale" content="en_US">
<meta property="og:image" content="${website}/preview.jpg">
<meta property="og:image:secure_url" content="${website}/preview.jpg">
<meta property="og:image:type" content="image/jpeg">
<meta property="og:image:width" content="1200"><meta property="og:image:height" content="630">
<meta property="og:image:alt" content="${imageAlt}">
<meta name="twitter:card" content="summary_large_image">
<meta name="twitter:title" content="${socialTitle} · Orbit Ludo"><meta name="twitter:description" content="${desc}">
<meta name="twitter:image" content="${website}/preview.jpg"><meta name="twitter:image:alt" content="${imageAlt}">
<meta name="theme-color" content="#0c0c29">
<link rel="icon" href="/favicon.ico" sizes="48x48"><link rel="icon" type="image/svg+xml" href="/orbit.svg"><link rel="apple-touch-icon" sizes="1024x1024" href="/orbit_ludo.png">${styles ? `<link rel="stylesheet" href="${styles}">` : ''}${legal ? '' : `<script type="application/ld+json">${JSON.stringify({ '@context': 'https://schema.org', '@graph': facts })}</script>`}</head>
<body><header><a class="logo" href="/"><img src="/orbit.svg" alt="" width="40" height="40">Orbit <b>Ludo</b></a><a class="play" href="/">Play now</a></header>
<main>${how ? `<video class="cover" width="640" height="360" muted controls playsinline preload="none" poster="/preview.jpg" aria-label="Orbit Ludo gameplay preview" src="/preview.mp4"></video>` : ''}<h1>${title}</h1><p>${desc}</p>${how ? `<div class="launch"><a class="cta" href="${launchLink}">Play on Discord ↗</a><a class="install" href="${installLink}">Add to Discord</a><a class="install" href="${communityLink}">Join our server</a></div>` : legal ? `<small>Effective ${revised}</small><nav class="contents" aria-label="On this page"><ol>${sections.map(([heading], i) => `<li><a href="#s${i + 1}">${heading}</a></li>`).join('')}</ol></nav>` : `<ol class="steps">${lesson}</ol>`}
${sections.map(([heading, copy], i) => `<section id="s${i + 1}"><h2>${legal ? `<span aria-hidden="true">${i + 1}</span>` : ''}${heading}</h2><p>${copy}</p></section>`).join('')}
</main><nav aria-label="More pages"><a href="/">Play on web</a><a href="/guide">How to play</a><a href="/discord">Discord</a><a href="/privacy">Privacy</a><a href="/terms">Terms</a></nav></body></html>`)
  })
}
