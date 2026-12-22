import type { Express } from 'express'
import { createHash, randomBytes } from 'node:crypto'
import type { DatabaseSync } from 'node:sqlite'

// What a leaderboard row may show besides its score. A person has one name on all
// their scores: the last one they used. A Discord picture path contains the account
// ID, so only a copy of the picture is kept, under a random address.
const day = 86400000
const digest = (s: string) => createHash('sha256').update(s).digest('hex')
export type Plate = { name?: string; avatar?: number }
export function nameplates(
  app: Express,
  db: DatabaseSync,
  clock: () => number,
  picture: (path: string) => Promise<Buffer | undefined>,
  allow: (key: string, n: number) => boolean,
  changed: () => void,
) {
  const columns = db.prepare('PRAGMA table_info(podium)').all()
  for (const [name, type] of [
    ['name', 'TEXT'],
    ['face', 'INTEGER'],
  ])
    if (!columns.some((c) => c.name === name)) db.exec(`ALTER TABLE podium ADD COLUMN ${name} ${type}`)
  db.exec(`CREATE TABLE IF NOT EXISTS podium_photo(
  person TEXT PRIMARY KEY, id TEXT NOT NULL UNIQUE, source TEXT NOT NULL, body BLOB NOT NULL, stamp INTEGER NOT NULL);
 CREATE TABLE IF NOT EXISTS podium_private(person TEXT PRIMARY KEY, stamp INTEGER NOT NULL);
 CREATE TABLE IF NOT EXISTS podium_rename(
  person TEXT PRIMARY KEY, name TEXT NOT NULL, photo INTEGER NOT NULL, stamp INTEGER NOT NULL);`)
  const named = `SELECT 1 FROM match_players m JOIN podium p ON p.player=m.id
    WHERE m.person=podium_photo.person AND p.name IS NOT NULL`
  const prune = db.prepare(`DELETE FROM podium_photo WHERE NOT EXISTS (${named})`)
  // An opaque choice nobody has used for over a year belongs to no one we can reach.
  const forget = db.prepare('DELETE FROM podium_private WHERE stamp<=?')
  const isPrivate = db.prepare('SELECT 1 FROM podium_private WHERE person=?')
  const hide = db.prepare('INSERT OR REPLACE INTO podium_private VALUES(?,?)')
  const show = db.prepare('DELETE FROM podium_private WHERE person=?')
  const wants = db.prepare(`SELECT 1 FROM match_players m JOIN podium p ON p.player=m.id
    WHERE m.person=? AND p.name IS NOT NULL LIMIT 1`)
  const relabel = db.prepare(
    'UPDATE podium SET name=?,face=? WHERE player IN (SELECT id FROM match_players WHERE person=?)',
  )
  const rename = db.prepare(
    'UPDATE podium SET name=? WHERE player IN (SELECT id FROM match_players WHERE person=?) AND name IS NOT ?',
  )
  const scored = db.prepare(
    'SELECT m.person,m.seat FROM match_players m JOIN podium p ON p.player=m.id WHERE m.parent=?',
  )
  // Scores from before names were shown get the saved username or nickname, and
  // older scores of one person take over their newest name.
  function settle() {
    const rows = db
      .prepare(
        `SELECT m.person,p.name,p.face,coalesce(m.username,m.name) AS used,json_extract(m.profile,'$.avatar') AS avatar
    FROM podium p JOIN match_players m ON m.id=p.player
    WHERE m.person NOT IN (SELECT person FROM podium_private) ORDER BY m.person,p.name IS NULL,p.player DESC`,
      )
      .all()
    let person: unknown, name: string, face: number | null
    for (const row of rows) {
      if (row.person !== person) {
        person = row.person
        name = String(row.name ?? row.used)
        face = row.name === null ? ((row.avatar ?? null) as number | null) : (row.face as number | null)
      }
      if (row.name !== name! || row.face !== face!) relabel.run(name!, face!, String(person))
    }
  }
  settle()
  const stored = db.prepare('SELECT id,source FROM podium_photo WHERE person=?')
  const discard = db.prepare('DELETE FROM podium_photo WHERE person=?')
  const keep = db.prepare('INSERT OR REPLACE INTO podium_photo VALUES(?,?,?,?,?)')
  const serve = db.prepare('SELECT body FROM podium_photo WHERE id=?')
  const loading = new Set<string>()
  const later = new Map<string, number>()

  async function capture(person: string, path?: string) {
    if (!path || !db.isOpen || loading.has(person) || (later.get(person) ?? 0) > clock()) return
    const old = stored.get(person)
    if (old && old.source === digest(old.id + path)) return
    if (!wants.get(person)) return
    loading.add(person)
    try {
      const body = await picture(path)
      if (!body) throw Error('unavailable')
      // The player may have chosen to hide, or was erased, while it loaded.
      if (!db.isOpen || !wants.get(person)) return
      const id = randomBytes(32).toString('hex')
      keep.run(person, id, digest(id + path), body, clock())
      changed()
    } catch {
      later.set(person, clock() + 300000)
    } finally {
      loading.delete(person)
    }
  }
  app.get('/portraits/:id', (req, res) => {
    const row = allow('portrait:' + req.ip, 300) ? serve.get(req.params.id) : undefined
    if (!row) return res.sendStatus(404)
    res
      .set({ 'Cache-Control': 'private, max-age=3600', 'Content-Type': 'image/png' })
      .send(Buffer.from(row.body as Uint8Array))
  })
  return {
    capture,
    shown: (person: string) => !isPrivate.get(person),
    clean() {
      prune.run()
      forget.run(clock() - 400 * day)
      for (const [person, until] of later) if (until <= clock()) later.delete(person)
    },
    // A Discord player opened the game. Their name there may be a new one.
    greet(person: string, name: string, portrait: string) {
      if (isPrivate.get(person)) return
      if (rename.run(name, person, name).changes) changed()
      void capture(person, portrait)
    },
    // Runs in the transaction that saves the scores. Pictures follow after it.
    sign(match: number, plate: (seat: number) => Plate & { portrait?: string }) {
      for (const row of scored.all(match)) {
        const person = String(row.person)
        if (isPrivate.get(person)) {
          hide.run(person, clock())
          continue
        }
        const { name, avatar, portrait } = plate(Number(row.seat))
        relabel.run(name ?? null, avatar ?? null, person)
        if (name && portrait) setImmediate(() => void capture(person, portrait))
      }
    },
    choose(person: string, visible: boolean, plate: Plate) {
      db.exec('BEGIN IMMEDIATE')
      try {
        if (visible) show.run(person)
        else {
          hide.run(person, clock())
          discard.run(person)
        }
        relabel.run(
          (visible && plate.name) || null,
          visible && plate.name ? (plate.avatar ?? null) : null,
          person,
        )
        db.exec('COMMIT')
      } catch (error) {
        db.exec('ROLLBACK')
        throw error
      }
      changed()
    },
  }
}
