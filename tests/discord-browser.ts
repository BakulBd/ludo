import assert from 'node:assert/strict'
import { join } from 'node:path'
import { activityOrigin, applicationId } from '../shared/discord.ts'
import { client, origin } from './client.ts'
import { close, count, errors, launch, url } from './discord-window.ts'

try {
  const host = await launch('101', true, true)
  await host.frame.getByText(/authorization was cancelled/i).waitFor()
  await host.page.bringToFront()
  await host.page.waitForTimeout(300)
  assert.equal((await host.calls()).filter((c) => c.cmd === 'AUTHORIZE').length, 1)
  await host.frame.locator('.policies a').first().click()
  await host.page.waitForFunction(() =>
    Reflect.get(window, 'calls').some(
      (c: { cmd: string; args: { url: string } }) =>
        c.cmd === 'OPEN_EXTERNAL_LINK' && c.args.url === 'https://ludo.cloudclone.io/privacy',
    ),
  )
  await host.frame.getByRole('button', { name: 'Try again', exact: true }).click()
  const code = await host.lobby()
  const initial = await host.waitPresence('Waiting for players', 1)
  assert.equal(initial.state, 'Classic · 3 seats open')
  assert(!JSON.stringify(initial).includes(code))
  assert(initial.timestamps.start > Math.floor(Date.now() / 1000) - 120)
  await host.frame.locator('.discordInvite').click()
  await host.page.waitForFunction(() =>
    Reflect.get(window, 'calls').some((c: { cmd: string }) => c.cmd === 'OPEN_INVITE_DIALOG'),
  )
  const inspect = async (width: number, height: number, mode: string) => {
    await host.page.setViewportSize({ width, height })
    const wide = width > height * 1.45
    await host.frame.locator('body').evaluate(
      (_, { wide, width, height }) => {
        const style = document.documentElement.style
        style.setProperty('--discord-safe-area-inset-left', wide ? (width === 667 ? '24px' : '42px') : '0px')
        style.setProperty('--discord-safe-area-inset-right', wide ? (width === 667 ? '42px' : '24px') : '0px')
        style.setProperty('--discord-safe-area-inset-top', height > 760 ? '48px' : '16px')
        style.setProperty('--discord-safe-area-inset-bottom', height > 760 ? '32px' : '12px')
      },
      { wide, width, height },
    )
    await host.page.waitForTimeout(230)
    const issues = await host.frame.locator('body').evaluate((body) => {
      const fail: string[] = []
      if (body.scrollWidth > innerWidth + 1) fail.push('overflow ' + body.scrollWidth)
      const inset = (s: string) => parseFloat(getComputedStyle(body).getPropertyValue('--inset-' + s)) || 0
      for (const el of document.querySelectorAll<HTMLElement>(
        'header button,.activityActions button,.lobby .foot > .gold,.rollPad .die,.controls .reactToggle,.controls .chatBtn button',
      )) {
        // Tiny windows leave out view, fullscreen and sound, which are also in Settings.
        if (
          el.matches('.playing .tools .icon:not(:last-child), .playing .audienceButton') &&
          !el.offsetParent
        )
          continue
        const b = el.getBoundingClientRect()
        const hit = document.elementFromPoint(b.x + b.width / 2, b.y + b.height / 2)
        if (
          !b.width ||
          b.x < inset('left') - 1 ||
          b.right > innerWidth - inset('right') + 1 ||
          b.top < inset('top') - 1 ||
          b.bottom > innerHeight - inset('bottom') + 1 ||
          // A tap on the die belongs to the button around it.
          (!(el.closest('button') ?? el).contains(hit) && !el.matches(':disabled'))
        ) {
          fail.push(
            [
              el.className,
              Math.round(b.x),
              Math.round(b.y),
              Math.round(b.right),
              Math.round(b.bottom),
              hit?.tagName,
            ].join('/'),
          )
        }
      }
      return fail
    })
    if (process.env.UI_OUT)
      await host.page.screenshot({
        path: join(process.env.UI_OUT, mode + '-' + width + 'x' + height + '.png'),
      })
    assert.deepEqual(issues, [], JSON.stringify({ mode, width, height, issues }))
  }
  for (const [w, h] of [
    [163, 473],
    [180, 550],
    [240, 420],
    [280, 500],
    [320, 568],
    [360, 640],
    [844, 390],
    [667, 375],
    [568, 320],
    [528, 527],
    [480, 320],
    [340, 335],
    [390, 844],
    [768, 1024],
  ])
    await inspect(w, h, 'lobby')
  await host.frame.locator('.leagueLink').tap()
  await host.frame.locator('.leagueEmpty').waitFor()
  await host.frame.locator('.divisions button').nth(2).tap()
  await host.frame.locator('.leagueEmpty').waitFor()
  assert.match(await host.frame.locator('.modeTip').innerText(), /2 pieces each/)
  assert.match(await host.frame.locator('.leagueEmpty').innerText(), /choose Sprint/)
  await host.frame.locator('.divisions button').last().tap()
  await host.frame.locator('.leagueEmpty').waitFor()
  await host.frame.locator('dialog .close').tap()
  await inspect(163, 473, 'lobby')
  await inspect(340, 335, 'lobby')
  await inspect(320, 568, 'lobby')
  await host.frame.locator('.compactRules').tap()
  await host.frame.locator('dialog summary').last().tap()
  await host.frame.locator('dialog input[type=checkbox]').first().waitFor()
  await host.frame.locator('dialog .close').tap()
  await inspect(390, 844, 'lobby')
  await host.frame.locator('body').evaluate(() =>
    Object.defineProperty(navigator, 'clipboard', {
      configurable: true,
      value: { writeText: () => Promise.reject(Error('Denied')) },
    }),
  )
  await host.frame.locator('.invite').getByRole('button', { name: 'Share', exact: true }).click()
  const link = host.frame.locator('.inviteLink input')
  assert.equal(await link.inputValue(), origin + '/r/' + code)
  await host.frame.locator('.copyValue').click()
  assert(
    await link.evaluate(
      (el: HTMLInputElement) => el.selectionEnd === el.value.length && el.selectionStart === 0,
    ),
  )
  await host.frame.locator('body').evaluate(() =>
    Object.defineProperty(navigator, 'clipboard', {
      configurable: true,
      value: { writeText: async (text: string) => Reflect.set(window, 'copied', text) },
    }),
  )
  await host.frame.locator('.copyValue').click()
  await host.frame.getByText('Copied!', { exact: true }).first().waitFor()
  assert.equal(await link.evaluate(() => Reflect.get(window, 'copied')), origin + '/r/' + code)
  await host.frame.locator('dialog .close').tap()
  const visitor = await launch('105', true)
  assert.equal(await visitor.lobby(), code)
  const guest = await client(url)
  const target = (await guest.cmd('create', { name: 'Browser guest' })).state!
  await visitor.page.setViewportSize({ width: 163, height: 473 })
  await visitor.frame.locator('.joinByCode').tap()
  const input = visitor.frame.locator('#externalRoom')
  await input.fill(code)
  if (process.env.UI_OUT) await visitor.page.screenshot({ path: join(process.env.UI_OUT, 'small-join.png') })
  const field = await input.boundingBox()
  assert(field && field.x >= 0 && field.x + field.width <= 163)
  await visitor.page.setViewportSize({ width: 320, height: 568 })
  assert(await visitor.frame.locator('form.roomCode > div button').isDisabled())
  const joinButton = visitor.frame.locator('form.roomCode > div button')
  await visitor.page.waitForFunction(() => document.querySelector('iframe')!.clientWidth === 320)
  await input.fill('AAAAAA')
  await visitor.frame.locator('form.roomCode .watchChoice:enabled').waitFor()
  await joinButton.tap()
  await visitor.frame
    .locator('form.roomCode')
    .getByText(/expired/)
    .waitFor()
  await visitor.page.setViewportSize({ width: 320, height: 277 })
  await visitor.page.waitForTimeout(300)
  if (process.env.UI_OUT) await visitor.page.screenshot({ path: join(process.env.UI_OUT, 'room-code.png') })
  await input.fill(origin + '/r/' + target.code.toLowerCase() + '?share=yes')
  await visitor.frame.locator('form.roomCode > div button').click()
  await visitor.frame.locator('dialog').waitFor({ state: 'hidden' })
  assert.equal(await visitor.lobby(), target.code)
  assert(!JSON.stringify(await visitor.calls()).includes(target.code))
  const saved = await visitor.frame
    .locator('body')
    .evaluate(() => JSON.stringify([localStorage, sessionStorage]))
  assert(!saved.includes(target.code) && !saved.includes('fixture-'))
  // A ticket expires while playing in an external room and the existing
  // Discord SDK refuses renewal. The same tab must recover the same seat.
  await visitor.page.evaluate(() => Reflect.set(window, 'refuseRenewal', true))
  await visitor.frame.locator('body').evaluate(() => Reflect.get(window, 'expireTicket')())
  await visitor.page.waitForFunction(
    () => Reflect.get(window, 'calls').filter((c: { cmd: string }) => c.cmd === 'AUTHENTICATE').length === 2,
  )
  assert.equal(await visitor.lobby(), target.code)
  assert.equal((await visitor.calls()).filter((c) => c.cmd === 'AUTHORIZE').length, 3)
  await visitor.page.reload()
  assert.equal(await visitor.lobby(), target.code)
  await visitor.frame.locator('.goHome').tap()
  await visitor.frame.getByText('Go home', { exact: true }).tap()
  for (const [width, height] of [
    [163, 473],
    [320, 277],
    [320, 568],
    [568, 320],
    [1488, 744],
    [390, 844],
  ]) {
    await visitor.page.setViewportSize({ width, height })
    await visitor.page.waitForTimeout(180)
    const field = await input.boundingBox()
    assert(
      field && field.x >= 0 && field.y >= 0 && field.y + field.height <= height - 12,
      JSON.stringify({ width, height, field }),
    )
    if (process.env.UI_OUT)
      await visitor.page.screenshot({
        path: join(process.env.UI_OUT, 'away-' + width + 'x' + height + '.png'),
      })
    for (const selector of [
      '.newTable',
      '.returnActivity',
      '.roomCode button[type=submit], .roomCode > div button',
    ]) {
      const box = await visitor.frame.locator(selector).first().boundingBox()
      assert(
        box && box.x >= 0 && box.y >= 0 && box.x + box.width <= width + 1 && box.y + box.height <= height + 1,
        JSON.stringify({ selector, width, height, box }),
      )
    }
  }
  await visitor.frame.getByRole('button', { name: 'Play new game' }).tap()
  const fresh = await visitor.lobby()
  assert.notEqual(fresh, code)
  assert.notEqual(fresh, target.code)
  assert(await visitor.frame.locator('.tabs button').first().isEnabled())
  await visitor.frame.getByRole('button', { name: 'Share room', exact: true }).tap()
  assert.equal(await visitor.frame.locator('input[readonly]').inputValue(), origin + '/r/' + fresh)
  assert(!(await visitor.calls()).some((c) => c.cmd === 'OPEN_INVITE_DIALOG'))
  if (process.env.UI_OUT) await visitor.page.screenshot({ path: join(process.env.UI_OUT, 'new-share.png') })
  await visitor.page.reload()
  assert.equal(await visitor.lobby(), fresh)
  assert(!JSON.stringify(await visitor.calls()).includes(fresh))
  const invited = await client(url)
  assert((await invited.cmd('join', { code: fresh, name: 'Guest' })).state)
  await visitor.frame.getByText(/start game/i).click()
  await visitor.frame.locator('.boardDock').waitFor()
  await visitor.frame.locator('.goHome').tap()
  await visitor.frame.getByText('Go home', { exact: true }).tap()
  assert.equal(await input.inputValue(), fresh)
  await visitor.frame.locator('.resumeActivity').waitFor()
  if (process.env.UI_OUT) {
    await visitor.page.waitForTimeout(400)
    await visitor.page.screenshot({ path: join(process.env.UI_OUT, 'resume-match.png') })
  }
  await visitor.frame.locator('form.roomCode > div button').tap()
  await visitor.frame.locator('.boardDock').waitFor()
  await visitor.frame.locator('.goHome').tap()
  await visitor.frame.getByText('Go home', { exact: true }).tap()
  await visitor.frame.getByText('Return to Activity').tap()
  assert.equal(await visitor.lobby(), code)
  // A fresh Discord view without the old sessionStorage hint can still recover a private game.
  await visitor.page.reload()
  assert.equal(await visitor.lobby(), code)
  await visitor.frame.locator('.resumeActivity').tap()
  await visitor.frame.locator('.boardDock').waitFor()
  assert.equal(await visitor.frame.locator('.score:has(em)').getAttribute('data-corner'), '3')
  assert.equal(
    await visitor.frame.locator('.yardLabel[data-corner="3"] bdi').innerText(),
    await visitor.frame.locator('.score:has(em) .seatName b').innerText(),
  )
  await visitor.frame.locator('.goHome').tap()
  await visitor.frame.getByText('Go home', { exact: true }).tap()
  await visitor.frame.locator('.resumeActivity').tap()
  await visitor.frame.locator('.boardDock').waitFor()
  await visitor.frame.locator('.goHome').tap()
  await visitor.frame.getByText('Go home', { exact: true }).tap()
  await visitor.frame.getByText('Return to Activity').tap()
  assert.equal(await visitor.lobby(), code)
  invited.s.disconnect()
  console.log(
    'New Discord table, private invitation, reload, play, leave, rejoin and return to original table passed',
  )
  await visitor.frame.locator('.goHome').tap()
  await visitor.frame.getByText('Go home', { exact: true }).tap()
  await visitor.frame.getByText('Return to Activity').waitFor()
  await visitor.page.close()
  guest.s.disconnect()
  const second = await launch('102', false, false, false)
  assert.equal(await second.lobby(), code)
  await second.waitPresence('Waiting for players', 2)
  await second.frame.locator('.discordInvite').click()
  assert.equal(await second.frame.locator('input[readonly]').inputValue(), origin + '/r/' + code)
  await host.page.bringToFront()
  await host.waitPresence('Waiting for players', 2)
  await host.shot('lobby')
  const web = await client(url)
  assert((await web.cmd('join', { code, name: 'Web guest' })).state)
  const last = await launch('103')
  assert.equal(await last.lobby(), code)
  assert.match((await host.waitPresence('Waiting for players', 4)).state, /Full table/)
  assert(await host.frame.locator('.discordInvite').isDisabled())
  const late = await launch('104')
  await late.frame.getByText(/room is full|room full/i).waitFor()
  assert(await late.frame.locator('.newTable').isEnabled())
  await host.page.bringToFront()
  await host.frame.locator('.tabs button').nth(1).click()
  await host.frame.getByText(/start game/i).click()
  const presence = await host.waitPresence('Match in progress', 4)
  assert.match(presence.state, /Teams · 2v2 · Watch live/)
  assert.equal(presence.timestamps.start, initial.timestamps.start)
  assert(!JSON.stringify(presence).includes(code))
  await late.frame.getByRole('button', { name: 'Try again', exact: true }).click()
  await late.frame.getByText(/already started/i).waitFor()
  await late.page.setViewportSize({ width: 320, height: 568 })
  await late.frame.getByRole('button', { name: 'Watch match', exact: true }).click()
  await late.frame.locator('.boardDock').waitFor()
  await late.frame.locator('.audienceButton.observing').waitFor()
  await late.page.waitForFunction(() =>
    Reflect.get(window, 'calls').some(
      (c: { cmd: string; args: { activity?: { details: string } } }) =>
        c.cmd === 'SET_ACTIVITY' && c.args.activity?.details === 'Watching a match',
    ),
  )
  const viewing = (await late.calls()).filter((c) => c.cmd === 'SET_ACTIVITY').at(-1)!.args.activity!
  assert(!viewing.party && !JSON.stringify(viewing).includes(code))
  assert.match(viewing.state, /Spectating/)
  assert.equal(await late.frame.locator('.chatBtn,.rollPad:enabled').count(), 0)
  await host.frame.locator('.audienceButton b').filter({ hasText: '1' }).waitFor()
  assert.equal(await late.frame.locator('.watchAngle').count(), 4)
  await late.frame.locator('.score.active .watchAngle').click()
  await late.frame.locator('.score[data-corner="3"] .watchAngle[aria-pressed="true"]').waitFor()
  assert.equal(
    await late.frame.locator('.yardLabel[data-corner="3"] bdi').innerText(),
    await late.frame.locator('.score[data-corner="3"] .seatName b').innerText(),
  )
  assert.equal(await late.frame.locator('.rollPad:enabled,.choices button').count(), 0)
  if (process.env.UI_OUT)
    await late.page.screenshot({ path: join(process.env.UI_OUT, 'spectator-angle.png') })
  await late.frame.locator('.audienceButton').click()
  assert.equal(await late.frame.locator('.inviteLink input').inputValue(), origin + '/r/' + code + '?watch=1')
  for (const [width, height] of [
    [163, 473],
    [320, 277],
    [390, 844],
    [844, 390],
  ]) {
    await late.page.setViewportSize({ width, height })
    await late.frame.locator('body').evaluate(async () => {
      for (let n = 0; n < 3; n++) await new Promise(requestAnimationFrame)
    })
    await late.page.waitForTimeout(220)
    assert(
      await late.frame.locator('dialog section').evaluate((el) => el.scrollWidth <= el.clientWidth + 1),
      'spectator share overflow ' + width,
    )
    if (process.env.UI_OUT)
      await late.page.screenshot({ path: join(process.env.UI_OUT, 'viewer-share-' + width + '.png') })
  }
  await late.frame.locator('.close').click()
  await late.page.reload()
  await late.frame.locator('.audienceButton.observing').waitFor()
  await late.page.waitForFunction(() =>
    Reflect.get(window, 'calls').some(
      (c: { cmd: string; args: { activity?: { details: string } } }) =>
        c.cmd === 'SET_ACTIVITY' && c.args.activity?.details === 'Watching a match',
    ),
  )
  const renewedViewing = (await late.calls()).filter((c) => c.cmd === 'SET_ACTIVITY').at(-1)!.args.activity!
  assert(!renewedViewing.party && !JSON.stringify(renewedViewing).includes(code))
  assert.match(renewedViewing.state, /Spectating/)
  await late.frame.locator('.boardDock').waitFor()
  const guestStorage = await late.frame
    .locator('body')
    .evaluate(() => JSON.stringify([localStorage, sessionStorage]))
  assert(!guestStorage.includes(code))
  await late.frame.locator('body').evaluate(async () => {
    await document.fonts.ready
  })
  await late.frame.getByLabel('Stop watching').click()
  await late.frame.getByText('Go home', { exact: true }).click()
  await late.frame.getByText('Return to Activity').waitFor()
  assert.equal(await late.frame.locator('#externalRoom').inputValue(), '')
  assert(await late.frame.locator('.newTable').isEnabled())
  await host.frame.locator('.audienceButton b').waitFor({ state: 'detached' })
  console.log('Discord spectator, private link, read-only board, reload and exit OK')
  await host.frame.locator('.boardDock canvas').first().waitFor()
  await host.shot('game')
  // Heat reaches the game through the real subscription, whose first attempt
  // was refused above. Discord sends no further message after the last one.
  await host.page.waitForFunction(() => Reflect.has(window, 'reportHeat'))
  const surface = host.frame.locator('.boardDock canvas').first()
  const report = (level: number) =>
    host.page.evaluate((value) => Reflect.get(window, 'reportHeat')(value), level)
  const skip = (seconds: number) =>
    host.frame
      .locator('body')
      .evaluate((_, ms) => (Reflect.get(window, 'orbitSkip') as (ms: number) => void)(ms), seconds * 1000)
  const settle = async (match: (ratio: number) => boolean, label: string) => {
    let ratio = 0
    for (let i = 0; i < 100; i++) {
      ratio = await surface.evaluate(
        (el) => (el as HTMLCanvasElement).width / el.getBoundingClientRect().width,
      )
      if (match(ratio)) break
      await host.page.waitForTimeout(100)
    }
    assert(match(ratio), label + ' ' + ratio)
    console.log('Discord board scale', label, ratio.toFixed(2))
    return ratio
  }
  const whole = await settle((x) => x >= 1.75, 'cool')
  await report(2)
  await skip(100)
  await settle((x) => x === whole, 'hot on Ultra')
  assert.equal(await host.frame.locator('.heatNote').count(), 0)
  await report(3)
  await host.frame.getByText('Phone is very hot').waitFor()
  assert.equal(await host.frame.locator('.heatNote button').count(), 0)
  await settle((x) => x === whole, 'critical')
  await skip(31)
  await settle((x) => x < whole * 0.8, 'still critical')
  await report(0)
  for (let i = 0; i < 4; i++) await skip(21)
  await settle((x) => x === whole, 'cool again')
  // On Auto the player can take full quality back with one tap.
  await host.frame.locator('body').evaluate(() => {
    const [settings] = Array.from(document.querySelectorAll<HTMLButtonElement>('header button')).slice(-1)
    settings.click()
  })
  await host.frame.getByRole('button', { name: 'Auto', exact: true }).click()
  await host.shot('settings')
  await host.frame.locator('body').press('Escape')
  await report(2)
  await skip(31)
  // Only one note per match, and this one already had the critical note.
  assert.equal(await host.frame.locator('.heatNote').count(), 0)
  await report(0)
  for (let i = 0; i < 4; i++) await skip(21)
  // The system closes the 3D view. It returns without any action.
  await surface.evaluate((el) => {
    ;(el as HTMLCanvasElement).getContext('webgl2')!.getExtension('WEBGL_lose_context')!.loseContext()
  })
  await surface.waitFor({ state: 'detached' })
  await host.frame.locator('.boardDock canvas[data-painted]').waitFor()
  await settle((x) => x < whole * 0.8, 'after a lost view')
  for (let i = 0; i < 4; i++) await skip(21)
  await settle((x) => x === whole, 'recovered view')
  for (const [width, height] of [
    [163, 473],
    [180, 550],
    [240, 420],
    [280, 500],
    [528, 527],
    [520, 520],
    [460, 430],
    [414, 395],
    [390, 390],
    [360, 350],
    [340, 335],
    [500, 402],
    [430, 492],
    [410, 421],
    [375, 425],
    [528, 445],
    [570, 680],
    [660, 655],
    [410, 530],
    [390, 844],
    [768, 1024],
    [360, 640],
    [320, 568],
    [844, 390],
    [667, 375],
    [568, 320],
    [480, 320],
    [820, 620],
  ]) {
    await inspect(width, height, 'game')
    const rect = await host.frame.locator('.boardDock .board').first().boundingBox()
    assert(
      rect && rect.y >= -1 && rect.y + rect.height <= height + 1,
      JSON.stringify({ width, height, rect }),
    )
    if (width === 163) {
      assert(rect.width >= 150)
      await host.frame.locator('.reactToggle').tap({ timeout: 3000 })
      const tray = await host.frame.locator('.reactions').boundingBox()
      assert(tray && tray.x >= 0 && tray.x + tray.width <= width + 1)
      await host.frame.locator('.reactToggle').tap({ timeout: 3000 })
      await host.frame.locator('.controls .chatBtn button').tap()
      await host.frame.locator('.chat input').waitFor()
      await host.frame.locator('.chat form button').first().tap()
      if (process.env.UI_OUT) await host.page.screenshot({ path: join(process.env.UI_OUT, 'small-chat.png') })
      for (const sel of ['.chat input', '.chat form button:last-child', '.chatEmoji button:last-child']) {
        const b = await host.frame.locator(sel).boundingBox()
        assert(b && b.x >= 0 && b.x + b.width <= width + 1, JSON.stringify({ sel, b }))
      }
      await host.frame.locator('dialog .close').tap()
    }
    if (width === 390 && height === 844) assert(rect.width >= 380)
    if (width === 480 && height === 320) assert(rect.width >= 190)
    if (width === 528) {
      assert(rect.width >= 335)
      await host.frame.locator('.reactToggle').click()
      const tray = await host.frame.locator('.reactions').boundingBox()
      assert(tray && tray.x >= 0 && tray.x + tray.width <= width + 1)
      await host.frame.locator('.reactToggle').click()
    }
    // Every player stays visible and clear of the board and the buttons at any size.
    const cards = await host.frame.locator('.score').evaluateAll((els) => {
      const board = document.querySelector('.boardDock .board')!.getBoundingClientRect()
      const others = [
        board,
        ...[...document.querySelectorAll('header button')].map((b) => b.getBoundingClientRect()),
      ]
      return els.map((el) => {
        const r = el.getBoundingClientRect()
        return (
          r.width >= 20 &&
          r.left >= -1 &&
          r.right <= innerWidth + 1 &&
          others.every(
            (o) =>
              !o.width ||
              r.right <= o.left + 1 ||
              r.left >= o.right - 1 ||
              r.bottom <= o.top + 1 ||
              r.top >= o.bottom - 1,
          )
        )
      })
    })
    assert(cards.length === 4 && cards.every(Boolean), JSON.stringify({ width, height, cards }))
    // Small windows used to shrink the board to a third of the space. Discord's own
    // margins are not ours to use, so measure what is left inside them.
    const room = await host.frame.locator('body').evaluate(() => {
      const css = getComputedStyle(document.documentElement)
      const inset = (side: string) =>
        parseFloat(css.getPropertyValue('--discord-safe-area-inset-' + side)) || 0
      return Math.min(
        innerWidth - inset('left') - inset('right'),
        innerHeight - inset('top') - inset('bottom'),
      )
    })
    assert(rect.width >= room * 0.72, JSON.stringify({ width, height, room, rect }))
    for (const sel of [
      '.rollPad .die',
      '.controls .reactToggle',
      'header .tools button:last-child',
      '.turn',
      '.score.active',
    ]) {
      const b = await host.frame.locator(sel).first().boundingBox()
      assert(
        b && b.x >= -1 && b.x + b.width <= width + 1 && b.y >= -1 && b.y + b.height <= height + 1,
        JSON.stringify({ width, height, sel, b }),
      )
    }
    if (width >= 340 && height >= 335 && height <= 740 && width / height >= 0.8 && width / height <= 1.4) {
      // A four-way choice is rare. Measure the worst case without forcing a real roll.
      const layout = await host.frame.locator('.choices').evaluate((el) => {
        const extra = Array.from({ length: 4 }, (_, i) => {
          const button = document.createElement('button')
          button.textContent = '▲ ' + (i + 1)
          el.append(button)
          return button
        })
        const rect = (selector: string) => document.querySelector(selector)!.getBoundingClientRect()
        const board = rect('.boardDock .board'),
          die = rect('.rollPad .die')
        const bounds = extra.map((b) => b.getBoundingClientRect())
        for (const button of extra) button.remove()
        return {
          bottom: die.bottom,
          buttons: bounds.every(
            (b) =>
              b.left >= -1 &&
              b.right <= innerWidth + 1 &&
              b.bottom <= innerHeight + 1 &&
              (b.left >= board.right - 1 || b.top >= board.bottom - 1),
          ),
        }
      })
      assert(layout.buttons && layout.bottom <= height + 1, JSON.stringify({ width, height, layout }))
    }
    console.log('Activity', width, height, Math.round(rect.width))
    if (process.env.UI_OUT && [528, 414, 390, 340, 570, 660, 410, 480].includes(width))
      await host.page.screenshot({ path: join(process.env.UI_OUT, 'activity-' + width + '.png') })
  }
  await host.page.setViewportSize({ width: 844, height: 390 })
  await host.shot('landscape')
  await host.page.reload()
  await host.waitPresence('Match in progress', 4)
  assert(count.upgraded >= 5)
  await host.frame.locator('.goHome').click()
  await host.frame.getByText('Go home', { exact: true }).click()
  await host.frame.getByText('Return to Activity').waitFor()
  assert(await host.frame.locator('.newTable').isEnabled())
  await host.page.evaluate(
    ({ applicationId, activityOrigin }) => {
      document.querySelector('iframe')!.contentWindow!.postMessage(
        [
          1,
          {
            cmd: 'DISPATCH',
            evt: 'ACTIVITY_JOIN',
            nonce: null,
            data: { applicationId, secret: 'untrusted' },
          },
        ],
        activityOrigin,
      )
    },
    { applicationId, activityOrigin },
  )
  await host.waitPresence('Match in progress', 4)
  await host.frame.locator('.boardDock').waitFor()
  const other = await client(url)
  const privateRoom = (await other.cmd('create', { name: 'Private' })).state!
  await late.frame.locator('#externalRoom').fill(origin + '/r/' + privateRoom.code)
  await late.frame.locator('form.roomCode > div button').click()
  assert.equal(await late.lobby(), privateRoom.code)
  await late.frame.locator('.discordInvite').click()
  assert.equal(await late.frame.locator('input[readonly]').inputValue(), origin + '/r/' + privateRoom.code)
  assert(!(await late.calls()).some((c) => c.cmd === 'OPEN_INVITE_DIALOG'))
  assert.deepEqual(errors, [])
  console.log(
    'Discord SDK handshake, consent retry, PKCE, invitations, mixed room, presence, full/started, mobile, WSS and rejoin passed',
  )
} finally {
  await close()
}
