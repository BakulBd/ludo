import type { DatabaseSync } from 'node:sqlite'
import type { Express } from 'express'
import { z } from 'zod'

import { week, type PersonDetail } from '../shared/history.ts'
import { nameplates, type Plate } from './nameplates.ts'
import {
  divisions,
  type Division,
  type RankingRules,
  type Standing,
  type Standings,
  type RankingAdmin,
} from '../shared/standings.ts'

export const nickname = z
  .string()
  .trim()
  .min(1)
  .max(24)
  .regex(/^[^\p{Cc}\u202a-\u202e\u2066-\u2069]+$/u)
// A hidden player stays hidden until an administrator restores them.
const always = Number.MAX_SAFE_INTEGER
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
  z.strictObject({
    cmd: z.literal('rename'),
    revision: z.int(),
    id: z.int().positive(),
    // Null brings the player's own name back.
    name: nickname.nullable(),
    photo: z.boolean(),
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
  picture: (path: string) => Promise<Buffer | undefined> = async () => undefined,
  allow: (key: string, n: number) => boolean = () => true,
  changed: () => void = () => {},
) {
  // A score expires with its match participant, including on privacy erasure.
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
  const erase = db.prepare('DELETE FROM podium WHERE stamp<=?')
  const forget = db.prepare('DELETE FROM podium_hidden WHERE until<=?')
  // Earlier versions ended this after a week, which brought the player back.
  db.prepare('UPDATE podium_hidden SET until=? WHERE until>?').run(always, clock())
  const plates = nameplates(app, db, clock, picture, allow, changed)
  const clean = () => {
    erase.run(clock() - week)
    forget.run(clock())
    plates.clean()
  }
  clean()
  const who = (uid: string) => hash('history/' + uid)
  function madeUp(person: string) {
    const id = hash('podium/' + person)
    const avatar = parseInt(id[0], 16) % 8
    return {
      name: names[parseInt(id.slice(1, 5), 16) % names.length] + ' ' + animals[avatar],
      tag: id.slice(5, 10).toUpperCase(),
      avatar,
    }
  }
  // One place decides what a row may show. A made-up name also gets its own key,
  // so a player who hides cannot be matched with the name shown before.
  function face(x: Record<string, unknown>): Pick<Standing, 'key' | 'name' | 'tag' | 'avatar' | 'photo'> {
    const person = String(x.person)
    const alias = madeUp(person)
    if (x.name === null || x.private) return { key: alias.tag, ...alias }
    return {
      key: hash('shown/' + person).slice(0, 16),
      name: String(x.renamed ?? x.name),
      avatar: x.face === null ? alias.avatar : Number(x.face),
      photo: x.photo && (x.renamed === null || x.keep) ? String(x.photo) : undefined,
    }
  }
  const faceFields =
    'p.name,p.face,f.id AS photo,r.name AS renamed,r.photo AS keep,v.person IS NOT NULL AS private'
  const faceJoins = (person: string) => `LEFT JOIN podium_photo f ON f.person=${person}
    LEFT JOIN podium_rename r ON r.person=${person} LEFT JOIN podium_private v ON v.person=${person}`
  const summary = `SELECT m.person, max(p.player) AS id,sum(p.wins) AS wins,count(*) AS games,sum(p.points) AS points,sum(p.captures) AS captures,max(h.until) AS hidden
 FROM podium p JOIN match_players m ON m.id=p.player LEFT JOIN podium_hidden h ON h.person=m.person AND h.until>?`
  // Reuse one ordered snapshot per division for all viewers. Only the top
  // fifty and the caller's own line cross into JS. These TEMP tables are not
  // backed up. Deleting a history row also invalidates its cached rankings.
  db.exec(`CREATE INDEX IF NOT EXISTS podium_hide_time ON podium_hidden(until);
    CREATE TEMP TABLE podium_cache(division TEXT,person TEXT,latest INTEGER,points INTEGER,wins INTEGER,games INTEGER,captures INTEGER,place INTEGER,total INTEGER,tied INTEGER,pos INTEGER,PRIMARY KEY(division,person));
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
 SELECT ?,person,id,points,wins,games,captures,rank() OVER(ORDER BY ${order} DESC),count(*) OVER(),count(*) OVER(PARTITION BY points,wins)>1,
 row_number() OVER(ORDER BY ${order} DESC,person) FROM grouped`)
  const queries = { points: live('points DESC,wins'), wins: live('wins DESC,points') }
  const page = db.prepare(`SELECT c.*,${faceFields} FROM (
      SELECT * FROM podium_cache WHERE division=? AND pos<=50
      UNION ALL SELECT * FROM podium_cache WHERE division=? AND person=? AND pos>50) c
    LEFT JOIN podium p ON p.player=c.latest ${faceJoins('c.person')} ORDER BY c.pos`)
  const progress = db.prepare(`SELECT count(*) AS games FROM match_players m JOIN podium p ON m.id=p.player
    WHERE m.person=? AND p.stamp>? AND (?='all' OR p.division=?)
    AND NOT EXISTS (SELECT 1 FROM podium_hidden h WHERE h.person=m.person AND h.until>?)`)
  function refresh(div: Division, now: number, since: number, { order, minimum, revision }: RankingRules) {
    if (cached.get(div, now, revision)) return
    drop.run(div)
    queries[order].run(now, since, div, div, minimum, div)
    nextChange.run(div, since, week, now + week, now, now + week, revision)
  }
  function list(uid: string, filter: unknown): Standings | null {
    const d = divisionSchema.safeParse(filter)
    if (!d.success) return null
    const now = clock(),
      rules = config(),
      { enabled, minimum, order, cutoff } = rules,
      since = Math.max(cutoff, now - week)
    const person = who(uid)
    const result: Standings = {
      enabled,
      minimum,
      order,
      since,
      rows: [],
      total: 0,
      shown: plates.shown(person),
    }
    if (!enabled) return result
    const div = d.data
    refresh(div, now, since, rules)
    for (const x of page.all(div, div, person)) {
      const shown = face(x)
      const row = {
        ...shown,
        points: Number(x.points),
        wins: Number(x.wins),
        games: Number(x.games),
        captures: Number(x.captures),
        place: Number(x.place),
        self: x.person === person,
        tied: !!x.tied,
        // Pages opened before names were shown still read this field.
        alias: shown.name + (shown.tag ? ' · ' + shown.tag : ''),
      }
      if (row.self) result.me = row
      if (Number(x.pos) <= 50) result.rows.push(row)
      result.total = Number(x.total)
    }
    if (minimum > 1 && !result.me) {
      const games = Number(progress.get(person, since, div, div, now)!.games)
      if (games > 0 && games < minimum) result.qualifyingGames = games
    }
    return result
  }
  const ranked = db.prepare('SELECT total FROM podium_cache WHERE division=? AND pos=1')
  const stats = db.prepare(
    `SELECT count(DISTINCT m.parent) AS games, count(DISTINCT m.person) AS players,count(DISTINCT h.person) AS hidden FROM podium p JOIN match_players m ON m.id=p.player LEFT JOIN podium_hidden h ON h.person=m.person AND h.until>? WHERE p.stamp>? AND (?='all' OR p.division=?)`,
  )
  const directory = (order: string) =>
    db.prepare(`WITH grouped AS (${summary} WHERE p.stamp>? AND (?='all' OR p.division=?) GROUP BY m.person)
 SELECT g.*,coalesce(m.username,m.name) AS label,c.place,c.tied,${faceFields}
 FROM grouped g JOIN match_players m ON m.id=g.id LEFT JOIN podium p ON p.player=g.id ${faceJoins('g.person')}
 LEFT JOIN podium_cache c ON c.person=g.person AND c.division=?
 ORDER BY c.pos IS NULL,c.pos,${order},g.id LIMIT 30 OFFSET ?`)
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
    const filter = divisionSchema.safeParse(req.query.division ?? 'all')
    if (!index.success || !filter.success) return res.sendStatus(400)
    const division = filter.data
    const rules = config(),
      now = clock(),
      since = Math.max(now - week, rules.cutoff)
    refresh(division, now, since, rules)
    const { games, players, hidden } = stats.get(now, since, division, division)!
    const rows = pages[rules.order]
      .all(now, since, division, division, division, index.data * 30)
      .map((x) => ({
        place: rules.enabled && x.place ? Number(x.place) : undefined,
        tied: rules.enabled && !!x.tied,
        ...face(x),
        private: !!x.private,
        renamed: x.renamed === null ? undefined : String(x.renamed),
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
      division,
      ranked: rules.enabled ? Number(ranked.get(division)?.total ?? 0) : 0,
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
    else if (q.cmd === 'visibility' || q.cmd === 'rename') {
      const row = db
        .prepare(
          'SELECT m.person FROM match_players m JOIN podium p ON p.player=m.id WHERE m.id=? AND p.stamp>?',
        )
        .get(q.id, Math.max(now - week, rules.cutoff))
      if (!row) return res.sendStatus(409)
      if (q.cmd === 'visibility') {
        if (q.hidden) db.prepare('INSERT OR REPLACE INTO podium_hidden VALUES(?,?)').run(row.person, always)
        else db.prepare('DELETE FROM podium_hidden WHERE person=?').run(row.person)
      } else if (q.name)
        db.prepare('INSERT OR REPLACE INTO podium_rename VALUES(?,?,?,?)').run(
          row.person,
          q.name,
          Number(q.photo),
          now,
        )
      else db.prepare('DELETE FROM podium_rename WHERE person=?').run(row.person)
      const { name, tag } = madeUp(String(row.person))
      detail =
        (q.cmd === 'visibility'
          ? q.hidden
            ? 'hide '
            : 'restore '
          : q.name
            ? 'replace name of '
            : 'restore name of ') +
        name +
        ' · ' +
        tag
    } else rules.cutoff = q.cmd === 'reset' ? now : 0
    rules.revision++
    write.run(JSON.stringify(rules))
    audit('Orbit', 'Standings · ' + detail)
    changed()
    res.json({ ok: true })
  })
  // What the leaderboard knows about one person, for the staff page about them.
  const status = db.prepare(`SELECT max(p.player) AS id,sum(p.points) AS points,
    EXISTS(SELECT 1 FROM podium_hidden h WHERE h.person=m.person AND h.until>?) AS hidden,
    EXISTS(SELECT 1 FROM podium_private v WHERE v.person=m.person) AS private,
    (SELECT r.name FROM podium_rename r WHERE r.person=m.person) AS renamed
    FROM podium p JOIN match_players m ON m.id=p.player WHERE m.person=? AND p.stamp>? GROUP BY m.person`)
  function about(person: string): PersonDetail['ranking'] {
    const row = status.get(clock(), person, Math.max(clock() - week, config().cutoff))
    if (!row) return null
    return {
      id: Number(row.id),
      points: Number(row.points),
      hidden: !!row.hidden,
      private: !!row.private,
      renamed: row.renamed === null ? undefined : String(row.renamed),
    }
  }
  return {
    about,
    list,
    clean,
    config,
    sign: plates.sign,
    shown: (uid: string) => plates.shown(who(uid)),
    choose: (uid: string, visible: boolean, plate: Plate) => plates.choose(who(uid), visible, plate),
    capture: (uid: string, portrait?: string) => void plates.capture(who(uid), portrait),
  }
}
