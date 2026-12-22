import { useEffect, useEffectEvent, useState } from 'react'
import {
  ArrowLeft,
  ChevronLeft,
  ChevronRight,
  Download,
  Eye,
  Ban,
  Dices,
  EyeOff,
  Pencil,
  Trash2,
} from 'lucide-react'
import { Avatar } from './avatar.tsx'
import { OnlineNow } from './admin-sources.tsx'
import { Distribution, SeatRow } from './admin-live.tsx'
import { MatchHistory } from './admin-history.tsx'
import { ArchiveList, moderation } from './admin-watch.tsx'
import { csv } from './admin-export.ts'
import { address, read, save, To, when, type Desk } from './admin-shared.tsx'
import { BanForm, Banned, banState, liftBan } from './admin-inbox.tsx'
import type { Person, PersonDetail, PersonPage } from '../../shared/history.ts'
import type { RankingAdmin } from '../../shared/standings.ts'

const named = (p: Person) => (p.username ? '@' + p.username : p.name)
function Past() {
  const [search, edit] = useState('')
  const [q, submit] = useState('')
  const [sort, order] = useState('last')
  const [page, turn] = useState(0)
  const [result, set] = useState<{ key: string; data?: PersonPage }>()
  const key = new URLSearchParams({ q, sort, page: String(page) }).toString()
  useEffect(() => {
    const abort = new AbortController()
    read<PersonPage>('players?' + key, abort.signal)
      .then((data) => set({ key, data }))
      .catch(() => !abort.signal.aborted && set({ key }))
    return () => abort.abort()
  }, [key])
  useEffect(() => {
    // Search while typing, but only once the typing pauses.
    const timer = setTimeout(() => {
      submit(search.trim())
      turn(0)
    }, 300)
    return () => clearTimeout(timer)
  }, [search])
  const data = result?.data
  async function download() {
    const rows: Person[] = []
    for (let i = 0; i < 40; i++) {
      const next = await read<PersonPage>('players?' + new URLSearchParams({ q, sort, page: String(i) }))
      rows.push(...next.items)
      if (!next.more) break
    }
    save(
      'players-7-days.csv',
      csv([
        [
          'Name',
          'Discord username',
          'Discord server',
          'Source',
          'Matches',
          'First seen UTC',
          'Last seen UTC',
        ],
        ...rows.map((p) => [
          p.name,
          p.username,
          p.server,
          p.source,
          p.matches,
          new Date(p.first).toISOString(),
          new Date(p.last).toISOString(),
        ]),
      ]),
    )
  }
  return (
    <div className="directory" aria-busy={result?.key !== key}>
      <div className="lookup">
        <input
          type="search"
          value={search}
          maxLength={80}
          placeholder="Name, @username, server or room"
          aria-label="Search players of the last 7 days"
          onChange={(e) => edit(e.target.value)}
        />
        <select
          value={sort}
          aria-label="Order players"
          onChange={(e) => {
            order(e.target.value)
            turn(0)
          }}
        >
          <option value="last">Last seen</option>
          <option value="matches">Most matches</option>
        </select>
        <button
          className="back"
          disabled={!data?.items.length}
          onClick={() => void download().catch(() => set({ key }))}
        >
          <Download size={16} />
          CSV
        </button>
      </div>
      {!result && <p role="status">Loading…</p>}
      {result && !data && <p role="alert">Could not load players. Try again.</p>}
      {data?.items.map((p) => (
        <To key={p.id} className="directoryPlayer pastSeen" href={address('players', String(p.id))}>
          <Avatar i={p.avatar} />
          <span>
            <bdi>{named(p)}</bdi>
            <small>{p.server ? <bdi>{p.server}</bdi> : (p.source ?? 'Unknown source')}</small>
          </span>
          <small>
            {p.matches} {p.matches === 1 ? 'match' : 'matches'}
          </small>
          <strong data-online={!!p.code}>{p.code ? 'Online' : when(p.last)}</strong>
        </To>
      ))}
      {data && !data.items.length && <p className="adminEmpty">No matching players</p>}
      {data && (page > 0 || data.more) && (
        <div className="pastPages">
          <button className="back" disabled={!page} onClick={() => turn(page - 1)}>
            <ChevronLeft size={15} />
            Previous
          </button>
          {page + 1} / {Math.max(1, Math.ceil(data.total / 24))}
          <button className="back" disabled={!data.more} onClick={() => turn(page + 1)}>
            Next
            <ChevronRight size={15} />
          </button>
        </div>
      )}
      <small className="adminNote">
        Everyone who sat in an online room during the last seven days. Records older than that are deleted.
      </small>
    </div>
  )
}
export function Players({ desk }: { desk: Desk }) {
  const { data, place } = desk
  if (place.item) return <PlayerPage key={place.item} desk={desk} />
  const list = place.query.get('list')
  const past = list === 'week'
  const banned = list === 'banned'
  const online = data.rooms.flatMap((r) => r.players).filter((p) => p?.online && p.bot === undefined).length
  return (
    <>
      <nav className="tabs" aria-label="Player lists">
        <To className={list ? '' : 'on'} aria-current={!list} href={address('players')}>
          Online · {online}
        </To>
        <To className={past ? 'on' : ''} aria-current={past} href={address('players', '', { list: 'week' })}>
          Last 7 days
        </To>
        <To
          className={banned ? 'on' : ''}
          aria-current={banned}
          href={address('players', '', { list: 'banned' })}
        >
          Banned
        </To>
      </nav>
      <section className="matchStats">
        {past ? <Past /> : banned ? <Banned desk={desk} /> : <OnlineNow data={data} />}
      </section>
    </>
  )
}
function PlayerPage({ desk }: { desk: Desk }) {
  const { data, place, api, tell, update, manage, feedback } = desk
  const [result, set] = useState<{ person?: PersonDetail; error?: string }>()
  const [tab, show] = useState<'matches' | 'chat' | 'dice'>('matches')
  const [rename, edit] = useState<{ name: string; photo: boolean }>()
  const [busy, wait] = useState(false)
  const [banning, askBan] = useState(false)
  const [code, seat] = place.item.split('-')
  const path = 'player?' + new URLSearchParams(seat === undefined ? { id: code } : { code, seat })
  const load = useEffectEvent(async (signal?: AbortSignal) => {
    try {
      const person = await read<PersonDetail>(path, signal)
      if (signal?.aborted) return
      set({ person })
    } catch (e) {
      if (signal?.aborted) return
      const gone = e instanceof Error && e.message === '404'
      // A page that is already open stays readable while the connection is down.
      set((old) =>
        old?.person && !gone
          ? old
          : {
              error: gone
                ? 'No records for this player. They may have expired or been erased.'
                : 'Could not load this player. Try refresh.',
            },
      )
    }
  })
  useEffect(() => {
    const abort = new AbortController()
    void load(abort.signal)
    return () => abort.abort()
  }, [data.health.at])
  const p = result?.person
  const back = (
    <To className="back backLink" href={address('players')}>
      <ArrowLeft size={16} />
      All players
    </To>
  )
  if (!p)
    return (
      <>
        {back}
        <p role="status">{result?.error ?? 'Loading…'}</p>
      </>
    )
  const room = data.rooms.find((r) => r.code === p.code)
  const inSeat = room && p.seat !== undefined && room.players[p.seat] ? room : undefined
  async function rank(cmd: object, done: string) {
    if (busy) return
    wait(true)
    const current = await api('standings')
    const revision = current?.ok && ((await current.json()) as RankingAdmin).rules.revision
    const res =
      typeof revision === 'number'
        ? await api('standings', { ...cmd, id: p!.ranking!.id, revision })
        : undefined
    wait(false)
    tell(res?.ok ? done : 'Not saved. Check the latest values and try again.')
    if (res?.ok) edit(undefined)
    await load()
  }
  async function erase() {
    if (
      !confirm(
        'Verified request? Erase ' +
          named(p!) +
          ' and their chat across archived matches? This cannot be undone.',
      )
    )
      return
    const res = await api('erase', { id: p!.id })
    if (res?.ok) {
      moderation.dispatchEvent(new Event('clear'))
      tell('Player records erased')
    } else tell('Erasure unavailable. Check for an active seat and retry.')
    await update()
  }
  const hidden = p.ranking?.hidden
  return (
    <>
      {back}
      <section className="panel personHead">
        <Avatar i={p.avatar} photo={inSeat?.players[p.seat!]?.photo} />
        <div>
          <h3>
            <bdi>{named(p)}</bdi>
          </h3>
          <p>
            <span data-online={!!inSeat?.players[p.seat!]?.online}>
              {inSeat ? (inSeat.players[p.seat!]!.online ? 'Online' : 'Disconnected') : 'Offline'}
            </span>
            {' · '}
            {p.source ?? 'Unknown source'}
            {p.server && (
              <>
                {' · '}
                <bdi>{p.server}</bdi>
              </>
            )}
          </p>
          <small>
            Seen {when(p.first)} – {when(p.last)}
            {p.names.length > 1 && ' · Also played as ' + p.names.filter((n) => n !== named(p)).join(', ')}
          </small>
        </div>
      </section>
      {inSeat && (
        <section className="panel roomPanel">
          <div className="roomTitle">
            <h3>In room {inSeat.code} now</h3>
            <To className="back" href={address('live', '', { q: inSeat.code })}>
              <Eye size={16} />
              Open room
            </To>
          </div>
          {feedback?.code === inSeat.code && <small role="status">{feedback.text}</small>}
          <SeatRow r={inSeat} i={p.seat!} manage={manage} />
        </section>
      )}
      <div className="stats personStats">
        {(
          [
            ['Matches', p.matches],
            ['Played to the end', p.finished],
            ['Wins', p.wins],
            ['Captures', p.stats.captures],
            ['Messages', p.messages],
            ['Reconnections', p.reconnects],
          ] as const
        ).map(([label, n]) => (
          <div key={label}>
            <strong>{n.toLocaleString('en')}</strong>
            <small>{label}</small>
          </div>
        ))}
      </div>
      <section className="panel personActions">
        <p>
          {!p.ranking
            ? 'No leaderboard scores this week.'
            : p.ranking.points +
              (p.ranking.points === 1 ? ' point' : ' points') +
              ' on the leaderboard' +
              (hidden
                ? '. Hidden by staff.'
                : p.ranking.private
                  ? '. The player hides their name and photo.'
                  : p.ranking.renamed
                    ? '. Shown as “' + p.ranking.renamed + '”.'
                    : '.')}
          {p.reports > 0 &&
            ' Reported by ' + p.reports + (p.reports === 1 ? ' person' : ' people') + ' in the last 30 days.'}
        </p>
        {p.ban && (
          <p className="banLine">
            <Ban size={17} aria-hidden="true" />
            {banState(p.ban)}
          </p>
        )}
        <div className="ops">
          {p.ranking && (
            <>
              <button
                className="back"
                disabled={busy}
                onClick={() =>
                  confirm(
                    named(p) +
                      ' · ' +
                      (hidden
                        ? 'Show on the leaderboard again?'
                        : 'Hide from the leaderboard until you undo it?'),
                  ) &&
                  void rank(
                    { cmd: 'visibility', hidden: !hidden },
                    hidden ? 'Back on the leaderboard' : 'Hidden from the leaderboard',
                  )
                }
              >
                {hidden ? <Eye size={16} /> : <EyeOff size={16} />}
                {hidden ? 'Show on leaderboard' : 'Hide from leaderboard'}
              </button>
              <button
                className="back"
                aria-expanded={!!rename}
                disabled={busy}
                onClick={() => edit(rename ? undefined : { name: p.ranking!.renamed ?? '', photo: true })}
              >
                <Pencil size={16} />
                Replace name
              </button>
            </>
          )}
          {p.subject && (
            <To className="back" href={address('settings', p.subject)}>
              <Dices size={16} />
              {p.dice ? 'Dice settings · saved' : 'Dice settings'}
            </To>
          )}

          {p.ban ? (
            <button
              className="back"
              onClick={() => void liftBan(desk, p.ban!.id, named(p)).then(() => load())}
            >
              <Ban size={16} />
              Lift ban
            </button>
          ) : (
            <button className="back" aria-expanded={banning} onClick={() => askBan(!banning)}>
              <Ban size={16} />
              Ban
            </button>
          )}
          {!inSeat && (
            <button className="back danger" onClick={() => void erase()}>
              <Trash2 size={16} />
              Erase records
            </button>
          )}
        </div>
        {banning && !p.ban && (
          <BanForm
            desk={desk}
            player={p.id}
            name={named(p)}
            guest={!p.username}
            done={() => {
              askBan(false)
              void load()
            }}
          />
        )}
        {rename && (
          <form
            className="rankRename"
            onSubmit={(e) => {
              e.preventDefault()
              void rank({ cmd: 'rename', name: rename.name.trim(), photo: rename.photo }, 'Name replaced')
            }}
          >
            <label>
              New name on the leaderboard
              <input
                autoFocus
                maxLength={24}
                value={rename.name}
                onChange={(e) => edit({ ...rename, name: e.target.value })}
              />
            </label>
            <label className="rankPhoto">
              <input
                type="checkbox"
                checked={rename.photo}
                onChange={(e) => edit({ ...rename, photo: e.target.checked })}
              />
              Keep the photo
            </label>
            <div className="ops">
              <button className="gold" disabled={busy || !rename.name.trim()}>
                Save name
              </button>
              {p.ranking?.renamed && (
                <button
                  type="button"
                  className="back"
                  disabled={busy}
                  onClick={() => void rank({ cmd: 'rename', name: null, photo: true }, 'Own name restored')}
                >
                  Use own name
                </button>
              )}
            </div>
          </form>
        )}
      </section>
      <div className="tabs">
        {(
          [
            ['matches', 'Matches'],
            ['chat', 'Messages'],
            ['dice', 'Dice'],
          ] as const
        ).map(([key, label]) => (
          <button
            key={key}
            className={tab === key ? 'on' : ''}
            aria-pressed={tab === key}
            onClick={() => show(key)}
          >
            {label}
          </button>
        ))}
      </div>
      <section className="matchStats chatArchive">
        {tab === 'matches' && <MatchHistory player={p.id} now={data.health.at} refresh={update} />}
        {tab === 'chat' && <ArchiveList player={p.id} refresh={update} />}
        {tab === 'dice' && <Distribution stats={p.stats} />}
      </section>
    </>
  )
}
