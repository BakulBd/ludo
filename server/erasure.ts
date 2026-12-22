import { DatabaseSync } from 'node:sqlite'
import type { Express } from 'express'
import { week } from '../shared/history.ts'
import { subject } from './dice-defaults.ts'
import type { RecordRoom } from './service.ts'

// Kept beside the database, outside snapshots, so restoring an older file
// cannot undo a deletion. Write the opaque receipt first and replay on boot.
export function erasure(
  app: Express,
  db: DatabaseSync,
  clock: () => number,
  hash: (s: string) => string,
  rooms: Map<string, RecordRoom>,
) {
  const file = db.location()
  const journal = new DatabaseSync(file ? file + '.deletions' : ':memory:')
  journal.exec(
    'PRAGMA synchronous=FULL;CREATE TABLE IF NOT EXISTS removed(kind TEXT,k TEXT,stamp INTEGER,PRIMARY KEY(kind,k))',
  )
  const remember = journal.prepare('INSERT OR REPLACE INTO removed VALUES(?,?,?)')
  const pruned = journal.prepare('DELETE FROM removed WHERE stamp<=?')
  const clean = () => pruned.run(clock() - week)
  const blocked = journal.prepare("SELECT 1 FROM removed WHERE kind='message' AND k=?")
  const lookup = journal.prepare('SELECT k,stamp FROM removed WHERE kind=?')
  const eraseMessage = db.prepare('DELETE FROM messages WHERE receipt=?')
  const received = db.prepare('SELECT receipt FROM messages WHERE channel=?')
  const affected = db.prepare(
    'SELECT p.parent,p.sender,p.profile_key,h.code,h.created,h.updated FROM match_players p JOIN match_history h ON h.id=p.parent WHERE p.person=? AND h.created<=? AND p.joined<=?',
  )
  const removeChat = db.prepare('DELETE FROM messages WHERE sender=? AND stamp<=?')
  const removeActions = db.prepare("UPDATE match_actions SET name='—' WHERE parent=?")
  const removeEvents = db.prepare(
    "DELETE FROM activity WHERE code=? AND stamp BETWEEN ? AND ? AND NOT (activity='admin' AND (details LIKE 'owner · %' OR details LIKE 'moderator · %'))",
  )
  const removePlayer = db.prepare('DELETE FROM match_players WHERE parent=? AND person=?')
  const removeGuest = db.prepare('DELETE FROM guests WHERE uid=?')
  const forget = db.prepare('DELETE FROM dice_defaults WHERE subject=? AND updated<=?')
  const removeFace = ['podium_photo', 'podium_private', 'podium_rename'].map((table) =>
    db.prepare(`DELETE FROM ${table} WHERE person=? AND stamp<=?`),
  )
  // A ban outlives an erasure, but no longer says who it was.
  const removeReports = db.prepare('DELETE FROM reports WHERE (person=?1 OR reporter=?1) AND stamp<=?2')
  const unnameBan = db.prepare("UPDATE bans SET name='' WHERE person=? AND created<=?")
  const identity = (uid: string) => hash('history/' + uid)

  function apply(person: string, at: number) {
    for (const row of affected.all(person, at, at)) {
      if (row.profile_key) forget.run(row.profile_key, at)
      removeChat.run(row.sender, at)
      // Names may have changed and seats may have been exchanged. Preserve moves only.
      removeActions.run(row.parent)
      removeEvents.run(row.code, row.created, row.updated)
      removePlayer.run(row.parent, person)
    }
    for (const remove of removeFace) remove.run(person, at)
    removeReports.run(person, at)
    unnameBan.run(person, at)
    for (const { uid } of db.prepare('SELECT uid FROM guests').all()) {
      if (identity(String(uid)) === person) {
        forget.run(subject(String(uid)), at)
        removeGuest.run(uid)
      }
    }
  }
  clean()
  const people = new Map(lookup.all('person').map((row) => [String(row.k), Number(row.stamp)]))
  db.exec('BEGIN IMMEDIATE')
  try {
    for (const row of lookup.all('message')) eraseMessage.run(row.k)
    // Accounts can create new settings later. Never erase a later change.
    const priorDefault = db.prepare('DELETE FROM dice_defaults WHERE subject=? AND updated<=?')
    for (const row of lookup.all('default')) priorDefault.run(row.k, row.stamp)
    if (people.size) {
      // An older backup may still contain a now-closed room with the erased profile.
      for (const row of db.prepare('SELECT code,body FROM rooms').all()) {
        const r: RecordRoom = JSON.parse(String(row.body))
        if (
          r.players.some(
            (p) =>
              p && people.has(identity(p.uid)) && (p.arrival?.joinedAt ?? 0) <= people.get(identity(p.uid))!,
          )
        ) {
          db.prepare('DELETE FROM rooms WHERE code=?').run(row.code)
          if (r.historyId)
            db.prepare("UPDATE match_history SET status='closed',ended=updated WHERE id=? AND ended=0").run(
              r.historyId,
            )
        }
      }
      for (const [person, at] of people) apply(person, at)
    }
    db.exec('COMMIT')
  } catch (e) {
    db.exec('ROLLBACK')
    throw e
  }
  app.post('/api/admin/erase', (req, res) => {
    const id = req.body?.id
    if (!Number.isSafeInteger(id) || id <= 0) return res.sendStatus(400)
    const now = clock()
    const row = db
      .prepare(
        'SELECT p.person FROM match_players p JOIN match_history h ON h.id=p.parent WHERE p.id=? AND h.updated>? AND h.ended>0',
      )
      .get(id, now - week)
    if (!row) return res.sendStatus(404)
    const person = String(row.person)
    for (const r of rooms.values())
      if (r.players.some((p) => p && identity(p.uid) === person)) return res.sendStatus(409)
    for (const profile of db
      .prepare('SELECT DISTINCT profile_key FROM match_players WHERE person=? AND profile_key IS NOT NULL')
      .all(person))
      remember.run('default', profile.profile_key, now)
    remember.run('person', person, now)
    db.exec('BEGIN IMMEDIATE')
    try {
      apply(person, now)
      db.prepare('DELETE FROM podium_hidden WHERE person=?').run(person)
      db.exec('COMMIT')
    } catch (e) {
      db.exec('ROLLBACK')
      throw e
    }
    res.json({ ok: true })
  })
  return {
    clean,
    close: () => journal.close(),
    blocked: (key: string) => !!blocked.get(key),
    message: (key: string) => remember.run('message', key, clock()),
    clear(channel: string) {
      journal.exec('BEGIN IMMEDIATE')
      try {
        for (const row of received.all(channel))
          if (row.receipt) remember.run('message', row.receipt, clock())
        journal.exec('COMMIT')
      } catch (e) {
        journal.exec('ROLLBACK')
        throw e
      }
      db.prepare('DELETE FROM messages WHERE channel=?').run(channel)
    },
  }
}
