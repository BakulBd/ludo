import { useState } from 'react'
import { ArrowUpRight, ChartNoAxesColumn, Globe2, Gamepad2, UsersRound, Clock3 } from 'lucide-react'
import type { AdminRoom, Report } from '../../shared/protocol.ts'
import type { Source } from '../../shared/source.ts'
import { Avatar } from './avatar.tsx'

type Locale = (en: string, bn: string) => string
const sourceLabel = (source: Source | undefined, l: Locale) => {
  switch (source) {
    case 'Direct':
      return l('Direct or unknown', 'সরাসরি বা অজানা')
    case 'Referral':
      return l('Other referral', 'অন্যান্য লিংক')
    case 'Discord link':
      return l('Discord link', 'Discord লিংক')
    case 'Discord':
      return 'Discord Activity'
    default:
      return source || l('Unavailable', 'তথ্য নেই')
  }
}
function SourceLabel({ source, l }: { source?: Source; l: Locale }) {
  return (
    <span className={'sourceLabel ' + (source === 'Discord' ? 'discordSource' : '')}>
      {source === 'Discord' ? <Gamepad2 size={15} /> : <Globe2 size={14} />} {sourceLabel(source, l)}
    </span>
  )
}
export function playerSearch(r: AdminRoom, i: number, l: Locale) {
  const discord = r.links[i]?.discord
  const origin = r.arrivals[i]
  return [
    r.code,
    r.players[i]?.name,
    discord && '@' + discord.username,
    discord?.channelId,
    discord?.channelName && '#' + discord.channelName,
    origin?.source,
    sourceLabel(origin?.source, l),
    r.links[i]?.platform,
  ]
    .filter(Boolean)
    .join(' ')
    .toLowerCase()
}
export function SeatSource({ r, i, l }: { r: AdminRoom; i: number; l: Locale }) {
  const visit = r.arrivals[i],
    link = r.links[i],
    identity = link?.discord
  const entry = {
    activity: l('Joined Activity', 'Activity থেকে যোগদান'),
    create: l('Created room', 'রুম খুলেছেন'),
    invite: l('Invite link', 'আমন্ত্রণ লিংক'),
    join: l('Room code', 'রুম কোড'),
  }
  const method =
    visit &&
    {
      activity: l('Discord account', 'Discord অ্যাকাউন্ট'),
      tag: l('Campaign tag', 'ক্যাম্পেইন ট্যাগ'),
      referrer: l('Browser referrer', 'ব্রাউজার রেফারার'),
      unknown: l('No referrer', 'উৎস জানা যায়নি'),
    }[visit.method]
  return (
    <div className="seatSource">
      <div>
        <SourceLabel source={visit?.source ?? (identity ? 'Discord' : undefined)} l={l} />
        {visit?.method === 'tag' && <small>UTM</small>}
        {visit && visit.entry !== 'activity' && <small>{entry[visit.entry]}</small>}
      </div>
      {identity && (
        <div className="seatDiscord">
          <bdi>@{identity.username}</bdi>
          <span>
            {identity.channelName ? (
              <bdi>#{identity.channelName}</bdi>
            ) : (
              l('Channel name unavailable', 'চ্যানেলের নাম পাওয়া যায়নি')
            )}
          </span>
        </div>
      )}
      <details>
        <summary>
          <Clock3 size={13} />
          {visit
            ? l('Joined ', 'যোগদান ') + new Date(visit.joinedAt).toLocaleTimeString()
            : l('Session details', 'সেশন তথ্য')}
        </summary>
        <div className="sourceDetails">
          {visit && (
            <span>
              {method} · {new Date(visit.joinedAt).toLocaleDateString()}
            </span>
          )}
          {link && (
            <span>
              {l('Connected', 'সংযোগ')} · {new Date(link.connectedAt).toLocaleString()}
            </span>
          )}
          {identity?.channelId && (
            <span>
              {l('Channel ID', 'চ্যানেল আইডি')} · <bdi>{identity.channelId}</bdi>
            </span>
          )}
          {identity?.channelName && (
            <span>{l('Name supplied by the Discord client', 'চ্যানেলের নাম Discord ক্লায়েন্ট থেকে পাওয়া')}</span>
          )}
        </div>
      </details>
    </div>
  )
}
type Row = { room: AdminRoom; index: number }
export function Sources({ data, l, open }: { data: Report; l: Locale; open: (code: string) => void }) {
  const [period, setPeriod] = useState(7)
  const [name, search] = useState('')
  const [sort, order] = useState('new')
  const [source, filter] = useState('')
  const [limit, more] = useState(8)
  const end = Math.floor(data.health.at / 86400000)
  const totals = new Map<Source, number>()
  for (const row of data.traffic)
    if (row.day > end - period) totals.set(row.source, (totals.get(row.source) ?? 0) + row.n)
  const sorted = Array.from(totals).sort((a, b) => b[1] - a[1])
  const count = sorted.reduce((sum, row) => sum + row[1], 0)
  const seats: Row[] = []
  for (const room of data.rooms)
    room.players.forEach((p, index) => {
      if (p?.online) seats.push({ room, index })
    })
  const options = new Set(seats.map(({ room, index }) => room.arrivals[index]?.source).filter((s) => !!s))
  const rows = seats.filter(
    ({ room, index }) =>
      (!source || room.arrivals[index]?.source === source) &&
      playerSearch(room, index, l).includes(name.trim().toLowerCase()),
  )
  const value = ({ room, index }: Row) =>
    sort === 'slow' ? (room.links[index]?.ms ?? -1) : (room.arrivals[index]?.joinedAt ?? 0)
  rows.sort((a, b) => value(b) - value(a))
  return (
    <section className="sourceCard">
      <div className="serverTitle">
        <h3>
          <ChartNoAxesColumn size={21} />
          {l('Player sources', 'খেলোয়াড়ের উৎস')}
        </h3>
        <select
          value={period}
          onChange={(e) => setPeriod(+e.target.value)}
          aria-label={l('Source period', 'উৎসের সময়সীমা')}
        >
          <option value="1">{l('Today', 'আজ')} · UTC</option>
          <option value="7">{l('7 days', '৭ দিন')}</option>
          <option value="30">{l('30 days', '৩০ দিন')}</option>
        </select>
      </div>
      {count ? (
        <div className="sourceBars">
          {sorted.map(([key, num]) => (
            <div key={key}>
              <div>
                <span>{sourceLabel(key, l)}</span>
                <b>{num.toLocaleString()}</b>
              </div>
              <div>
                <i>
                  <i style={{ width: (100 * num) / count + '%' }} />
                </i>
                <small>{+((100 * num) / count).toFixed(1)}%</small>
              </div>
            </div>
          ))}
        </div>
      ) : (
        <small>{l('New room joins will appear here.', 'রুমে নতুন যোগদান এখানে দেখা যাবে।')}</small>
      )}
      <small>
        {l('Room joins', 'রুমে যোগদান')} · {count} ·{' '}
        {l(
          'UTC days, including hosts. Reconnects are excluded. Web sources use referrers or campaign tags.',
          'UTC হিসাবে হোস্টসহ গণনা। পুনঃসংযোগ বাদ। ওয়েবের উৎস রেফারার বা ক্যাম্পেইন ট্যাগ থেকে পাওয়া।',
        )}
      </small>
      <details className="directory">
        <summary>
          <UsersRound size={18} />
          {l('Online players', 'অনলাইন খেলোয়াড়')} · {seats.length} {l('seats', 'আসন')}
        </summary>
        <div className="lookup">
          <input
            type="search"
            placeholder={l('Name, @username or #channel', 'নাম, @ইউজারনেম বা #চ্যানেল')}
            aria-label={l('Search online players', 'অনলাইন খেলোয়াড় খুঁজুন')}
            value={name}
            onChange={(e) => {
              search(e.target.value)
              more(8)
            }}
          />
          <select
            value={source}
            aria-label={l('Filter by source', 'উৎস বাছুন')}
            onChange={(e) => filter(e.target.value)}
          >
            <option value="">{l('All sources', 'সব উৎস')}</option>
            {[...new Set([...options, ...(source ? [source as Source] : [])])].map((key) => (
              <option key={key} value={key}>
                {sourceLabel(key, l)}
              </option>
            ))}
          </select>
          <select
            value={sort}
            aria-label={l('Order players', 'খেলোয়াড়ের ক্রম')}
            onChange={(e) => order(e.target.value)}
          >
            <option value="new">{l('Newest joins', 'নতুন আগে')}</option>
            <option value="slow">{l('Highest ping', 'বেশি পিং আগে')}</option>
          </select>
        </div>
        {rows.slice(0, limit).map(({ room: r, index: i }) => {
          const p = r.players[i]!,
            link = r.links[i],
            d = link?.discord
          return (
            <button key={r.code + i} className="directoryPlayer" onClick={() => open(r.code)}>
              <Avatar i={p.avatar} photo={p.photo} />
              <span>
                <bdi>{p.name}</bdi>
                {d && (
                  <small>
                    <bdi>@{d.username}</bdi>
                    {d.channelName && <bdi> · #{d.channelName}</bdi>}
                  </small>
                )}
              </span>
              <SourceLabel source={r.arrivals[i]?.source ?? (d ? 'Discord' : undefined)} l={l} />
              <small>{link?.ms ? link.ms + ' ms' : '–'}</small>
              <strong>
                {r.code} <ArrowUpRight size={15} />
              </strong>
            </button>
          )
        })}
        {!rows.length && <p>{l('No matching players', 'কোনো খেলোয়াড় পাওয়া যায়নি')}</p>}
        {rows.length > limit && (
          <button className="back" onClick={() => more(limit + 12)}>
            {l('Show more', 'আরও দেখুন')} · {limit}/{rows.length}
          </button>
        )}
      </details>
    </section>
  )
}
