import { chromium } from 'playwright'
import assert from 'node:assert/strict'
import { randomUUID, scryptSync } from 'node:crypto'
import { service } from '../server/service.ts'
const url = 'http://127.0.0.1:17656'
const password = randomUUID()
process.env.ADMIN_HASH = 'test:' + scryptSync(password, 'test', 32).toString('hex')
const game = service(':memory:', url)
game.http.listen(17656, '127.0.0.1')
const browser = await chromium.launch({
  executablePath: process.env.CHROME || '/usr/bin/google-chrome',
  args: ['--no-sandbox', '--enable-unsafe-swiftshader'],
})
try {
  const pages = await Promise.all(
    [0, 1].map(async () => {
      const p = await browser.newPage({ viewport: { width: 390, height: 844 } })
      p.on('pageerror', console.error)
      await p.addInitScript(() => {
        localStorage.settings = JSON.stringify({ flat: true, auto: false, preview: true })
        const startClip = AudioBufferSourceNode.prototype.start
        const clips: number[] = []
        Reflect.set(window, 'clips', clips)
        AudioBufferSourceNode.prototype.start = function (...args) {
          clips.push(this.buffer?.duration ?? 0)
          startClip.apply(this, args)
        }
        const start = OscillatorNode.prototype.start
        Reflect.set(window, 'tones', 0)
        OscillatorNode.prototype.start = function (when) {
          Reflect.set(window, 'tones', Reflect.get(window, 'tones') + 1)
          start.call(this, when)
        }
      })
      return p
    }),
  )
  const [a, b] = pages
  await a.goto(url, { referer: 'https://www.instagram.com/' })
  assert.equal(await a.locator('footer a').first().getAttribute('href'), 'https://github.com/BakulBd/ludo')
  // The cover never writes a practice match, emits gameplay sounds or navigates.
  const replay = a.getByRole('button', { name: 'Replay the dice roll and capture' })
  await replay.waitFor()
  assert.equal(await a.evaluate(() => Reflect.get(window, 'tones')), 0)
  await replay.click()
  await replay.waitFor({ state: 'hidden' })
  assert.equal(a.url(), url + '/')
  await a.getByText('Create Room').click()
  await a.waitForURL('**/r/*')
  await a.getByText('Edit name & avatar').click()
  await a.getByLabel('Nickname', { exact: true }).last().fill('Aria')
  await a.getByLabel('Avatar 5').click()
  await a.getByRole('button', { name: 'Save', exact: true }).click()
  await a.locator('.seat').filter({ hasText: 'Aria' }).waitFor()
  const admin = await browser.newPage({ viewport: { width: 320, height: 568 } })
  admin.setDefaultTimeout(25000)
  admin.on('dialog', (d) => d.accept())
  admin.on('response', async (response) => {
    if (response.status() === 428) {
      await admin.locator('.elevate input').fill(password)
      await admin.locator('.elevate select').selectOption('testing')
      await admin.locator('.elevate button[type=submit]').click()
    }
  })
  await admin.goto(url + '/admin')
  await admin.locator('[name=username]').fill(process.env.ADMIN_USERNAME || 'Bakul')
  await admin.locator('[name=password]').fill(password)
  const action = (name: string) => admin.getByRole('button', { name, exact: true })
  await action('Sign in').click()
  const visit = (section: string) => admin.locator('.adminNav .nav-' + section).click()
  await visit('history')
  await admin.getByLabel('Search match history').fill('Aria')
  await action('Search matches').click()
  await admin.locator('.pastTitle').filter({ hasText: 'Aria' }).click()
  await admin.locator('.pastMember').filter({ hasText: 'Instagram' }).waitFor()
  assert(await admin.locator('.pastPanel').evaluate((el) => el.scrollWidth <= el.clientWidth + 1))
  assert.equal(new URL(admin.url()).pathname, '/admin/history')
  await visit('players')
  await admin.getByLabel('Search online players').fill('Aria')
  await admin.locator('.directoryPlayer').filter({ hasText: 'Aria' }).click()
  await admin.locator('.personHead').getByText('Aria').waitFor()
  await admin.locator('.roomPanel').getByText('Instagram', { exact: true }).waitFor()
  await admin.getByRole('link', { name: 'Open room' }).click()
  await admin.locator('.roomControls').waitFor()
  await action('Clear search').click()
  await action('Mute everyone').click()
  await action('Unmute everyone').click()
  await action('Mute everyone').waitFor()
  await visit('settings')
  await admin.getByLabel('Allow new rooms').uncheck()
  await admin.getByPlaceholder('Home announcement').fill('Testing with friends')
  await admin.route('**/api/admin/policy', (route) => route.abort(), { times: 1 })
  await action('Save changes').click()
  await admin.getByText(/Connection interrupted/).waitFor()
  await action('Save changes').click()
  await admin.getByText('Room creation on hold').waitFor()
  await visit('live')
  await action('Lock lobby').click()
  await action('Unlock lobby').waitFor()
  assert(await admin.evaluate(() => document.documentElement.scrollWidth <= innerWidth))
  await action('Unlock lobby').click()
  await action('Lock lobby').waitFor()
  const sheet = admin.waitForEvent('download')
  await action('Players CSV').click()
  const csv = await (await import('node:fs/promises')).readFile(await (await sheet).path(), 'utf8')
  assert.match(csv, /"Aria"/)
  assert.match(csv, /"Ping ms"/)
  assert.doesNotMatch(csv, /subjects|diceDefaults|uid/)
  await visit('system')
  await admin.locator('.activityLog .log').first().waitFor()
  await admin.locator('.signIn').getByText('This device').waitFor()
  const downloading = admin.waitForEvent('download')
  await action('Export JSON').click()
  const { readFileSync } = await import('node:fs')
  const report = JSON.parse(readFileSync(await (await downloading).path(), 'utf8'))
  assert.equal(report.rooms[0].players[3].name, 'Aria')
  assert.equal(report.policy.accepting, false)
  assert(report.health.measured >= 1)
  assert(report.rooms[0].links[3].ms >= 1)
  assert.equal(report.rooms[0].links[3].platform, 'Web')
  await action('Sign out').click()
  await action('Sign in').waitFor()

  console.log('Admin mobile settings, guest report, lobby lock, activity and logout OK')
  await b.goto(a.url())
  await b.getByRole('button', { name: 'Join Room' }).click()
  await a.getByLabel('Room chat').click()
  await a.getByLabel('Message', { exact: true }).fill('খেলা শুরু হোক ')
  await a.getByLabel('Add emoji').click()
  await a.locator('.chatEmoji').getByText('🎉', { exact: true }).click()
  await a.getByLabel('Send').click()
  await a.keyboard.press('Escape')
  await b.getByLabel('Room chat').click()
  await b.getByText('খেলা শুরু হোক 🎉').waitFor()
  await b.keyboard.press('Escape')
  const viewer = await browser.newPage({
    viewport: { width: 360, height: 740 },
    hasTouch: true,
    isMobile: true,
  })
  viewer.setDefaultTimeout(25000)
  const issues: string[] = []
  viewer.on('pageerror', (error) => issues.push(error.message))
  await viewer.addInitScript(() => {
    localStorage.settings = JSON.stringify({ flat: true, mute: true })
  })
  await viewer.goto(url)
  await viewer.getByRole('button', { name: 'Join Room' }).tap()
  const watchButton = viewer.getByRole('button', { name: 'Watch match', exact: true })
  assert(await watchButton.isDisabled())
  const roomCode = viewer.getByLabel('Room code', { exact: true })
  await roomCode.fill(a.url() + '?watch=1')
  assert.equal(await viewer.locator('#nick,.tabs').count(), 0)
  assert.equal(await viewer.getByRole('button', { name: 'Join Room' }).count(), 0)
  await roomCode.fill(a.url().split('/').pop()!)
  await viewer.locator('#nick').waitFor()
  await viewer.getByRole('button', { name: 'Watch match' }).tap()
  await viewer.locator('.audienceButton.observing').waitFor()
  assert.equal(await viewer.locator('.chatBtn').count(), 0)
  assert(viewer.url().endsWith('?watch=1'))
  await a.locator('.audienceButton b').filter({ hasText: '1' }).waitFor()
  await a.locator('.audienceButton').click()
  await a.getByLabel('Allow spectators').click()
  await viewer.locator('.landing').waitFor()
  await viewer.goto(a.url() + '?watch=1')
  await viewer.getByText('Spectators are disabled in this room').waitFor()
  assert.equal(await viewer.locator('#nick').count(), 0)
  assert.equal(await viewer.getByRole('button', { name: 'Join Room' }).count(), 0)
  await a.getByLabel('Allow spectators').click()
  await a.locator('.inviteSheet input[readonly]').waitFor()
  await watchButton.tap()
  await viewer.locator('.audienceButton.observing').waitFor()
  await a.locator('dialog .close').click()
  await a.getByText(/Start game/).click()
  await viewer.goto(a.url() + '?watch=1')
  await viewer.locator('.match .board').waitFor()
  await viewer.reload()
  await viewer.locator('.match .board').waitFor()
  assert.equal(await viewer.locator('.rollPad:enabled,.chatBtn,.choices button').count(), 0)
  const angle = viewer.locator('.score:not([data-corner="3"]) .watchAngle').first()
  assert.equal(await viewer.locator('.watchAngle').count(), 2)
  await angle.tap()
  const chosen = viewer.locator('.score[data-corner="3"] .watchAngle[aria-pressed="true"]')
  await chosen.waitFor()
  assert.equal(
    await viewer.locator('.score.active').getAttribute('data-corner'),
    await viewer.locator('.turnMarker').getAttribute('data-corner'),
  )
  assert.equal(
    await viewer.locator('.yardLabel[data-corner="3"] bdi').innerText(),
    await viewer.locator('.score[data-corner="3"] .seatName b').innerText(),
  )
  await chosen.tap()
  assert.equal(await viewer.locator('.watchAngle[aria-pressed="true"]').count(), 0)
  const switchView = viewer.getByLabel('Change view')
  await switchView.tap()
  await viewer.locator('.board canvas[data-painted]').waitFor({ timeout: 25000 })
  await angle.tap()
  await chosen.waitFor()
  await switchView.tap()
  await viewer.locator('[data-view="top"]').waitFor()
  await chosen.waitFor()
  await switchView.tap()
  await viewer.locator('.board .flat').waitFor()
  await chosen.tap()
  assert.equal(await viewer.locator('.rollPad:enabled,.chatBtn,.choices button').count(), 0)
  // A spectator's emoji reaches the players and the sender, marked as coming from the audience.
  await viewer.getByLabel('React').tap()
  await viewer.locator('.reactions button').nth(1).tap()
  await Promise.all([a, viewer].map((p) => p.locator('.cheer.audience').getByAltText('🔥').waitFor()))
  await viewer.getByLabel('Stop watching').tap()
  await viewer.getByText('Stay here', { exact: true }).tap()
  for (const [width, height] of [
    [280, 500],
    [320, 568],
    [390, 844],
    [844, 390],
    [768, 1024],
    [1440, 900],
  ]) {
    await viewer.setViewportSize({ width, height })
    await viewer.waitForTimeout(150)
    assert(
      await viewer.evaluate(() => document.documentElement.scrollWidth <= innerWidth + 1),
      'web spectator width ' + width,
    )
    const board = await viewer.locator('.match .board').boundingBox()
    assert(board && board.y >= -1 && board.y + board.height <= height + 1, 'spectator board ' + width)
  }
  console.log('Spectator lobby, host lock, watch URL, live reload and six viewports OK')
  for (let i = 0; i < 60; i++) {
    await Promise.any(pages.map((p) => p.waitForSelector('.rollPad:enabled,.choices button')))
    const p = (await a.locator('.rollPad:enabled,.choices button').count()) ? a : b
    if (await p.locator('.choices button').count()) {
      const other = p === a ? b : a
      const die = await p.locator('.die').getAttribute('aria-label')
      await p.reload()
      await p.waitForSelector('.choices button')
      assert.equal(await p.locator('.die').getAttribute('aria-label'), die)
      await p.getByLabel('Room chat').click()
      await p.getByText('খেলা শুরু হোক 🎉').waitFor()
      await p.keyboard.press('Escape')
      await other.getByLabel('Mute', { exact: true }).click()
      await other.getByLabel('Unmute', { exact: true }).waitFor()
      const before = await other.evaluate(() => Reflect.get(window, 'tones'))
      const quiet = await other.evaluate(() => Reflect.get(window, 'clips').length)
      // The throw with the fewest bounces: three knocks and the chord of a six.
      assert(before >= 7 && quiet >= 9, `roll sound ${before} ${quiet}`)
      const count = await p.evaluate(() => Reflect.get(window, 'clips').length)
      await p.getByLabel('React', { exact: true }).click()
      await p.getByRole('button', { name: 'Send 😂' }).click()
      await other.waitForSelector('.emojiFx')
      await p.waitForSelector('.emojiFx')
      assert.equal(await other.evaluate(() => Reflect.get(window, 'tones')), before, 'muted reception')
      const laughter = await p.evaluate(() => Reflect.get(window, 'clips'))
      assert.equal(laughter.length, count + 1, 'recorded laugh')
      assert(laughter.at(-1) > 0.8 && laughter.at(-1) < 0.91)
      assert.equal(await other.evaluate(() => Reflect.get(window, 'clips').length), quiet)
      assert.equal(await p.locator('.emojiFx').getAttribute('data-corner'), '3')
      assert.equal(await other.locator('.emojiFx').getAttribute('data-corner'), '1')
      await other.locator('.reactToggle').click()
      await other.locator('.reactions button').nth(2).click()
      await p.locator('.emojiFx').nth(1).waitFor()
      assert.equal(await p.evaluate(() => Reflect.get(window, 'clips').length), count + 2)
      await p.waitForTimeout(285)
      await p.screenshot({ path: 'docs/screenshots/reactions.png' })
      await p.locator('.emojiFx').first().waitFor({ state: 'detached' })
      // An emoji that arrives behind a dialog appears when the dialog closes.
      await p.getByRole('button', { name: 'Settings', exact: true }).click()
      await other.locator('.reactToggle').click()
      await other.locator('.reactions button').nth(4).click()
      await other.locator('.emojiFx').waitFor()
      await p.waitForTimeout(400)
      assert.equal(await p.locator('.emojiFx').count(), 0)
      await p.keyboard.press('Escape')
      await p.locator('.emojiFx[data-reaction="4"]').waitFor()
      await p.goBack()
      await p.getByText('Stay here').click()
      assert.equal(await p.locator('.die').getAttribute('aria-label'), die)
      await other.getByLabel('Unmute', { exact: true }).click()
      await p.locator('.choices button').first().click()
      await p.getByText('Move', { exact: true }).click()
      await Promise.all(
        pages.map((t) => t.waitForSelector('.hint:has-text("Bonus"),.hint:has-text("Moved")')),
      )
      const hints = await Promise.all(pages.map((t) => t.locator('.hint').innerText()))
      assert.equal(hints[0], hints[1])
      console.log('Matched after', i, 'rolls', hints)
      break
    }
    assert(await p.locator('.turn.mine').count())
    await p.locator('.rollPad').click()
    await p.waitForTimeout(220)
    assert(i < 59)
  }
  await admin.locator('[name=password]').fill(password)
  await admin.locator('[name=username]').fill(process.env.ADMIN_USERNAME || 'Bakul')
  await action('Sign in').click()
  await visit('live')
  await action('Spectate & chat').click()
  await admin.locator('.watchState[data-state="live"]').waitFor()
  await admin.locator('.watchBoard .turnMarker').waitFor()
  await admin.locator('.roomWatch').getByText('খেলা শুরু হোক 🎉').waitFor()
  await action('2D').click()
  await admin.locator('.watchBoard .flat').waitFor()
  await action('3D').click()
  await admin.locator('.watchBoard canvas[data-painted]').waitFor({ timeout: 25000 })
  await action('2D').click()
  await admin.locator('.watchBoard .flat').waitFor()
  // Staff talk to the table and react on the board, clearly marked as staff.
  await admin.getByLabel('Message as Orbit staff').fill('Have a great match')
  await admin.getByLabel('Send message').click()
  await admin.locator('.reviewList .fromStaff').getByText('Have a great match').waitFor()
  await Promise.all([a, b].map((p) => p.locator('.staffPeek').getByText('Have a great match').waitFor()))
  await admin.getByLabel('Show 🎉 on the board').click()
  await Promise.all([a, b, admin].map((p) => p.locator('.cheer.staff').getByAltText('🎉').waitFor()))
  await action('Pause 60s').click()
  await action('Resume now').waitFor()
  await a.getByText('Match paused', { exact: true }).waitFor()
  await admin
    .locator('.watchTurn')
    .getByText(/Paused/)
    .waitFor()
  await action('Resume now').click()
  await action('Pause 60s').waitFor()
  await admin.getByLabel('Auto refresh').selectOption('0')
  await visit('settings')
  await admin.getByLabel('Future match settings for').selectOption({ index: 1 })
  await admin.getByLabel('Future weight for 4').fill('50')
  assert.equal(await admin.locator('.futureGrid output').nth(3).innerText(), '50%')
  await admin.getByLabel('Future chance for 6 (%)').fill('33')
  await action('Refresh').click()
  assert.deepEqual(await admin.locator('.futureGrid output').allInnerTexts(), [
    ...Array(5).fill('13.4%'),
    '33%',
  ])
  await action('Save default').click()
  await admin.getByText('Saved for future matches', { exact: true }).waitFor()
  assert.equal(await admin.getByLabel('Future weight for 2').inputValue(), '13.4')
  await action('Remove default').click()
  await admin.getByText(/Dice for future matches · 0 saved/).waitFor()
  await visit('live')
  await admin.getByText('Live match controls', { exact: false }).click()
  await admin.getByLabel('Apply to', { exact: true }).selectOption({ index: 1 })
  await admin.getByLabel('Weight for 6', { exact: true }).fill('50')
  assert.equal(await admin.locator('.liveOps .weightGrid output').last().innerText(), '50%')
  await admin.locator('.liveOps').getByRole('button', { name: 'Select face 4' }).click()
  await admin.getByLabel('Chance for 4 slider').fill('47')
  assert.equal(await admin.locator('.liveOps .weightGrid output').nth(3).innerText(), '47%')
  await action('Apply odds').click()
  await admin.getByText(/Custom match · #1/).waitFor()
  assert.equal(await admin.getByLabel('Weight for 6', { exact: true }).inputValue(), '10.6')
  await admin
    .getByText(/Player statistics/)
    .first()
    .click()
  assert.equal(await admin.locator('.playerPicks').count(), 1)
  assert.equal(await admin.locator('.playerPicks button').count(), 2)
  await admin.locator('.playerPicks button').last().click()
  for (const p of pages) {
    assert.equal(await p.locator('.customBadge,.oddsRow,.weightGrid').count(), 0)
    assert.equal(await p.locator('.turnMarker').count(), 1)
    assert.equal(
      await p.locator('.turnMarker').getAttribute('data-corner'),
      await p.locator('.score.active').getAttribute('data-corner'),
    )
  }
  await a.screenshot({ path: 'docs/screenshots/custom.png' })
  for (const width of [320, 390, 844, 1440]) {
    await admin.setViewportSize({ width, height: 900 })
    assert(
      await admin.evaluate(() => document.documentElement.scrollWidth <= innerWidth),
      'admin width ' + width,
    )
    if (width === 844)
      await admin.locator('.liveOps').screenshot({ path: 'docs/screenshots/controls.png', timeout: 25000 })
  }
  await action('Exchange colors').click()
  await admin.getByText(/Custom match · #2/).waitFor()
  await admin.getByLabel('Winner', { exact: true }).selectOption({ index: 1 })
  await action('End and award win').click()
  for (const p of pages) {
    await p.getByRole('button', { name: /Rematch/ }).waitFor()
    assert.equal(await p.getByText(/custom match|by admin|probabilit/i).count(), 0)
  }
  await viewer.locator('.result').waitFor()
  // A spectator may ask for the next match, and nothing else.
  assert.deepEqual(await viewer.locator('.result .gold').allInnerTexts(), ['Join next match'])
  assert.equal(await viewer.locator('.result .chatBtn').count(), 0)
  await viewer.locator('.viewBoard').tap()
  await viewer.locator('.resultsButton').tap()
  await viewer.getByText('Leave room', { exact: true }).tap()
  await viewer.getByText('Go home', { exact: true }).tap()
  await viewer.locator('.landing').waitFor()
  assert.deepEqual(issues, [])
  await a.locator('.result .chatBtn button').click()
  await a.locator('.chat input').fill('Good game!')
  await a.locator('.chat form button').last().click()
  await b.locator('.result .chatBtn button').click()
  await b.locator('.messages .received').getByText('Good game!').waitFor()
  const incoming = admin.locator('.roomWatch article').filter({ hasText: 'Good game!' })
  await incoming.waitFor()
  await visit('chat')
  await admin.getByLabel('Search room messages').fill('Good game')
  await admin.locator('.reviewSearch button').click()
  await admin.locator('.chatArchive article').getByText('Good game!').waitFor()
  await visit('live')
  await incoming.getByLabel('Delete message from').click()
  for (const p of pages) await p.locator('.messages').getByText('Good game!').waitFor({ state: 'detached' })
  await incoming.waitFor({ state: 'detached' })
  await visit('chat')
  await admin.locator('.chatArchive article').first().waitFor()
  assert.equal(await admin.locator('.chatArchive article').getByText('Good game!').count(), 0)
  await visit('overview')
  await admin.locator('.chartPlot').first().waitFor()
  await admin.getByText(/Dice statistics/).click()
  await admin.locator('.overallStats .rollChart').waitFor()
  await visit('live')
  await action('Close viewer').click()
  console.log('Live viewer, room chat, history search and removal on both devices OK')
  console.log('Results chat and sender attribution after a color exchange OK')
  console.log(
    'Home navigation, simultaneous reactions, recorded audio, live odds, color exchange and award OK',
  )
} finally {
  await browser.close()
  await game.close()
}
