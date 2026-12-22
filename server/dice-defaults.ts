import { playableWeights } from '../shared/odds.ts'
import { createHash, randomUUID } from 'node:crypto'
import type { DatabaseSync } from 'node:sqlite'
import type { ManagedGame, DiceDefault } from '../shared/protocol.ts'

// Domain-separated identifiers. Neither the cookie hash nor the Discord identity
// is an admin API parameter, and profiles never store names or avatar URLs.
export const subject = (uid: string) =>
  createHash('sha256')
    .update('dice-default/' + uid)
    .digest('hex')
export const uniform = (row: number[] | null) => (row?.every((n) => n === row[0]) ? null : row)
export function diceDefaults(db: DatabaseSync, clock: () => number) {
  db.exec(`CREATE TABLE IF NOT EXISTS dice_defaults(
    subject TEXT PRIMARY KEY, id TEXT NOT NULL, weights TEXT NOT NULL,
    expires INTEGER NOT NULL, updated INTEGER NOT NULL)`)
  const valid = ' WHERE expires=0 OR expires>?'
  const read = db.prepare('SELECT * FROM dice_defaults' + valid + ' ORDER BY updated DESC')
  const get = db.prepare('SELECT * FROM dice_defaults WHERE subject=? AND (expires=0 OR expires>?)')
  const remove = db.prepare('DELETE FROM dice_defaults WHERE subject=?')
  const write = db.prepare('INSERT OR REPLACE INTO dice_defaults VALUES(?,?,?,?,?)')
  const sweep = db.prepare('DELETE FROM dice_defaults WHERE expires>0 AND expires<=?')
  const guest = db.prepare('SELECT expires FROM guests WHERE uid=?')
  const decode = (item: Record<string, unknown>): DiceDefault => ({
    subject: String(item.subject),
    id: String(item.id),
    weights: JSON.parse(String(item.weights)),
    expires: Number(item.expires),
    updated: Number(item.updated),
  })
  const clean = () => sweep.run(clock())
  clean()
  for (const row of read.all(clock())) {
    try {
      if (playableWeights(decode(row).weights)) continue
    } catch {
      /* Corrupt profile */
    }
    remove.run(String(row.subject))
  }
  function resolve(uid: string) {
    const now = clock()
    const row = get.get(subject(uid), now) ?? get.get('global', now)
    return row ? uniform(decode(row).weights) : null
  }
  return {
    resolve,
    // The setting for everybody, which is also sent to browsers for games on one device.
    everyone() {
      const row = get.get('global', clock())
      return row ? uniform(decode(row).weights) : null
    },
    clean,
    list: () => read.all(clock()).map(decode),
    forget: (uid: string) => remove.run(subject(uid)),
    // Only act at match creation. Changes never affect an already-rolled die.
    initialize(g: ManagedGame, players: ({ uid: string } | null)[]) {
      const weights = players.map((p, i) => {
        if (!p || !g.order.includes(i)) return null
        return resolve(p.uid)
      })
      if (weights.some(Boolean)) g.controls = { revision: 1, weights, swaps: 0, saved: true }
    },
    save(
      key: string,
      id: string | null,
      weights: number[] | null,
      person?: { uid: string; portrait?: string },
    ) {
      const now = clock()
      if (weights && !playableWeights(weights)) return false
      const previous = get.get(key, now)
      if ((previous?.id ?? null) !== id) return false
      if (!weights) {
        if (!previous) return false
        remove.run(key)
        return true
      }
      let expires = 0
      if (key !== 'global') {
        if (previous) expires = Number(previous.expires)
        else {
          if (!person || subject(person.uid) !== key) return false
          const session = guest.get(person.uid)
          if (!session && !person.portrait) return false
          expires = Number(session?.expires ?? 0)
          if (expires && expires <= now) return false
        }
      }
      write.run(key, randomUUID(), JSON.stringify(weights), expires, now)
      return true
    },
  }
}
