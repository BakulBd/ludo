import { useState } from 'react'
import {
  ArrowUpRight,
  ChartNoAxesColumn,
  Globe2,
  Gamepad2,
  UsersRound,
  Clock3,
  Copy,
  Check,
  Server,
} from 'lucide-react'
import { writeClipboard } from './invite.tsx'
import type { DiscordSeat, AdminRoom, Report } from '../../shared/protocol.ts'
import type { Source } from '../../shared/source.ts'
import { Avatar } from './avatar.tsx'

const sourceLabel = (source: Source | undefined) => {
  switch (source) {
    case 'Direct':
      return 'Direct or unknown'
    case 'Referral':
      return 'Other referral'
    case 'Discord link':
      return 'Discord link'
    case 'Discord':
      return 'Discord Activity'
    default:
      return source || 'Unavailable'
  }
}
function SourceLabel({ source }: { source?: Source }) {
  return (
    <span className={'sourceLabel ' + (source === 'Discord' ? 'discordSource' : '')}>
      {source === 'Discord' ? <Gamepad2 size={15} /> : <Globe2 size={14} />} {sourceLabel(source)}
    </span>
  )
}
export function playerSearch(r: AdminRoom, i: number) {
  const discord = r.links[i]?.discord
  const origin = r.arrivals[i]
  return [
    r.code,
    r.players[i]?.name,
    discord && '@' + discord.username,
    discord?.userId,
    discord?.serverId,
    discord?.serverName,
    origin?.source,
    sourceLabel(origin?.source),
    r.links[i]?.platform,
  ]
    .filter(Boolean)
    .join(' ')
    .toLowerCase()
}
function ServerName({ d }: { d: DiscordSeat }) {
  if (d.serverName)
    return (
      <span className="guildLabel">
        <Server size={13} aria-hidden="true" />
        <bdi dir="auto">{d.serverName}</bdi>
      </span>
    )
  return (
    <span>
      {d.serverStatus === 'outside'
        ? 'Outside a server'
        : d.serverStatus === 'permission'
          ? 'Server access not granted'
          : d.serverStatus === 'pending'
            ? 'Checking server…'
            : 'Server unavailable'}
    </span>
  )
}
function DiscordId({ value, label }: { value: string; label: string }) {
  const [status, report] = useState('')
  return (
    <div className="discordId">
      <span>
        {label} · <bdi>{value}</bdi>
      </span>
      <button
        type="button"
        aria-label={'Copy ' + label}
        onClick={async () => {
          report((await writeClipboard(value)) ? 'copied' : 'manual')
        }}
      >
        {status === 'copied' ? <Check size={15} /> : <Copy size={15} />}
      </button>
      {status && <span role="status">{status === 'copied' ? 'Copied' : 'Select the ID to copy'}</span>}
    </div>
  )
}
export function SeatSource({ r, i }: { r: AdminRoom; i: number }) {
  const visit = r.arrivals[i],
    link = r.links[i],
    identity = link?.discord
  const entry = {
    activity: 'Joined Activity',
    create: 'Created room',
    invite: 'Invite link',
    join: 'Room code',
  }
  const method =
    visit &&
    {
      activity: 'Discord account',
      tag: 'Campaign tag',
      referrer: 'Browser referrer',
      unknown: 'No referrer',
    }[visit.method]
  return (
    <div className="seatSource">
      <div>
        <SourceLabel source={visit?.source ?? (identity ? 'Discord' : undefined)} />
        {visit?.method === 'tag' && <small>UTM</small>}
        {visit && visit.entry !== 'activity' && <small>{entry[visit.entry]}</small>}
      </div>
      {identity && (
        <div className="seatDiscord">
          <bdi>@{identity.username}</bdi>
          <ServerName d={identity} />
        </div>
      )}
      <details>
        <summary>
          <Clock3 size={13} />
          {visit ? 'Joined ' + new Date(visit.joinedAt).toLocaleTimeString() : 'Session details'}
        </summary>
        <div className="sourceDetails">
          {visit && (
            <span>
              {method} · {new Date(visit.joinedAt).toLocaleDateString()}
            </span>
          )}
          {link && <span>Connected · {new Date(link.connectedAt).toLocaleString()}</span>}
          {identity && <DiscordId key={identity.userId} label="Discord user ID" value={identity.userId} />}
          {identity?.serverId && (
            <DiscordId key={'s' + identity.serverId} label="Server ID" value={identity.serverId} />
          )}
        </div>
      </details>
    </div>
  )
}
type Row = { room: AdminRoom; index: number }
export function Sources({ data, open }: { data: Report; open: (code: string) => void }) {
  const [period, setPeriod] = useState(7)
  const [name, search] = useState('')
  const [sort, order] = useState('new')
  const [guild, setGuild] = useState('')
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
  const servers = new Map<string, { name: string; n: number }>()
  for (const { room, index } of seats) {
    const d = room.links[index]?.discord
    if (d?.serverId && d.serverName)
      servers.set(d.serverId, { name: d.serverName, n: (servers.get(d.serverId)?.n ?? 0) + 1 })
  }
  const names = new Set<string>(),
    duplicates = new Set<string>()
  for (const { name } of servers.values()) {
    if (names.has(name)) duplicates.add(name)
    names.add(name)
  }
  const guilds = [...servers].sort((a, b) => b[1].n - a[1].n)
  const rows = seats.filter(
    ({ room, index }) =>
      (!guild || room.links[index]?.discord?.serverId === guild) &&
      (!source || room.arrivals[index]?.source === source) &&
      playerSearch(room, index).includes(name.trim().toLowerCase()),
  )
  const value = ({ room, index }: Row) =>
    sort === 'slow' ? (room.links[index]?.ms ?? -1) : (room.arrivals[index]?.joinedAt ?? 0)
  rows.sort((a, b) => value(b) - value(a))
  return (
    <section className="sourceCard">
      <div className="serverTitle">
        <h3>
          <ChartNoAxesColumn size={21} />
          Player sources
        </h3>
        <select value={period} onChange={(e) => setPeriod(+e.target.value)} aria-label="Source period">
          <option value="1">Today · UTC</option>
          <option value="7">7 days</option>
          <option value="30">30 days</option>
        </select>
      </div>
      {count ? (
        <div className="sourceBars">
          {sorted.map(([key, num]) => (
            <div key={key}>
              <div>
                <span>{sourceLabel(key)}</span>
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
        <small>New room joins will appear here.</small>
      )}
      <small>
        Room joins · {count} · UTC days, including hosts. Reconnects are excluded. Web sources use referrers
        or campaign tags.
      </small>
      <details className="directory">
        <summary>
          <UsersRound size={18} />
          Online players · {seats.length} seats
        </summary>
        {(guilds.length > 0 || guild) && (
          <div className="guildPicker">
            <label>
              <Server size={16} />
              Discord servers · {guilds.length}
              <select
                aria-label="Filter by Discord server"
                value={guild}
                onChange={(e) => {
                  setGuild(e.target.value)
                  filter('')
                  more(8)
                }}
              >
                <option value="">All servers & web</option>
                {guilds.map(([id, g]) => (
                  <option key={id} value={id}>
                    {g.name} · {g.n} {duplicates.has(g.name) ? '· ' + id : ''}
                  </option>
                ))}
                {guild && !servers.has(guild) && <option value={guild}>No longer online</option>}
              </select>
            </label>
            <small aria-live="polite">
              Showing {rows.length} / {seats.length}
            </small>
          </div>
        )}
        <div className="lookup">
          <input
            type="search"
            placeholder="Name, ID, @username or server"
            aria-label="Search online players"
            value={name}
            onChange={(e) => {
              search(e.target.value)
              more(8)
            }}
          />
          <select
            value={source}
            aria-label="Filter by source"
            onChange={(e) => {
              filter(e.target.value)
              setGuild('')
              more(8)
            }}
          >
            <option value="">All sources</option>
            {[...new Set([...options, ...(source ? [source as Source] : [])])].map((key) => (
              <option key={key} value={key}>
                {sourceLabel(key)}
              </option>
            ))}
          </select>
          <select value={sort} aria-label="Order players" onChange={(e) => order(e.target.value)}>
            <option value="new">Newest joins</option>
            <option value="slow">Highest ping</option>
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
                    <ServerName d={d} />
                  </small>
                )}
              </span>
              <SourceLabel source={r.arrivals[i]?.source ?? (d ? 'Discord' : undefined)} />
              <small>{link?.ms ? link.ms + ' ms' : '–'}</small>
              <strong>
                {r.code} <ArrowUpRight size={15} />
              </strong>
            </button>
          )
        })}
        {!rows.length && <p>No matching players</p>}
        {rows.length > limit && (
          <button className="back" onClick={() => more(limit + 12)}>
            Show more · {limit}/{rows.length}
          </button>
        )}
      </details>
    </section>
  )
}
