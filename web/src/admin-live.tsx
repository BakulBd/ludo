import { useState } from 'react'
import { Download, Eye } from 'lucide-react'
import { Watch } from './admin-watch.tsx'
import { SeatSource, playerSearch } from './admin-sources.tsx'
import { playerCsv } from './admin-export.ts'
import { isSlow, PlayerPing } from './admin-health.tsx'
import { DiceEditor, invalidWeights } from './admin-odds.tsx'
import { chance, totalWeight, weightInput, weightPayload } from '../../shared/odds.ts'
import { Avatar } from './avatar.tsx'
import { AudienceList } from './audience.tsx'
import type { AdminRoom, PlayerStats } from '../../shared/protocol.ts'
import { colors, count, seats, defaults } from '../../shared/game.ts'
import { levels } from '../../shared/ai.ts'
import { address, open, ruleList, save, To, type Desk } from './admin-shared.tsx'
function platforms(room: AdminRoom) {
  const sources = room.arrivals.map(
    (visit, i) =>
      room.links[i]?.platform ?? (visit ? (visit.source === 'Discord' ? 'Discord' : 'Web') : undefined),
  )
  const discord = sources.includes('Discord')
  return discord && sources.includes('Web')
    ? 'Web + Discord'
    : discord
      ? 'Discord'
      : sources.includes('Web')
        ? 'Web'
        : room.discord
          ? 'Discord'
          : 'Web'
}
type LiveProps = {
  room: AdminRoom
  submit: (data: object) => Promise<boolean>
}
export function Distribution({
  stats,
}: {
  stats: Pick<PlayerStats, 'faces' | 'autoRolls' | 'blocked' | 'moves' | 'bonus'>
}) {
  const total = totalWeight(stats.faces)
  const max = Math.max(1, ...stats.faces)
  return (
    <div className="distribution">
      <div className="rollChart">
        {stats.faces.map((n, i) => (
          <div key={i}>
            <span aria-label={String(i + 1)}>{String.fromCodePoint(0x2680 + i)}</span>
            <strong>{n.toLocaleString()}</strong>
            <i>
              <i style={{ width: (n / max) * 100 + '%' }} />
            </i>
            <small>{total ? chance(n, stats.faces) : '–'}</small>
          </div>
        ))}
      </div>
      <div className="metrics">
        {[
          ['Rolls', total],
          ['Auto rolls', stats.autoRolls],
          ['No move', stats.blocked],
          ['Moves', stats.moves],
          ['Bonus', stats.bonus],
        ].map(([label, n]) => (
          <span key={label}>
            {label} <b>{n.toLocaleString()}</b>
          </span>
        ))}
      </div>
    </div>
  )
}
function MatchStats({ room: r }: Pick<LiveProps, 'room'>) {
  const [selected, select] = useState(r.game!.order[0])
  const weights = r.game!.controls?.weights[selected] ?? [1, 1, 1, 1, 1, 1]
  const stats = r.stats?.[selected]
  if (!stats) return null
  return (
    <details className="matchStats">
      <summary>Player statistics · {platforms(r)}</summary>
      <div className="playerPicks">
        {r.game!.order.map((i) => {
          const p = r.players[i]!
          return (
            <button key={i} className={'c' + i} aria-pressed={selected === i} onClick={() => select(i)}>
              <Avatar i={p.avatar} photo={p.photo} />
              <span>{p.name}</span>
            </button>
          )
        })}
      </div>
      <Distribution stats={stats} />
      <div className="metrics">
        <span>
          Six · set <b>{chance(weights[5], weights, 2)}</b>
        </span>
        <span>
          Six · observed <b>{totalWeight(stats.faces) ? chance(stats.faces[5], stats.faces) : '–'}</b>
        </span>
        <span>
          Sixes <b>{stats.faces[5]}</b>
        </span>
      </div>
      <div className="metrics">
        <span>
          Captures <b>{stats.captures}</b>
        </span>
        <span>
          Home <b>{stats.homes}</b>
        </span>
      </div>
      {r.partialStats && <small>Only turns since the update are included.</small>}
    </details>
  )
}
function LiveControls({ room: r, submit }: LiveProps) {
  const g = r.game!
  const [seat, choose] = useState(-1)
  const revision = g.controls?.revision ?? 0
  const [edit, setEdit] = useState<{ revision: number; fields: string[] }>()
  const stale = edit && edit.revision !== revision
  const draft = stale ? undefined : edit?.fields
  const setDraft = (fields?: string[]) => setEdit(fields ? { revision, fields } : undefined)
  const [first, setFirst] = useState(g.order[0])
  const [second, setSecond] = useState(g.order[1])
  const [winner, setWinner] = useState(-1)
  const [busy, pending] = useState(false)
  const [notice, say] = useState('')
  const rows = g.controls?.weights
  const mixed = seat === -1 && g.order.some((i) => String(rows?.[i]) !== String(rows?.[g.order[0]]))
  const current = rows?.[seat === -1 ? g.order[0] : seat] ?? [10, 10, 10, 10, 10, 10]
  const fields = draft ?? weightInput(current).map(String)
  const values = fields.map(Number)
  const invalid = invalidWeights(fields)
  const title = (i: number) => colors[i] + ' · ' + r.players[i]!.name
  const all = 'All players'
  const target = seat === -1 ? null : seat
  const scope = target === null ? all : title(target)
  const team = g.mode === 'teams'
  const winnerText = (i: number) =>
    team ? 'Team ' + (i ? 'B' : 'A') + ' · ' + r.players[i]!.name + ' + ' + r.players[i + 2]!.name : title(i)
  async function apply(body: object, label: string) {
    if (busy || !confirm(r.code + ' · ' + label + '?')) return
    say('')
    pending(true)
    const ok = await submit({ ...body, code: r.code, match: g.id, revision: g.controls?.revision ?? 0 })
    pending(false)
    if (ok) {
      setDraft(undefined)
      setWinner(-1)
    }
    say(ok ? 'Saved for this match' : 'Check room and retry')
  }
  const options = g.order.map((i) => (
    <option value={i} key={i}>
      {title(i)}
    </option>
  ))
  return (
    <details className="liveOps">
      <summary>
        Live match controls <span>⌄</span>
      </summary>
      <div className="liveGrid">
        <section>
          <h4>Dice chances</h4>
          <select
            disabled={busy}
            aria-label="Apply to"
            value={seat}
            onChange={(e) => {
              choose(+e.target.value)
              setDraft(undefined)
              say('')
            }}
          >
            <option value={-1}>{all}</option>
            {options}
          </select>
          <small>Changes apply from the next roll and follow the player across color swaps.</small>
          {stale && <small className="warn">Settings changed. Check the player and enter new values.</small>}
          {mixed && !draft && (
            <small className="warn">
              Players have different settings. Choose one player or update everyone.
            </small>
          )}
          <DiceEditor
            key={seat}
            fields={fields}
            mixed={mixed && !draft}
            disabled={busy}
            onEdit={(fields) => {
              setDraft(fields)
              say('')
            }}
          />
          {draft && (
            <button className="back" disabled={busy} onClick={() => setDraft(undefined)}>
              Discard edits
            </button>
          )}
          {target !== null && r.stats && (
            <small>Observed rolls · 1–6 · {r.stats[target].faces.join(' / ')}</small>
          )}
          {g.rules.quick && <small>Quick opening still guarantees a six by roll three.</small>}
          <div className="ops">
            <button
              className="back"
              disabled={busy || invalid || !draft}
              onClick={() =>
                apply(
                  { cmd: 'odds', target, weights: weightPayload(values) },
                  scope + ' · ' + values.map((v) => chance(v, values, 2)).join(' / '),
                )
              }
            >
              Apply odds
            </button>
            <button
              className="back"
              disabled={busy}
              onClick={() =>
                void apply({ cmd: 'odds', target, weights: null }, 'Restore saved defaults for ' + scope)
              }
            >
              Restore defaults
            </button>
          </div>
          <small>
            Restore uses the personal setting first, then the setting for everyone, then equal chances. Choose
            Equal and apply to override for this match.
          </small>
        </section>
        <section>
          <h4>Exchange colors</h4>
          <small>
            Players take over each other’s pieces and scores. Both must be online and nobody ranked.
          </small>
          <select aria-label="First player" value={first} onChange={(e) => setFirst(+e.target.value)}>
            {options}
          </select>
          <select aria-label="Second player" value={second} onChange={(e) => setSecond(+e.target.value)}>
            {options}
          </select>
          <button
            className="back"
            disabled={
              busy ||
              first === second ||
              !r.players[first]?.online ||
              !r.players[second]?.online ||
              !!g.ranks.length
            }
            onClick={() =>
              apply({ cmd: 'exchange', a: first, b: second }, title(first) + ' ↔ ' + title(second))
            }
          >
            Exchange colors
          </button>
          <h4>Declare winner</h4>
          <select aria-label="Winner" value={winner} onChange={(e) => setWinner(+e.target.value)}>
            <option value={-1}>Choose winner</option>
            {(team ? [0, 1] : g.order).map((i) => (
              <option key={i} value={i}>
                {winnerText(i)}
              </option>
            ))}
          </select>
          <small>
            Ends play immediately and replaces provisional rankings. This decision is recorded in the admin
            log.
          </small>
          <button
            className="back danger"
            disabled={busy || winner < 0}
            onClick={() =>
              apply({ cmd: 'award', target: winner }, 'End match and award win to ' + winnerText(winner))
            }
          >
            End and award win
          </button>
        </section>
      </div>
      {notice && <p role="status">{notice}</p>}
    </details>
  )
}

