import type { DatabaseSync } from 'node:sqlite'
import type { RecordRoom } from './service.ts'
import type { Funnel, Metric } from '../shared/metrics.ts'

export type Cohort = {
  day: number
  platform: 'Web' | 'Discord'
  device: 'mobile' | 'desktop' | 'unknown'
  lang: 'en' | 'bn' | 'unknown'
  pair?: boolean
  invite?: boolean
  joined?: boolean
  guide?: boolean
  qa?: boolean
  bot?: boolean
  rolled?: boolean
}
export function cohort(day: number, discord: boolean, hints?: Record<string, unknown>): Cohort {
  const device = hints?.device,
    lang = hints?.lang
  return {
    day,
    platform: discord ? 'Discord' : 'Web',
    device: device === 'mobile' || device === 'desktop' ? device : 'unknown',
    lang: lang === 'bn' || lang === 'en' ? lang : 'unknown',
    guide: hints?.guide === true,
    qa: hints?.qa === true,
  }
}
// A saved dice setting that nobody touched during the match is the normal way
// this server runs. Only a step taken in the match itself counts as adjusted.
const adjusted = (g?: RecordRoom['game']) => !!g?.controls && !g.controls.saved
// All events are attributed to the room creation day, so midnight and
// rematches do not move a room to another cohort. No identifier is recorded.
export function outcomes(db: DatabaseSync, day: () => number) {
  db.exec(
    'CREATE TABLE IF NOT EXISTS outcomes(day INTEGER,platform TEXT,device TEXT,lang TEXT,mode TEXT,event TEXT,n INTEGER,PRIMARY KEY(day,platform,device,lang,mode,event))',
  )
  const write = db.prepare(
    'INSERT INTO outcomes VALUES(?,?,?,?,?,?,1) ON CONFLICT(day,platform,device,lang,mode,event) DO UPDATE SET n=n+1',
  )
  const trim = db.prepare('DELETE FROM outcomes WHERE day<?')
  const read = db.prepare('SELECT * FROM outcomes WHERE day>=? AND day<=? ORDER BY day DESC')
  const clean = () => trim.run(day() - 89)
  clean()
  function inc(c: Cohort, event: Metric, r?: RecordRoom) {
    if (c.qa && event !== 'qa') return
    const mode = r ? (r.rules.sprint ? 'Sprint ' : '') + (r.mode === 'teams' ? '2v2' : 'Classic') : 'Lobby'
    write.run(c.day, c.platform, c.device, c.lang, mode, event)
  }
  function record(r: RecordRoom, old?: RecordRoom) {
    const c = r.cohort
    if (!c) return
    if (!old) {
      inc(c, c.qa ? 'qa' : 'rooms')
      if (c.guide) inc(c, 'guide')
    }
    if (!c.pair && r.players.filter((p) => p && p.bot === undefined).length >= 2) {
      inc(c, 'pair')
      c.pair = true
    }
    if (!c.joined && r.players.some((p) => p?.arrival?.entry === 'invite')) {
      inc(c, 'joined')
      c.joined = true
    }
    const g = r.game
    if (!g) return
    const prior = old?.game
    if (g.id !== prior?.id) {
      inc(c, 'starts', r)
      if (prior?.phase === 'finished' && !adjusted(prior) && !old?.cohort?.bot) inc(c, 'again', old)
      c.rolled = false
      // A match with computers is never reported as a normal one.
      c.bot = r.players.some((p) => p?.bot !== undefined)
      if (c.bot) inc(c, 'computers', r)
    }
    if (g.last && g.last.at !== prior?.last?.at) {
      if (g.last.auto && (g.last.kind !== 'move' || !r.players[g.last.by]?.online)) c.bot = true
      if (!c.rolled && g.last.kind !== 'move') {
        c.rolled = true
        inc(c, 'rolls', r)
      }
    }
    if (g.phase === 'finished' && prior?.phase !== 'finished')
      inc(c, adjusted(g) ? 'managed' : c.bot ? 'assisted' : 'organic', r)
  }
  let recent: Funnel | undefined,
    expires = 0
  return {
    clean,
    record,
    // Nobody else came, and the host never started a match with computers either.
    closed(r?: RecordRoom) {
      const c = r?.cohort
      if (c && !c.pair && c.rolled === undefined) inc(c, 'alone')
    },
    invite(c: Cohort) {
      inc(c, 'invites')
    },
    report(): Funnel {
      const today = day()
      if (!recent || recent.today !== today || Date.now() >= expires) {
        recent = { today, rows: read.all(today - 89, today) as unknown as Funnel['rows'] }
        expires = Date.now() + 5000
      }
      return recent
    },
  }
}
