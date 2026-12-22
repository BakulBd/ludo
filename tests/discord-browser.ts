import assert from 'node:assert/strict'
import { once } from 'node:events'
import { execFileSync } from 'node:child_process'
import { mkdtempSync, readFileSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { createServer } from 'node:https'
import { request } from 'node:http'
import { connect } from 'node:net'
import { createHash } from 'node:crypto'
import { chromium } from 'playwright'
import { activityOrigin, applicationId, activityScopes } from '../shared/discord.ts'
import { service } from '../server/service.ts'
import { client, origin } from './client.ts'
import { fixture } from './discord-fixture.ts'

// Local TLS endpoint for Discord's two origins. No calls go to real Discord
// accounts. Only the parent client RPC and upstream APIs are simulated.
const temp = mkdtempSync(join(tmpdir(), 'orbit-tls-'))
const portraits = new Map<string, Uint8Array>()
const { config, signed } = fixture(Date.now, portraits)
const game = service(':memory:', origin, 900000, false, Date.now, config)
game.http.listen(0, '127.0.0.1')
await once(game.http, 'listening')
const address = game.http.address()
assert(address && typeof address !== 'string')
const port = address.port
const url = 'http://127.0.0.1:' + port
const cert = join(temp, 'cert.pem')
const key = join(temp, 'key.pem')
execFileSync(
  'openssl',
  [
    'req',
    '-x509',
    '-newkey',
    'rsa:2048',
    '-nodes',
    '-keyout',
    key,
    '-out',
    cert,
    '-days',
    '1',
    '-subj',
    '/CN=localhost',
  ],
  { stdio: 'ignore' },
)
const challenges = new Map<string, string>()
const errors: string[] = []
let upgraded = 0
const parents = new Map<string, string>()
const edge = createServer({ cert: readFileSync(cert), key: readFileSync(key) }, async (req, res) => {
  if (req.headers.host === 'discord.com') {
    res.writeHead(200, { 'Content-Type': 'text/html' })
    return res.end(parents.get(req.url!))
  }
  const pieces: Buffer[] = []
  for await (const piece of req) pieces.push(piece)
  const body = Buffer.concat(pieces)
  if (req.url?.startsWith('/api/discord/exchange')) {
    const { code, verifier } = JSON.parse(body.toString())
    const id = code.split('.')[0]
    challenges.set(id, createHash('sha256').update(verifier).digest('base64url'))
    Object.assign(req.headers, signed(id))
  }
  const upstream = request(
    { host: '127.0.0.1', port, path: req.url, method: req.method, headers: req.headers },
    (reply) => {
      res.writeHead(reply.statusCode!, reply.headers)
      reply.pipe(res)
    },
  )
  upstream.on('error', () => res.destroy())
  upstream.end(body)
})
edge.on('upgrade', (req, socket, head) => {
  assert.equal(req.headers.origin, activityOrigin)
  assert(req.url?.startsWith('/socket.io/?EIO=4&transport=websocket'))
  assert(!req.url!.includes('ticket'))
  upgraded++
  const upstream = connect(port, '127.0.0.1', () => {
    upstream.write(
      'GET ' +
        req.url +
        ' HTTP/1.1\r\n' +
        Object.entries(req.headers)
          .map(([k, v]) => k + ': ' + v)
          .join('\r\n') +
        '\r\n\r\n',
    )
    upstream.write(head)
    socket.pipe(upstream).pipe(socket)
  })
  upstream.on('error', () => socket.destroy())
  socket.on('error', () => upstream.destroy())
  socket.on('close', () => upstream.destroy())
})
edge.listen(0, '127.0.0.1')
await once(edge, 'listening')
const edgeAddress = edge.address()
assert(edgeAddress && typeof edgeAddress !== 'string')
const browser = await chromium.launch({
  executablePath: process.env.CHROME || '/usr/bin/google-chrome',
  args: [
    '--no-sandbox',
    '--enable-unsafe-swiftshader',
    '--no-proxy-server',
    '--host-resolver-rules=MAP ' +
      new URL(activityOrigin).hostname +
      ' 127.0.0.1:' +
      edgeAddress.port +
      ', MAP discord.com 127.0.0.1:' +
      edgeAddress.port,
  ],
})
async function launch(id: string, mobile = false, cancel = false, guild = true) {
  const page = await browser.newPage({
    ignoreHTTPSErrors: true,
    hasTouch: mobile,
    isMobile: mobile,
    viewport: mobile ? { width: 390, height: 844 } : { width: 1200, height: 820 },
  })
  page.setDefaultTimeout(20000)
  page.on('pageerror', (error) => errors.push(error.message))
  page.on('requestfailed', (r) => console.log('failed', r.url(), r.failure()))
  page.on('console', (m) => {
    if (m.type() === 'error') console.error(m.text().slice(0, 160))
  })
  await page.addInitScript(
    ({ mobile }) => {
      // The software renderer is slow. Ultra keeps that from changing the picture.
      localStorage.settings = JSON.stringify({ flat: !mobile, mute: true, auto: false, graphics: 'ultra' })
      if (mobile)
        document.addEventListener('DOMContentLoaded', () => {
          document.documentElement.style.setProperty('--discord-safe-area-inset-top', '16px')
          document.documentElement.style.setProperty('--discord-safe-area-inset-bottom', '12px')
        })
    },
    { mobile },
  )
  if (id === '105')
    await page.addInitScript(() => {
      window.WebSocket = class extends WebSocket {
        constructor(url: string | URL, protocols?: string | string[]) {
          super(url, protocols)
          if (String(url).includes('/socket.io/'))
            Reflect.set(window, 'expireTicket', () => {
              for (const data of ['42["discord-expired"]', '41'])
                this.dispatchEvent(new MessageEvent('message', { data }))
            })
        }
      }
    })
  const src =
    activityOrigin +
    '/?instance_id=i-game&channel_id=42&frame_id=demo&diagnostics=1&platform=' +
    (mobile ? 'mobile' : 'desktop') +
    (guild ? '&guild_id=10' : '')
  const path = '/channels/10/42/' + id
  parents.set(
    path,
    `<!doctype html>
<meta name="viewport" content="width=device-width,initial-scale=1">
<style>iframe{border:0;position:absolute;inset:0;width:100%;height:100%}</style>
<script>
const id='${id}',originURL='${activityOrigin}'
window.calls=[]
let cancel=${cancel} && !sessionStorage.attempted
window.addEventListener('message', e=>{
  if(e.origin!==originURL)return
  const [op,f]=e.data
  const reply=payload=>e.source?.postMessage([1,payload],originURL)
  if(op===0)return reply({cmd:'DISPATCH',evt:'READY',nonce:null,data:{v:1,config:{api_endpoint:"//discord.com/api",environment:"production"}}})
  const {cmd,args,nonce}=f
  calls.push(f)
  let data={}
  if(cmd==='AUTHORIZE'){
    if(cancel || window.refuseRenewal){sessionStorage.attempted='1';cancel=false;window.refuseRenewal=false;return reply({cmd,nonce,evt:'ERROR',data:{code:4006,message:'cancelled'}})}
    data={code:id+'.'+crypto.randomUUID()}
  }
  if(cmd==='AUTHENTICATE')data={access_token:args.access_token,user:{id,username:'user'+id,discriminator:'0',avatar:null,public_flags:0},
    scopes:calls.filter(c=>c.cmd==='AUTHORIZE').at(-1).args.scope,expires:new Date(Date.now()+3600000).toISOString(),application:{id:'${applicationId}',description:'',name:'Orbit Ludo',icon:null}}
  if(cmd==='SET_ACTIVITY')data={name:'Orbit Ludo',type:0,created_at:Date.now(),...args.activity}
  if(cmd==='SUBSCRIBE'){
    data={evt:f.evt}
    if(f.evt==='THERMAL_STATE_UPDATE'){
      if(!window.heatRefused){window.heatRefused=true;return reply({cmd,nonce,evt:'ERROR',data:{code:4000,message:'not ready'}})}
      window.reportHeat=thermal_state=>reply({cmd:'DISPATCH',nonce:null,evt:f.evt,data:{thermal_state}})
    }
  }
  if(cmd==='UNSUBSCRIBE')data={evt:f.evt}
  if(cmd==='OPEN_EXTERNAL_LINK')data={opened:true}
  reply({cmd,evt:null,nonce,data})
})
</script><iframe src="${src}"></iframe>`,
  )
  await page.goto('https://discord.com' + path)
  type Call = {
    cmd: string
    evt?: string
    args: {
      activity?: {
        details: string
        state: string
        party: { size: number[] }
        assets: { large_image: string }
        timestamps: { start: number }
      }
      scope?: string[]
      code_challenge?: string
      code_challenge_method?: string
    }
  }
  const calls = (): Promise<Call[]> => page.evaluate(() => Reflect.get(window, 'calls'))
  const frame = page.frameLocator('iframe')
  const waitPresence = async (details: string, size: number) => {
    await page.waitForFunction(
      ([d, n]) => {
        const a = Reflect.get(window, 'calls')
          .filter((c: Call) => c.cmd === 'SET_ACTIVITY')
          .at(-1)?.args.activity
        return a?.details === d && a?.party.size[0] === n
      },
      [details, size],
    )
    const a = (await calls()).filter((c) => c.cmd === 'SET_ACTIVITY').at(-1)!.args.activity!
    assert.deepEqual(a.party.size, [size, 4])
    assert.equal(a.assets.large_image, 'orbit_ludo')
    return a
  }
  const lobby = async () => {
    try {
      await frame.locator('.discordInvite').waitFor()
    } catch (e) {
      console.error(
        await frame.locator('body').innerText({ timeout: 1000 }),
        (await calls()).map((c) => c.cmd),
      )
      throw e
    }
    assert.equal(page.frames()[1].url(), src)
    const grant = (await calls()).findLast((c) => c.cmd === 'AUTHORIZE')!.args
    const firstRetry = cancel && (await calls()).filter((c) => c.cmd === 'AUTHORIZE').length === 2
    assert.deepEqual(grant.scope, guild && !firstRetry ? [...activityScopes, 'guilds'] : activityScopes)
    assert.equal(
      (await calls()).some((c) => c.cmd === 'GET_CHANNEL'),
      false,
    )
    assert.equal(grant.code_challenge_method, 'S256')
    assert.equal(grant.code_challenge, challenges.get(id))
    assert((await calls()).some((c) => c.cmd === 'AUTHENTICATE'))
    assert((await calls()).some((c) => c.cmd === 'SUBSCRIBE' && c.evt === 'ACTIVITY_JOIN'))
    if (mobile) assert((await calls()).some((c) => c.cmd === 'SET_ORIENTATION_LOCK_STATE'))
    await frame.locator('img.avatar').first().waitFor()
    assert(
      !(await frame
        .locator('body')
        .evaluate(() => JSON.stringify([localStorage, sessionStorage]).includes('fixture-'))),
    )
    return (await frame.locator('.invite button').first().innerText()).trim()
  }
  const shot = async (label: string) => {
    await page.waitForTimeout(800)
    const metrics = await frame.locator('body').evaluate(() => ({
      width: innerWidth,
      scroll: document.documentElement.scrollWidth,
      height: innerHeight,
      board: document.querySelector('.boardDock')?.getBoundingClientRect().toJSON(),
    }))
    assert(metrics.scroll <= metrics.width + 1, JSON.stringify(metrics))
    if (metrics.board) {
      assert(metrics.board.y >= -1 && metrics.board.bottom <= metrics.height + 1, JSON.stringify(metrics))
    }
    console.log(label, metrics.width, metrics.height, metrics.board?.width)
    if (process.env.SCREENSHOTS) await page.screenshot({ path: 'docs/screenshots/discord-' + label + '.png' })
  }
  return { page, frame, calls, lobby, shot, waitPresence }
}
try {
  const canvas = await browser.newPage({ viewport: { width: 128, height: 128 } })
  for (const [name, bg, path] of [
    ['S', '#6841cd', 'avatars/101'],
    ['A', '#ae4457', 'embed/avatars'],
    ['N', '#13797e', 'avatars/103'],
    ['L', '#1d4797', 'avatars/104'],
  ]) {
    await canvas.setContent(
      `<body style="margin:0;background:radial-gradient(ellipse at 40% 5%,#ffffff4a,transparent),${bg};color:white;text-align:center;font: bold 82px/128px sans-serif">${name}</body>`,
    )
    portraits.set(path, new Uint8Array(await canvas.screenshot()))
  }
  await canvas.close()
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
        'header button,.activityActions button,.lobby>.gold,.rollPad .die,.controls .reactToggle,.controls .chatBtn button',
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
          (!el.contains(hit) && !el.matches(':disabled'))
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
  await host.frame.getByLabel('Copy link', { exact: true }).click()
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
  assert(upgraded >= 5)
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
  await browser.close()
  edge.closeAllConnections()
  edge.close()
  await game.close()
  rmSync(temp, { recursive: true, force: true })
}