export function SeatRow({ r, i, manage }: { r: AdminRoom; i: number } & Pick<Desk, 'manage'>) {
  const p = r.players[i]!
  return (
    <div
      className={
        'adminSeat c' + i + (r.game && r.game.phase !== 'finished' && r.game.turn === i ? ' currentSeat' : '')
      }
    >
      <div className="seatIdentity">
        <Avatar i={p.avatar} photo={p.photo} />
        <span>
          {p.host ? '♛ ' : ''}
          {p.bot === undefined ? (
            <To href={address('players', r.code + '-' + i)} title="Open player page">
              {p.name}
            </To>
          ) : (
            p.name
          )}
          <small>
            {colors[i]} {r.mode === 'teams' && ' · ' + (i % 2 ? 'B' : 'A')} ·{' '}
            {p.bot !== undefined ? 'Computer' : p.left ? 'Left' : p.online ? 'Online' : 'Offline'}
            {p.muted && ' · Muted'}
            {r.game?.turn === i && r.game.phase !== 'finished' && (r.autoAt ? ' · Bot' : ' · Turn')}
          </small>
        </span>
      </div>
      {p.bot === undefined ? (
        <>
          <SeatSource r={r} i={i} />
          <PlayerPing link={r.links[i]} />
        </>
      ) : (
        <span className="seatLevel">{levels[p.bot]}</span>
      )}
      <div className="seatActions">
        {p.bot === undefined && (
          <button onClick={() => manage(r, 'mute', i)}>{p.muted ? 'Unmute' : 'Mute chat & reactions'}</button>
        )}
        {r.game ? (
          <span>
            {count(r.game, i)}/{r.game.pawns[i].length} · {r.game.captures[i]} captures
          </span>
        ) : (
          <>
            <select value={i} aria-label="Seat" onChange={(e) => manage(r, 'swap', i, +e.target.value)}>
              {colors.map((c, j) => (
                <option key={c} value={j}>
                  {c} · {j % 2 ? 'B' : 'A'}
                </option>
              ))}
            </select>
            {p.bot === undefined && (
              <button disabled={p.host || !p.online} onClick={() => manage(r, 'host', i)}>
                Make host
              </button>
            )}
            <button onClick={() => manage(r, 'remove', i)}>Remove</button>
            {p.bot === undefined && <button onClick={() => manage(r, 'revoke', i)}>Revoke session</button>}
          </>
        )}
      </div>
    </div>
  )
}
function RoomCard({ r, desk }: { r: AdminRoom; desk: Desk }) {
  const { data, manage, waiting, watching, watch, feedback, update, receiveRoom, api } = desk
  return (
    <section key={r.watch} id={'room-' + r.code} className="panel roomPanel" aria-busy={waiting === r.code}>
      <div className="roomTitle">
        <h3>
          {r.code} · {r.mode === 'teams' ? 'Teams' : 'Classic'} ·{' '}
          {r.game
            ? r.game.phase === 'finished'
              ? 'Finished'
              : r.game.phase === 'roll'
                ? 'Rolling'
                : 'Moving'
            : 'Lobby'}
        </h3>
        <small>
          {r.players.filter((p) => p?.online).length}/{r.players.filter(Boolean).length} online ·{' '}
          {platforms(r)}
          {' · '}
          {r.viewers ?? 0} watching
        </small>
      </div>
      {r.expires > 0 && <p>Empty room expires · {new Date(r.expires).toLocaleTimeString('en-GB')}</p>}
      {r.game && (
        <p>
          {r.game.phase === 'finished'
            ? 'Winner' +
              ' · ' +
              (r.mode === 'teams'
                ? 'Team ' + (r.game.winner! % 2 ? 'B' : 'A')
                : r.players[r.game.winner!]?.name)
            : 'Turn' + ' · ' + r.players[r.game.turn]?.name}{' '}
          · 🎲 {r.game.last?.die || '–'}
        </p>
      )}
      <div className="roomControls">
        <button
          className="back watchToggle"
          aria-expanded={watching === r.watch}
          onClick={() => {
            watch(watching === r.watch ? '' : r.watch)
          }}
        >
          <Eye size={17} />
          {watching === r.watch ? 'Close viewer' : 'Spectate & chat'}
        </button>
        {!r.locked && (
          <button
            className="back"
            onClick={() => manage(r, r.noSpectators ? 'enableSpectators' : 'disableSpectators')}
          >
            {r.noSpectators ? 'Allow spectators' : 'Stop spectators'}
          </button>
        )}
        {!r.locked && !r.noSpectators && (
          <button
            className="back"
            onClick={() => manage(r, r.quietAudience ? 'allowAudience' : 'quietAudience')}
          >
            {r.quietAudience ? 'Allow spectator emojis' : 'Stop spectator emojis'}
          </button>
        )}
        {!r.game && (
          <button
            className="back primaryAction"
            disabled={
              r.players.some((p) => p && !p.online) ||
              r.players.filter(Boolean).length < (r.mode === 'teams' ? 4 : 2)
            }
            onClick={() => manage(r, 'start')}
          >
            Start match
          </button>
        )}
        {r.game && r.game.phase !== 'finished' && (
          <>
            <button
              className="back primaryAction"
              disabled={!!r.expires || (!r.adminPause && !!r.paused)}
              onClick={() => manage(r, r.adminPause ? 'resume' : 'pause')}
            >
              {r.adminPause ? 'Resume now' : 'Pause 60s'}
            </button>
            <button
              className="back"
              disabled={!!r.expires || !!r.paused || !r.players[r.game.turn]?.online}
              onClick={() => manage(r, 'resetClock')}
            >
              Reset timer · {r.rules.seconds}s
            </button>
          </>
        )}
        {r.players.some((p) => p && !p.muted) && (
          <button className="back" onClick={() => manage(r, 'muteAll')}>
            Mute everyone
          </button>
        )}
        {r.players.some((p) => p?.muted) && (
          <button className="back" onClick={() => manage(r, 'unmuteAll')}>
            Unmute everyone
          </button>
        )}
      </div>
      {watching === r.watch && (
        <Watch
          key={r.watch}
          room={r}
          refresh={update}
          update={receiveRoom}
          mute={(seat) => manage(r, 'mute', seat)}
        />
      )}
      {!!r.audience?.length && (
        <div className="roomAudience">
          <h4>Watching</h4>
          <AudienceList people={r.audience} remove={(p) => void manage(r, 'dismiss', 0, 0, undefined, p)} />
        </div>
      )}
      {!!r.paused && (
        <p>
          {r.adminPause ? 'Admin pause until' : 'Reconnecting until'} ·{' '}
          {new Date(r.paused).toLocaleTimeString('en-GB')}
        </p>
      )}
      {feedback?.code === r.code && <small role="status">{feedback.text}</small>}
      {seats.map((i) => r.players[i] && <SeatRow key={i} r={r} i={i} manage={manage} />)}
      {r.game && <MatchStats key={'stats-' + r.game.id} room={r} />}
      {r.game?.controls && (
        <small>
          {r.game.controls.awarded ? 'Winner declared by admin' : 'Custom match'} · #
          {r.game.controls.revision}
        </small>
      )}
      {r.game && r.game.phase !== 'finished' && (
        <LiveControls
          key={'controls-' + r.game.id}
          room={r}
          submit={async (data) => {
            const res = await api('match', data)
            if (!res) return false
            await update()
            return res.ok
          }}
        />
      )}
      {!r.game && (
        <details>
          <summary>Lobby rules</summary>
          {ruleList
            .filter(([key]) => key !== 'ranked' || r.mode !== 'teams')
            .map(([key, label]) => (
              <label key={key}>
                {label}
                <input
                  type="checkbox"
                  checked={!!r.rules[key]}
                  onChange={() => manage(r, 'rules', 0, 0, { ...r.rules, [key]: !r.rules[key] })}
                />
              </label>
            ))}
          <label>
            Decision time
            <select
              value={r.rules.seconds}
              onChange={(e) => manage(r, 'rules', 0, 0, { ...r.rules, seconds: +e.target.value })}
            >
              {[15, 30, 60].map((n) => (
                <option key={n} value={n}>
                  {n}s
                </option>
              ))}
            </select>
          </label>
          <button
            className="back"
            onClick={() => manage(r, 'rules', 0, 0, { ...defaults, ...data.policy.rules })}
          >
            Restore room defaults
          </button>
        </details>
      )}
      <div className="ops">
        {!r.game && (
          <button className="back" onClick={() => manage(r, 'lock')}>
            {r.locked ? 'Unlock lobby' : 'Lock lobby'}
          </button>
        )}
        {!r.game && r.mode === 'teams' && r.players.every((p) => p?.online) && (
          <button className="back" onClick={() => manage(r, 'shuffle')}>
            Shuffle teams
          </button>
        )}
        <button className="back" onClick={() => manage(r, 'clear')}>
          Clear chat
        </button>
        {!r.game && (
          <button className="back" onClick={() => manage(r, 'mode')}>
            Switch mode
          </button>
        )}
        <button className="back danger" onClick={() => manage(r, 'close')}>
          Close room
        </button>
      </div>
    </section>
  )
}
const filters = {
  all: 'All',
  lobby: 'Lobby',
  live: 'Playing',
  finished: 'Finished',
  away: 'Offline seats',
  slow: 'Slow or timed out',
  discord: 'Discord',
  teams: '2v2',
  paused: 'Paused',
}
export function LiveRooms({ desk }: { desk: Desk }) {
  const { data, place } = desk
  const query = place.query.get('q') ?? ''
  const filter = place.query.get('show') || 'all'
  const [more, show] = useState({ key: '', limit: 12 })
  const key = query + '/' + filter
  const limit = more.key === key ? more.limit : 12
  // The address keeps the search, so a view of the rooms can be shared or reloaded.
  const seek = (q: string, show: string) =>
    open(address('live', '', { q, show: show === 'all' ? '' : show }), true)
  const matches = (text: string) => text.toLowerCase().includes(query.trim().toLowerCase())
  const rooms = data.rooms
    .slice()
    .sort((a, b) => Number(b.players.some((p) => p?.online)) - Number(a.players.some((p) => p?.online)))
    .filter(
      (r) =>
        filter === 'all' ||
        (filter === 'slow' && r.links.some(isSlow)) ||
        (filter === 'discord' && (r.discord || platforms(r).includes('Discord'))) ||
        (filter === 'paused' && !!r.paused) ||
        (filter === 'teams' && r.mode === 'teams') ||
        (filter === 'away'
          ? r.players.some((p) => p && !p.online)
          : filter === (r.game ? (r.game.phase === 'finished' ? 'finished' : 'live') : 'lobby')),
    )
    .filter((r) => matches(r.code) || r.players.some((p, i) => p && matches(playerSearch(r, i))))
  return (
    <>
      <div className="roomSearch">
        <input
          className="code"
          value={query}
          type="search"
          aria-label="Find a room or player"
          placeholder="Room, name, ID or server"
          onChange={(e) => seek(e.target.value, filter)}
        />
        {query && (
          <button className="back" onClick={() => seek('', filter)}>
            Clear search
          </button>
        )}
      </div>
      <div className="ops roomFilters">
        {Object.entries(filters).map(([k, v]) => (
          <button className="back" aria-pressed={filter === k} key={k} onClick={() => seek(query, k)}>
            {v}
          </button>
        ))}
      </div>
      <div className="roomsHeading">
        <span>
          {rooms.length} of {data.rooms.length} {data.rooms.length === 1 ? 'room' : 'rooms'}
        </span>
        <button
          className="back"
          disabled={!rooms.length}
          onClick={() => save('players.csv', playerCsv(rooms))}
        >
          <Download size={16} />
          Players CSV
        </button>
      </div>
      {rooms.slice(0, limit).map((r) => (
        <RoomCard key={r.watch} r={r} desk={desk} />
      ))}
      {rooms.length > limit && (
        <button className="back loadMore" onClick={() => show({ key, limit: limit + 12 })}>
          Show more · {limit}/{rooms.length}
        </button>
      )}
      {!rooms.length && (
        <p role="status" className="adminEmpty">
          {data.rooms.length ? 'No matching rooms' : 'No rooms are open right now'}
        </p>
      )}
    </>
  )
}
