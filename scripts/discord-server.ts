// Prepares the Orbit Ludo support server on Discord: channels, a private staff area, a Moderator
// role, AutoMod, the welcome screen, starter posts and the webhook for game alerts.
// It only adds and fills in what is missing. Nothing is ever deleted, so it can run again.
//   npm run discord:setup              shows the plan and changes nothing
//   npm run discord:setup -- --apply   carries it out
// The bot token comes from a private file. See "Set up the support server" in docs/DISCORD.md.
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs'
import { homedir } from 'node:os'
import { join } from 'node:path'
import { pathToFileURL } from 'node:url'

const app = '1583509243405795360'
export const server = '1583552459740020831'
const site = 'https://ludo.cloudclone.io'
const launch = 'https://discord.com/activities/' + app

const bit = {
  invite: 1n << 0n,
  kick: 1n << 1n,
  manageChannels: 1n << 4n,
  manageServer: 1n << 5n,
  react: 1n << 6n,
  auditLog: 1n << 7n,
  view: 1n << 10n,
  send: 1n << 11n,
  manageMessages: 1n << 13n,
  embed: 1n << 14n,
  attach: 1n << 15n,
  history: 1n << 16n,
  mentionEveryone: 1n << 17n,
  connect: 1n << 20n,
  speak: 1n << 21n,
  mute: 1n << 22n,
  move: 1n << 24n,
  manageRoles: 1n << 28n,
  manageWebhooks: 1n << 29n,
  manageThreads: 1n << 34n,
  publicThreads: 1n << 35n,
  privateThreads: 1n << 36n,
  sendInThreads: 1n << 38n,
  activities: 1n << 39n,
  timeout: 1n << 40n,
}
const sum = (...bits: bigint[]) => bits.reduce((all, b) => all | b, 0n)
// Everything the setup uses, and no Administrator right.
export const needed = sum(...Object.values(bit))
export const inviteLink = `https://discord.com/oauth2/authorize?client_id=${app}&scope=bot&permissions=${needed}&guild_id=${server}&disable_guild_select=true`

const quiet = sum(bit.send, bit.react, bit.publicThreads, bit.privateThreads, bit.sendInThreads)
const text = 0,
  voice = 2,
  category = 4,
  news = 5
