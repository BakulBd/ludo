import type { DatabaseSync } from 'node:sqlite'
import type { Express } from 'express'
import { z } from 'zod'
import type { RecordRoom } from './service.ts'
import { week } from '../shared/history.ts'
import {
  divisions,
  placeOf,
  pointsFor,
  type RankingRules,
  type Standings,
  type RankingAdmin,
} from '../shared/standings.ts'

const divisionSchema = z.enum(divisions)
const settings = z.strictObject({
  enabled: z.boolean(),
  minimum: z.int().min(1).max(30),
  order: z.enum(['points', 'wins']),
})
const change = z.discriminatedUnion('cmd', [
  settings.extend({ cmd: z.literal('save'), revision: z.int() }),
  z.strictObject({ cmd: z.enum(['reset', 'undo']), revision: z.int() }),
  z.strictObject({
    cmd: z.literal('visibility'),
    revision: z.int(),
    id: z.int().positive(),
    hidden: z.boolean(),
  }),
])
const names = [
  'Nova',
  'Comet',
  'Solar',
  'Luna',
  'Orion',
  'Astra',
  'Vega',
  'Atlas',
  'Mars',
  'Lyra',
  'Cosmo',
  'Aero',
]
const animals = ['Fox', 'Bear', 'Panda', 'Wolf', 'Koala', 'Lynx', 'Tiger', 'Frog']
export function standings(
  app: Express,
  db: DatabaseSync,
  clock: () => number,
  hash: (s: string) => string,
  audit: (code: string, detail: string) => void,
) {
  // An entry cannot outlive its private match participant. Nothing is backfilled
  // from historical rooms whose eligibility we cannot verify.
  db.exec(`CREATE TABLE IF NOT EXISTS podium(
 player INTEGER PRIMARY KEY REFERENCES match_players(id) ON DELETE CASCADE,
 stamp INTEGER NOT NULL, division TEXT NOT NULL, points INTEGER NOT NULL, wins INTEGER NOT NULL, captures INTEGER NOT NULL);
 CREATE INDEX IF NOT EXISTS podium_time ON podium(stamp);
 CREATE TABLE IF NOT EXISTS podium_hidden(person TEXT PRIMARY KEY, until INTEGER NOT NULL);`)
  const read = db.prepare("SELECT value FROM configuration WHERE key='podium'")
  const config = (): RankingRules =>
    JSON.parse(String(read.get()?.value ?? 'null')) ?? {
      enabled: true,
      minimum: 1,
      order: 'points',
      cutoff: 0,
      revision: 0,
    }
  const write = db.prepare("INSERT OR REPLACE INTO configuration VALUES ('podium',?)")
  const put = db.prepare(
    `INSERT OR IGNORE INTO podium SELECT id,?,?,?,?,? FROM match_players WHERE parent=? AND person=?`,
  )
  const erase = db.prepare('DELETE FROM podium WHERE stamp<=?')
  const forget = db.prepare(
    'DELETE FROM podium_hidden WHERE until<=? OR NOT EXISTS (SELECT 1 FROM match_players WHERE person=podium_hidden.person)',
  )
  const clean = () => {
    erase.run(clock() - week)
    forget.run(clock())
  }
  clean()
  const who = (uid: string) => hash('history/' + uid)
  function score(r: RecordRoom, old?: RecordRoom) {
    const g = r.game
    if (
      !g ||
      g.phase !== 'finished' ||
      old?.game?.id !== g.id ||
      old.game.phase === 'finished' ||
      !r.historyId ||
      !g.ended ||
      g.winner === null
    )
      return
    // Only completed online player matches. A forced single legal move is
    // not a takeover. QA rooms, interventions and abandoned matches stay out.
    if (
      g.controls ||
      r.partialStats ||
      r.cohort?.bot ||
      r.cohort?.qa ||
      !config().enabled ||
      g.order.some(
        (i) =>
          !r.players[i] ||
          (r.players[i]!.left && !old.game!.ranks.includes(i)) ||
          r.players[i]!.bot !== undefined ||
          r.stats?.[i].autoRolls,
      )
    )
      return
    const division = g.mode === 'teams' ? 'teams' : g.rules.sprint ? 'sprint' : 'classic'
    for (const i of g.order)
      put.run(
        g.ended,
        division,
        pointsFor(g, i),
        Number(placeOf(g, i) === 1),
        g.captures[i],
        r.historyId,
        who(r.players[i]!.uid),
      )
  }
  function identity(person: string) {
    const id = hash('podium/' + person)
    const avatar = parseInt(id[0], 16) % 8
    return {
      alias:
        names[parseInt(id.slice(1, 5), 16) % names.length] +
        ' ' +
        animals[avatar] +
        ' · ' +
        id.slice(5, 10).toUpperCase(),
      avatar,
    }
  }
  const summary = `SELECT m.person, max(p.player) AS id,sum(p.wins) AS wins,count(*) AS games,sum(p.points) AS points,sum(p.captures) AS captures,max(h.until) AS hidden
 FROM podium p JOIN match_players m ON m.id=p.player LEFT JOIN podium_hidden h ON h.person=m.person AND h.until>?`
  // Reuse one ordered snapshot per division for all viewers. Only the top
  // fifty and the caller's own line cross into JS. These TEMP tables are not
  // backed up. Deleting a history row also invalidates its cached rankings.
  db.exec(`CREATE INDEX IF NOT EXISTS podium_hide_time ON podium_hidden(until);
    CREATE TEMP TABLE podium_cache(division TEXT,person TEXT,points INTEGER,wins INTEGER,games INTEGER,captures INTEGER,place INTEGER,total INTEGER,pos INTEGER,PRIMARY KEY(division,person));
    CREATE INDEX podium_position ON podium_cache(division,pos);
    CREATE TEMP TABLE podium_fresh(division TEXT PRIMARY KEY, valid INTEGER, revision INTEGER);
    CREATE TEMP TRIGGER score_created AFTER INSERT ON podium BEGIN DELETE FROM podium_fresh; END;
    CREATE TEMP TRIGGER score_removed AFTER DELETE ON podium WHEN EXISTS (SELECT 1 FROM podium_cache) OR EXISTS (SELECT 1 FROM podium_fresh) BEGIN
      DELETE FROM podium_fresh;
      DELETE FROM podium_cache;
    END;`)
  const cached = db.prepare('SELECT 1 FROM podium_fresh WHERE division=? AND valid>? AND revision=?')
  const drop = db.prepare('DELETE FROM podium_cache WHERE division=?')
  const nextChange = db.prepare(`INSERT OR REPLACE INTO podium_fresh VALUES(?,min(
      coalesce((SELECT min(stamp) FROM podium WHERE stamp>?)+?,?),
      coalesce((SELECT min(until) FROM podium_hidden WHERE until>?),?)),?)`)
  const live = (order: string) =>
    db.prepare(`INSERT INTO podium_cache WITH grouped AS (${summary}
 WHERE p.stamp>? AND (?='all' OR p.division=?) AND h.until IS NULL GROUP BY m.person HAVING count(*)>=?)
 SELECT ?,person,points,wins,games,captures,rank() OVER(ORDER BY ${order} DESC),count(*) OVER(),
 row_number() OVER(ORDER BY ${order} DESC,person) FROM grouped`)
  const queries = { points: live('points DESC,wins'), wins: live('wins DESC,points') }
  const page = db.prepare(`SELECT * FROM podium_cache WHERE division=? AND pos<=50
    UNION ALL SELECT * FROM podium_cache WHERE division=? AND person=? AND pos>50 ORDER BY pos`)
  function list(uid: string, filter: unknown): Standings | null {
    const d = divisionSchema.safeParse(filter)
    if (!d.success) return null
    const now = clock(),
      { enabled, minimum, order, cutoff, revision } = config(),
      since = Math.max(cutoff, now - week)
    const result: Standings = { enabled, minimum, order, since, rows: [], total: 0 }
    if (!enabled) return result
    const person = who(uid)
    const div = d.data
    if (!cached.get(div, now, revision)) {
      drop.run(div)
      queries[order].run(now, since, div, div, minimum, div)
      nextChange.run(div, since, week, now + week, now, now + week, revision)
    }
    for (const x of page.all(div, div, person)) {
      const row = {
        ...identity(String(x.person)),
        points: Number(x.points),
        wins: Number(x.wins),
        games: Number(x.games),
        captures: Number(x.captures),
        place: Number(x.place),
        self: x.person === person,
      }
      if (row.self) result.me = row
      if (Number(x.pos) <= 50) result.rows.push(row)
      result.total = Number(x.total)
    }
    return result
  }
  const stats = db.prepare(
    `SELECT count(DISTINCT m.parent) AS games, count(DISTINCT m.person) AS players,count(DISTINCT h.person) AS hidden FROM podium p JOIN match_players m ON m.id=p.player LEFT JOIN podium_hidden h ON h.person=m.person AND h.until>? WHERE p.stamp>?`,
  )
  const directory = (order: string) =>
    db.prepare(`WITH grouped AS (${summary} WHERE p.stamp>? GROUP BY m.person)
 SELECT g.*,coalesce(m.username,m.name) AS label FROM grouped g JOIN match_players m ON m.id=g.id
 ORDER BY ${order},g.id LIMIT 30 OFFSET ?`)
  const pages = {
    points: directory('g.points DESC,g.wins DESC'),
    wins: directory('g.wins DESC,g.points DESC'),
  }
  app.get('/api/admin/standings', (req, res) => {
    const index = z.coerce
      .number()
      .int()
      .min(0)
      .max(100000)
      .safeParse(req.query.page ?? 0)
    if (!index.success) return res.sendStatus(400)
    const rules = config(),
      now = clock(),
      since = Math.max(now - week, rules.cutoff)
    const { games, players, hidden } = stats.get(now, since)!
    const rows = pages[rules.order].all(now, since, index.data * 30).map((x) => ({
      ...identity(String(x.person)),
      id: Number(x.id),
      label: String(x.label),
      games: Number(x.games),
      wins: Number(x.wins),
      points: Number(x.points),
      captures: Number(x.captures),
      hidden: !!x.hidden,
    }))
    res.json({
      rules,
      games: Number(games),
      players: Number(players),
      hidden: Number(hidden),
      rows,
      total: Number(players),
    } satisfies RankingAdmin)
  })
  app.post('/api/admin/standings', (req, res) => {
    const parsed = change.safeParse(req.body)
    if (!parsed.success) return res.sendStatus(400)
    const q = parsed.data,
      rules = config(),
      now = clock()
    if (q.revision !== rules.revision) return res.sendStatus(409)
    let detail: string = q.cmd
    if (q.cmd === 'save') Object.assign(rules, { enabled: q.enabled, minimum: q.minimum, order: q.order })
    else if (q.cmd === 'visibility') {
      const row = db
        .prepare(
          'SELECT m.person FROM match_players m JOIN podium p ON p.player=m.id WHERE m.id=? AND p.stamp>?',
        )
        .get(q.id, Math.max(now - week, rules.cutoff))
      if (!row) return res.sendStatus(409)
      if (q.hidden) db.prepare('INSERT OR REPLACE INTO podium_hidden VALUES(?,?)').run(row.person, now + week)
      else db.prepare('DELETE FROM podium_hidden WHERE person=?').run(row.person)
      detail = (q.hidden ? 'hide ' : 'restore ') + identity(String(row.person)).alias
    } else rules.cutoff = q.cmd === 'reset' ? now : 0
    rules.revision++
    write.run(JSON.stringify(rules))
    audit('Orbit', 'Standings · ' + detail)
    res.json({ ok: true })
  })
  return { score, list, clean }
}
