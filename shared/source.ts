// Only bounded labels travel to the server. Never send the referrer URL, path,
// search terms, invite code, or a free-form campaign value.
const hosts = {
  Google: [
    'google.com',
    'google.com.bd',
    'google.co.in',
    'google.co.uk',
    'google.ca',
    'google.com.au',
    'google.de',
    'google.fr',
    'google.com.pk',
    'google.ae',
    'google.com.sa',
    'google.co.jp',
    'google.it',
    'google.es',
    'google.com.br',
    'google.co.id',
    'google.com.sg',
    'googleadservices.com',
  ],
  Bing: ['bing.com'],
  DuckDuckGo: ['duckduckgo.com'],
  Yahoo: ['search.yahoo.com'],
  Facebook: ['facebook.com', 'fb.com', 'fb.me'],
  Messenger: ['messenger.com', 'm.me'],
  Instagram: ['instagram.com'],
  WhatsApp: ['whatsapp.com', 'wa.me'],
  Telegram: ['t.me', 'telegram.org', 'telegram.me'],
  'Discord link': ['discord.com', 'discord.gg', 'discordapp.com'],
  YouTube: ['youtube.com', 'youtu.be'],
  TikTok: ['tiktok.com'],
  X: ['x.com', 'twitter.com', 't.co'],
  Reddit: ['reddit.com', 'redd.it'],
  LinkedIn: ['linkedin.com', 'lnkd.in'],
  GitHub: ['github.com'],
  Threads: ['threads.com', 'threads.net'],
  Pinterest: ['pinterest.com', 'pin.it'],
  ChatGPT: ['chatgpt.com', 'chat.openai.com'],
}
export type Source = keyof typeof hosts | 'Discord' | 'Referral' | 'Direct'
export type WebSource = { source: Exclude<Source, 'Discord'>; method: 'referrer' | 'tag' | 'unknown' }
export type Arrival = {
  source: Source
  method: WebSource['method'] | 'activity'
  joinedAt: number
  entry: 'create' | 'join' | 'activity' | 'invite'
}
export const direct: WebSource = { source: 'Direct', method: 'unknown' }
const networks = Object.keys(hosts) as (keyof typeof hosts)[]
export function webSource(value: unknown): WebSource {
  if (!value || typeof value !== 'object') return direct
  const { source, method } = value as WebSource
  if (
    (method === 'referrer' || method === 'tag') &&
    (source === 'Referral' || networks.some((n) => n === source))
  )
    return { source, method }
  return direct
}
export function detectSource(from: string, href: string): WebSource {
  const page = new URL(href)
  let domain = ''
  try {
    const ref = new URL(from)
    if (ref.origin !== page.origin && ['http:', 'https:'].includes(ref.protocol))
      domain = ref.hostname.toLowerCase().replace(/\.$/, '')
  } catch {
    /* Some browsers suppress document.referrer. */
  }
  const source = networks.find((n) => hosts[n].some((host) => domain === host || domain.endsWith('.' + host)))
  if (source) return { source, method: 'referrer' }
  const tag = page.searchParams.get('utm_source')?.toLowerCase().trim()
  if (tag) {
    const aliases = new Map<string, keyof typeof hosts>([
      ['fb', 'Facebook'],
      ['ig', 'Instagram'],
      ['twitter', 'X'],
      ['yt', 'YouTube'],
      ['wa', 'WhatsApp'],
      ['tg', 'Telegram'],
      ['discord', 'Discord link'],
    ])
    const tagged = aliases.get(tag) ?? networks.find((n) => n.toLowerCase() === tag)
    return { source: tagged || 'Referral', method: 'tag' }
  }
  return domain ? { source: 'Referral', method: 'referrer' } : direct
}