// `was` is the name that Discord gives a new server. Such a default is renamed instead of left empty.
type Room = { name: string; was?: string; type: number; topic?: string; readOnly?: boolean; slow?: number }
export const areas: { name: string; was?: string; staff?: boolean; rooms: Room[] }[] = [
  {
    name: 'Start here',
    rooms: [
      { name: 'rules', type: text, topic: 'Short and friendly. Please read them first.', readOnly: true },
      { name: 'announcements', type: news, topic: 'New versions and planned maintenance.', readOnly: true },
    ],
  },
  {
    name: 'Play',
    was: 'Voice Channels',
    rooms: [
      {
        name: 'play-ludo',
        type: text,
        topic: 'Start Orbit Ludo here. Up to four can play and others can watch.',
      },
      {
        name: 'find-players',
        type: text,
        topic: 'Looking for a table? Say how many players you need.',
        slow: 10,
      },
      { name: 'Ludo table 1', was: 'General', type: voice },
      { name: 'Ludo table 2', type: voice },
    ],
  },
  {
    name: 'Community',
    was: 'Text Channels',
    rooms: [
      { name: 'general', type: text, topic: 'Talk about Ludo and anything friendly.' },
      {
        name: 'ideas',
        type: text,
        topic: 'What would make the game better? One idea per message.',
        slow: 10,
      },
      { name: 'support', type: text, topic: 'Something not working? Tell us your device and what happened.' },
    ],
  },
  {
    name: 'Staff',
    staff: true,
    rooms: [
      { name: 'staff-chat', type: text, topic: 'Private. Owner and moderators.' },
      {
        name: 'game-alerts',
        type: text,
        topic: 'Private. Player reports and problems from the game server.',
      },
      { name: 'mod-log', type: text, topic: 'Private. Messages that AutoMod stopped.' },
    ],
  },
]
const moderator = {
  name: 'Moderator',
  color: 0xffcf65,
  hoist: true,
  permissions: sum(
    bit.kick,
    bit.auditLog,
    bit.manageMessages,
    bit.mute,
    bit.move,
    bit.manageThreads,
    bit.timeout,
  ),
}
const welcome = {
  description: 'Free 3D Ludo for 2 to 4 friends, in Discord and on the web.',
  rooms: [
    ['play-ludo', 'Start a game', '🎲'],
    ['find-players', 'Find people to play with', '👋'],
    ['support', 'Get help', '🛟'],
    ['rules', 'Read the rules', '📜'],
  ],
} as const
const link = (label: string, url: string) => ({ type: 2, style: 5, label, url })
const row = (...components: object[]) => [{ type: 1, components }]
type Post = { room: string; title: string; description: string; components?: object[]; onlyIfEmpty?: true }
export const posts: Post[] = [
  {
    room: 'rules',
    title: 'Welcome to Orbit Ludo',
    onlyIfEmpty: true,
    description: [
      '**1.** Be kind. No insults, hate, threats or spam.',
      '**2.** Keep it suitable for everyone.',
      '**3.** No betting, no money games and no trading.',
      '**4.** No advertising and no invites to other servers.',
      '**5.** Keep personal information and private room links out of the chat.',
      '**6.** For private reports or data removal, use the contact form below.',
    ].join('\n'),
    components: row(
      link('Contact form', 'https://www.bakul.tech/contact'),
      link('Privacy', site + '/privacy'),
      link('Terms', site + '/terms'),
    ),
  },
  {
    room: 'announcements',
    title: 'A new version of Orbit Ludo',
    onlyIfEmpty: true,
    description: [
      '• Dice that bounce like real ones, with a sound for every bounce',
      '• **Play with computers** starts a match with one tap',
      '• A leaderboard with names and photos. You can hide yours at any time',
      '• Spectators can support a player',
      '• Every page fits every phone, tablet and computer',
    ].join('\n'),
    components: row(link('Play in Discord', launch), link('Play on the web', site + '/')),
  },
  {
    room: 'play-ludo',
    title: 'Start a game',
    description: [
      '**In Discord:** press **Play in Discord** and choose this channel or a Ludo table.',
      '**With friends:** choose **Invite Friends** in the lobby. Up to four can play.',
      '**Alone:** choose **Play with computers** in the lobby.',
      '**Just watching:** choose **Watch match** when a game has started.',
    ].join('\n'),
    components: row(
      link('Play in Discord', launch),
      link('Play on the web', site + '/'),
      link('How to play', site + '/guide'),
    ),
  },
  {
    room: 'support',
    title: 'Before you ask',
    description: [
      '**The game does not start:** update Discord, then open the game again.',
      '**You lost your connection:** open the game again. A bot plays for you until you return.',
      '**The phone gets warm:** open Settings in the game and set the graphics to Auto.',
      '**Still stuck?** Write your device, the app or browser, and what you saw. A screenshot helps.',
    ].join('\n'),
    components: row(
      link('How to play', site + '/guide'),
      link('Play in Discord: help', site + '/discord'),
      link('Private contact', 'https://www.bakul.tech/contact'),
    ),
  },
]
type Rule = {
  name: string
  trigger_type: number
  trigger_metadata?: object
  actions: (log: string) => object[]
}
const block = (custom_message: string) => ({ type: 1, metadata: { custom_message } })
const alert = (channel_id: string) => ({ type: 2, metadata: { channel_id } })
const rest = (duration_seconds: number) => ({ type: 3, metadata: { duration_seconds } })
export const guards: Rule[] = [
  { name: 'Spam', trigger_type: 3, actions: (log) => [block('This looked like spam.'), alert(log)] },
  {
    name: 'Too many mentions',
    trigger_type: 5,
    trigger_metadata: { mention_total_limit: 5, mention_raid_protection_enabled: true },
    actions: (log) => [block('Please mention fewer people.'), alert(log), rest(600)],
  },
  {
    name: 'Slurs and sexual content',
    trigger_type: 4,
    trigger_metadata: { presets: [2, 3] },
    actions: (log) => [block('Please keep it friendly and suitable for everyone.'), alert(log)],
  },
  {
    name: 'Invites, scams and betting',
    trigger_type: 1,
    trigger_metadata: {
      keyword_filter: [
        '*discord.gg/*',
        '*discord.com/invite/*',
        '*free nitro*',
        '*nitro for free*',
        '*online casino*',
        '*1xbet*',
        '*betting tips*',
        '*earn money playing*',
      ],
    },
    actions: (log) => [block('Server invites, money offers and betting are not allowed here.'), alert(log)],
  },
  {
    name: 'Private room links',
    trigger_type: 1,
    trigger_metadata: { keyword_filter: ['*ludo.cloudclone.io/r/*'] },
    actions: () => [
      block('Anyone could join with that link. Send it privately, or start the game from a channel.'),
    ],
  },
]

