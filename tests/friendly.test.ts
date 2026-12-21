import { DatabaseSync } from 'node:sqlite'
import { strict as assert } from 'node:assert'
import test from 'node:test'
import { friendlyScores } from '../server/friendly.ts'
import { defaults, start, type Game } from '../shared/game.ts'
import { week } from '../shared/history.ts'

const now = 2 * week
function result(mode: Game['mode'] = 'classic') {
  const g = start('example', mode, defaults, [0, 1, 2, 3], 3, now - 10000)
  g.winner = 3
  g.phase = 'finished'
  g.ended = now - 1
  g.ranks = mode === 'classic' ? [3, 1, 2, 0] : []
  for (const c of mode === 'teams' ? [3, 1] : g.ranks.slice(0, 3)) g.pawns[c].fill(56)
  g.captures = [0, 1, 2, 3]
  return g
}
function fixture() {
  const db = new DatabaseSync(':memory:')
  db.exec(`create table configuration(key text primary key,value text);
 create table match_players(id integer primary key,parent,seat,profile,departed);
 create table match_history(id integer primary key,status,awarded,detail,updated,ended,mode,winner);
 create table podium(player integer primary key,stamp,division,points,wins,captures);`)
  const profile = (left = false, autoRolls = 1) =>
    JSON.stringify({ left, stats: { faces: [1, 1, 0, 0, 0, 0], autoRolls } })
  function archive(id: number, game = result(), extra = {}) {
    db.prepare("insert into match_history values (?,'finished',0,?,?,?,?,?)").run(
      id,
      JSON.stringify({ game, ...extra }),
      now,
      game.ended,
      game.mode,
      game.winner,
    )
    for (const seat of game.order)
      db.prepare('insert into match_players values (?,?,?,?,null)').run(id * 10 + seat, id, seat, profile())
    // Old lobby visitor at the winning seat must be ignored.
    db.prepare('insert into match_players values (?,?,?,?,?)').run(id * 10 + 4, id, 3, profile(), now - 20000)
  }
  const migrate = (enabled = true) =>
    friendlyScores(
      db,
      () => now,
      () => enabled,
    )
  const scores = () =>
    db
      .prepare('select player,stamp,division,points,wins,captures from podium order by player')
      .all()
      .map((row) => Object.values(row))
  return { db, archive, migrate, scores, profile }
}

test('friendly recovery credits final players only, including a winner who left, exactly once at original finish time', (t) => {
  const { db, archive, migrate, profile, scores } = fixture()
  t.after(() => db.close())
  archive(1)
  db.prepare('update match_players set profile=? where id=13').run(profile(true))
  archive(2, result('teams'))
  const save = migrate()
  const expected = [
    [10, now - 1, 'classic', 0, 0, 0],
    [11, now - 1, 'classic', 2, 0, 1],
    [12, now - 1, 'classic', 1, 0, 2],
    [13, now - 1, 'classic', 3, 1, 3],
    [20, now - 1, 'teams', 0, 0, 0],
    [21, now - 1, 'teams', 3, 1, 1],
    [22, now - 1, 'teams', 0, 0, 2],
    [23, now - 1, 'teams', 3, 1, 3],
  ]
  assert.deepEqual(scores(), expected)
  save(1, result())
  assert.deepEqual(scores(), expected)
  db.exec('delete from podium where player=13')
  migrate()
  assert.deepEqual(
    scores(),
    expected.filter((r) => r[0] !== 13),
  )
})
test('invalid, expired, partial, awarded and automated results do not enter the friendly leaderboard', (t) => {
  const { db, archive, migrate, profile, scores } = fixture()
  t.after(() => db.close())
  for (let id = 1; id <= 7; id++) archive(id)
  db.exec(`update match_history set awarded=1 where id=1;
 update match_history set status='closed' where id=2;
 update match_history set detail='bad' where id=3;
 update match_history set winner=1 where id=4;
 delete from match_players where id=52;`)
  db.prepare('update match_players set profile=? where id=61').run(profile(false, 2))
  db.prepare('update match_players set profile=? where id=70').run(profile(true))
  archive(8, result(), { qa: true })
  archive(9, result(), { partial: true })
  archive(10, { ...result(), started: now - week - 100, ended: now - week })
  archive(11, { ...result(), ranks: [3, 1, 2, 2] })
  archive(12, { ...result(), ranks: [3, 1, 0, 2] })
  archive(13, { ...result(), ranks: [3, 1] })
  archive(14, { ...result(), ended: now + 1 })
  archive(15, { ...result(), started: now })
  const team = result('teams')
  team.pawns[1][0] = 55
  archive(16, team)
  migrate()
  assert.deepEqual(scores(), [])
})
test('a paused or previously configured leaderboard cannot be rebuilt on a future restart', (t) => {
  const { db, archive, migrate, scores } = fixture()
  t.after(() => db.close())
  archive(1)
  migrate(false)
  migrate()
  assert.deepEqual(scores(), [])
})

test('two pieces rank in Sprint individually and Teams for 2v2, never in both', (t) => {
  const { db, archive, migrate, scores } = fixture()
  t.after(() => db.close())
  for (const [id, mode] of [
    [1, 'classic'],
    [2, 'teams'],
  ] as const) {
    const g = result(mode)
    g.rules = { ...g.rules, sprint: true }
    g.pawns = g.pawns.map((p) => p.slice(0, 2))
    archive(id, g)
  }
  migrate()
  assert.deepEqual(
    scores().map((x) => x[2]),
    ['sprint', 'sprint', 'sprint', 'sprint', 'teams', 'teams', 'teams', 'teams'],
  )
})
