import { colors } from '../../shared/game.ts'
import { chance, totalWeight } from '../../shared/odds.ts'
import type { AdminRoom } from '../../shared/protocol.ts'

// Quoting alone is insufficient when a spreadsheet treats a guest name as a formula.
function cell(input: unknown) {
  const value = String(input ?? '')
  const safe = /^\s*[=+@\-＝＋＠－]/u.test(value) ? "'" + value : value
  return '"' + safe.replaceAll('"', '""') + '"'
}

export function playerCsv(rooms: AdminRoom[]) {
  const rows: unknown[][] = [
    [
      'Room',
      'Mode',
      'Phase',
      'Name',
      'Color',
      'Online',
      'Platform',
      'Source',
      'Attribution',
      'Entry',
      'Joined UTC',
      'Discord username',
      'Discord channel (SDK)',
      'Discord channel ID',
      'Connections',
      'Ping ms',
      'Average ms',
      'Jitter ms',
      'Timeouts',
      'Rolls',
      '1',
      '2',
      '3',
      '4',
      '5',
      '6',
      'Current chance of 6',
      'Observed 6',
      'Auto rolls',
      'No move',
      'Moves',
      'Bonus',
      'Captures',
      'Home',
    ],
  ]
  for (const room of rooms) {
    room.players.forEach((player, i) => {
      if (!player) return
      const link = room.links[i]
      const visit = room.arrivals?.[i]
      const stats = room.stats?.[i]
      const rolls = stats && totalWeight(stats.faces)
      const weights = room.game?.controls?.weights[i] ?? [1, 1, 1, 1, 1, 1]
      rows.push([
        room.code,
        room.mode,
        room.game?.phase ?? 'lobby',
        player.name,
        colors[i],
        player.online,
        link?.platform,
        visit?.source,
        visit?.method,
        visit?.entry,
        visit && new Date(visit.joinedAt).toISOString(),
        link?.discord?.username,
        link?.discord?.channelName,
        link?.discord?.channelId ? '#' + link.discord.channelId : '',
        link?.sessions,
        link?.ms,
        link?.average,
        link?.jitter,
        link?.timeouts,
        rolls,
        ...(stats?.faces ?? Array(6).fill('')),
        room.game ? chance(weights[5], weights) : '',
        stats && rolls ? chance(stats.faces[5], stats.faces) : '',
        stats?.autoRolls,
        stats?.blocked,
        stats?.moves,
        stats?.bonus,
        stats?.captures,
        stats?.homes,
      ])
    })
  }
  return '\ufeff' + rows.map((row) => row.map(cell).join(',')).join('\r\n')
}