type Item = Record<string, unknown> & { id: string; name: string }
type Channel = Item & { type: number; position: number; topic?: string | null; parent_id?: string | null }
type Overwrite = { id: string; type: number; allow: string; deny: string }
export type Options = {
  token: string
  apply?: boolean
  api?: string
  say?: (line: string) => void
}
// Returns the number of changes, and the alert webhook once it exists. The address is a secret, so it
// is never written to the output.
export async function prepare({
  token,
  apply = false,
  api = 'https://discord.com/api/v10',
  say = console.log,
}: Options) {
  async function call<T>(method: string, path: string, body?: object): Promise<T> {
    for (let attempt = 0; ; attempt++) {
      const res = await fetch(api + path, {
        method,
        headers: {
          Authorization: 'Bot ' + token,
          'User-Agent': `DiscordBot (${site}, 1.0)`,
          'X-Audit-Log-Reason': 'Orbit Ludo server setup',
          ...(body && { 'Content-Type': 'application/json' }),
        },
        body: body && JSON.stringify(body),
      })
      const data = res.status === 204 ? undefined : await res.json().catch(() => undefined)
      if (res.status === 429 && attempt < 5) {
        await new Promise((ok) => setTimeout(ok, (Number(data?.retry_after) || 1) * 1000 + 100))
        continue
      }
      if (!res.ok)
        throw Error(`${method} ${path} answered ${res.status}: ${JSON.stringify(data)?.slice(0, 400)}`)
      return data
    }
  }
  let changes = 0
  // In a plan the new thing gets a stand-in, so the steps that follow can still be listed.
  async function change<T extends object>(
    what: string,
    method: string,
    path: string,
    body: object,
  ): Promise<T> {
    changes++
    say((apply ? 'Done: ' : 'Would: ') + what)
    return apply ? call<T>(method, path, body) : ({ ...body, id: 'new-' + changes } as unknown as T)
  }
  const base = '/guilds/' + server
  const me = await call<Item>('GET', '/users/@me')
  if (me.id !== app) throw Error('This token belongs to another app. Use the bot of Orbit Ludo.')
  const guild = await call<Item>('GET', base)
  say(`Server: ${guild.name}`)
  const member = await call<{ roles: string[] }>('GET', `${base}/members/${me.id}`)
  const roles = await call<(Item & { permissions: string })[]>('GET', base + '/roles')
  const everyone = roles.find((r) => r.id === server)!
  const rights = roles
    .filter((r) => r.id === server || member.roles.includes(r.id))
    .reduce((all, r) => all | BigInt(r.permissions), 0n)
  const missing = Object.entries(bit).filter(([, b]) => !(rights & (1n << 3n)) && !(rights & b))
  if (missing.length) throw Error('The bot still needs: ' + missing.map(([name]) => name).join(', '))

  // The owner may already be stricter than this. Levels only go up.
  const settings: Record<string, unknown> = {}
  if (Number(guild.verification_level) < 2) settings.verification_level = 2
  if (Number(guild.explicit_content_filter) < 2) settings.explicit_content_filter = 2
  if (guild.default_message_notifications === 0) settings.default_message_notifications = 1
  if (!guild.description) settings.description = welcome.description
  if (Object.keys(settings).length)
    await change('safer server settings: ' + Object.keys(settings).join(', '), 'PATCH', base, settings)
  if (BigInt(everyone.permissions) & bit.mentionEveryone)
    await change('members can no longer ping everybody', 'PATCH', `${base}/roles/${server}`, {
      permissions: String(BigInt(everyone.permissions) & ~bit.mentionEveryone),
    })
  const staff =
    roles.find((r) => r.name.toLowerCase() === 'moderator') ??
    (await change<Item>('role Moderator', 'POST', base + '/roles', {
      ...moderator,
      permissions: String(moderator.permissions),
      mentionable: false,
    }))

  const channels = await call<Channel[]>('GET', base + '/channels')
  const plain = (name: string) => name.toLowerCase().replace(/[^a-z0-9]+/g, '')
  const kind = (type: number) => (type === category || type === voice ? type : text)
  const find = (type: number, name: string, was?: string) => {
    const all = channels.filter((c) => kind(c.type) === kind(type))
    return all.find((c) => plain(c.name) === plain(name)) ?? all.find((c) => was && c.name === was)
  }
  const order: string[] = []
  const found = new Map<string, Channel>()
  for (const area of areas) {
    const hidden: Overwrite[] = [
      { id: server, type: 0, allow: '0', deny: String(bit.view) },
      { id: staff.id, type: 0, allow: String(sum(bit.view, bit.send, bit.history)), deny: '0' },
      {
        id: me.id,
        type: 1,
        allow: String(sum(bit.view, bit.send, bit.history, bit.manageWebhooks)),
        deny: '0',
      },
    ]
    const locked: Overwrite[] = [
      { id: server, type: 0, allow: '0', deny: String(quiet) },
      { id: me.id, type: 1, allow: String(sum(bit.view, bit.send)), deny: '0' },
    ]
    const known = find(category, area.name, area.was)
    const parent =
      known ??
      (await change<Channel>('category ' + area.name, 'POST', base + '/channels', {
        name: area.name,
        type: category,
        ...(area.staff && { permission_overwrites: hidden }),
      }))
    if (known && known.name === area.was)
      await change(`category ${area.was} is now ${area.name}`, 'PATCH', '/channels/' + known.id, {
        name: area.name,
      })
    order.push(parent.id)
    for (const room of area.rooms) {
      const old = find(room.type, room.name, room.was)
      if (!old) {
        const made = await change<Channel>(`channel ${room.name}`, 'POST', base + '/channels', {
          name: room.name,
          type: room.type,
          parent_id: parent.id,
          ...(room.topic && { topic: room.topic }),
          ...(room.slow && { rate_limit_per_user: room.slow }),
          ...(area.staff
            ? { permission_overwrites: hidden }
            : room.readOnly && { permission_overwrites: locked }),
        })
        found.set(room.name, made)
        order.push(made.id)
        continue
      }
      found.set(room.name, old)
      order.push(old.id)
      const patch: Record<string, unknown> = {}
      if (old.name === room.was) patch.name = room.name
      // The game is in English only, so a topic that is still in Bangla is replaced.
      if (room.topic && (!old.topic || /[\u0980-\u09ff]/.test(old.topic))) patch.topic = room.topic
      if (old.parent_id !== parent.id) patch.parent_id = parent.id
      if (Object.keys(patch).length)
        await change(
          `channel ${old.name}: ${Object.keys(patch).join(', ')}`,
          'PATCH',
          '/channels/' + old.id,
          patch,
        )
    }
  }

  // Rooms follow the list above. Everything else keeps its place behind them.
  const now = apply ? await call<Channel[]>('GET', base + '/channels') : channels
  const sorted = (id: string) => now.find((c) => c.id === id)?.position ?? Infinity
  const groups = [voice, category, text].map((type) =>
    order.filter((id) => kind(now.find((c) => c.id === id)?.type ?? -1) === type),
  )
  if (groups.some((ids) => ids.some((id, i) => i && sorted(id) <= sorted(ids[i - 1])))) {
    const places = groups.flatMap((ids) => ids.map((id, position) => ({ id, position })))
    const others = now.filter((c) => !order.includes(c.id))
    others.sort((a, b) => a.position - b.position)
    await change('channels in order', 'PATCH', base + '/channels', [
      ...places,
      ...others.map(({ id }, i) => ({ id, position: order.length + i })),
    ])
  }

  const log = found.get('mod-log')!.id
  if (!guild.safety_alerts_channel_id && (guild.features as string[]).includes('COMMUNITY'))
    await change('safety notices from Discord go to mod-log', 'PATCH', base, {
      safety_alerts_channel_id: log,
    })
  const rules = await call<Item[]>('GET', base + '/auto-moderation/rules')
  for (const { name, actions, ...rule } of guards) {
    // Discord allows one rule of every kind except keywords, so an existing one stays as it is.
    if (
      rules.some((r) => r.name === name || (rule.trigger_type !== 1 && r.trigger_type === rule.trigger_type))
    )
      continue
    await change('AutoMod: ' + name, 'POST', base + '/auto-moderation/rules', {
      ...rule,
      name,
      event_type: 1,
      enabled: true,
      actions: actions(log),
      exempt_roles: [staff.id].filter((id) => /^\d+$/.test(id)),
    })
  }

  if ((guild.features as string[]).includes('COMMUNITY')) {
    // A server that never had a welcome screen answers 404.
    const screen = await call<{ welcome_channels: object[] }>('GET', base + '/welcome-screen').catch(
      (error) => {
        if (/answered 404/.test(String(error))) return
        throw error
      },
    )
    if (!screen?.welcome_channels.length)
      await change('welcome screen', 'PATCH', base + '/welcome-screen', {
        enabled: true,
        description: welcome.description,
        welcome_channels: welcome.rooms.map(([name, description, emoji_name]) => ({
          channel_id: found.get(name)!.id,
          description,
          emoji_id: null,
          emoji_name,
        })),
      })
  } else
    say('Community is off, so there is no welcome screen. Turn it on in Server Settings and run this again.')

  type Message = { id: string; author: { id: string }; embeds: { title?: string; description?: string }[] }
  for (const { room, title, description, components, onlyIfEmpty } of posts) {
    const { id } = found.get(room)!
    const messages = id.startsWith('new-')
      ? []
      : await call<Message[]>('GET', `/channels/${id}/messages?limit=50`)
    const mine = messages.find((m) => m.author.id === me.id && m.embeds[0]?.title === title)
    if (!mine && onlyIfEmpty && messages.length) continue
    if (mine?.embeds[0].description === description) continue
    const body = {
      embeds: [{ title, description, color: moderator.color }],
      components,
      allowed_mentions: { parse: [] },
    }
    if (mine) await change(`updated post in ${room}`, 'PATCH', `/channels/${id}/messages/${mine.id}`, body)
    else await change(`post in ${room}: ${title}`, 'POST', `/channels/${id}/messages`, body)
  }

  const alerts = found.get('game-alerts')!.id
  type Hook = { id: string; name: string; token?: string }
  const hooks = alerts.startsWith('new-') ? [] : await call<Hook[]>('GET', `/channels/${alerts}/webhooks`)
  const hook =
    hooks.find((h) => h.name === 'Orbit Ludo alerts' && h.token) ??
    (await change<Hook>('webhook for game alerts', 'POST', `/channels/${alerts}/webhooks`, {
      name: 'Orbit Ludo alerts',
    }))
  say(changes ? `${changes} ${apply ? 'changes made' : 'changes planned'}` : 'Everything is already in place')
  return { changes, webhook: hook.token && `https://discord.com/api/webhooks/${hook.id}/${hook.token}` }
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const folder = join(homedir(), '.config', 'orbit-ludo')
  const file = process.env.DISCORD_TOKEN_FILE || join(folder, 'bot-token')
  if (!existsSync(file)) {
    console.error(`No bot token in ${file}\nAdd the bot to the server first:\n${inviteLink}`)
    process.exit(1)
  }
  try {
    const apply = process.argv.includes('--apply')
    const { webhook } = await prepare({ token: readFileSync(file, 'utf8').trim(), apply })
    if (apply && webhook) {
      mkdirSync(folder, { recursive: true, mode: 0o700 })
      writeFileSync(join(folder, 'alert-webhook'), webhook, { mode: 0o600 })
      console.log('The alert webhook is saved in ' + join(folder, 'alert-webhook'))
    }
  } catch (error) {
    console.error(error instanceof Error ? error.message : error)
    process.exit(1)
  }
}
