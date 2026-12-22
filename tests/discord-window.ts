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
import { origin } from './client.ts'
import { fixture } from './discord-fixture.ts'

// Local TLS endpoint for Discord's two origins. No calls go to real Discord
// accounts. Only the parent client RPC and upstream APIs are simulated.
const temp = mkdtempSync(join(tmpdir(), 'orbit-tls-'))
const portraits = new Map<string, Uint8Array>()
// A test can move the clock of the server on, without waiting.
export const time = { shift: 0 }
const clock = () => Date.now() + time.shift
const { config, signed } = fixture(clock, portraits)
const game = service(':memory:', origin, 900000, false, clock, config)
game.http.listen(0, '127.0.0.1')
await once(game.http, 'listening')
const address = game.http.address()
assert(address && typeof address !== 'string')
const port = address.port
export const url = 'http://127.0.0.1:' + port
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
export const errors: string[] = []
export const count = { upgraded: 0 }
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
  count.upgraded++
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
export const browser = await chromium.launch({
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
export async function launch(id: string, mobile = false, cancel = false, guild = true, settings = {}) {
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
    ({ mobile, settings }) => {
      // The software renderer is slow. Ultra keeps that from changing the picture.
      localStorage.settings = JSON.stringify({
        flat: !mobile,
        mute: true,
        auto: false,
        graphics: 'ultra',
        ...settings,
      })
      if (mobile)
        document.addEventListener('DOMContentLoaded', () => {
          document.documentElement.style.setProperty('--discord-safe-area-inset-top', '16px')
          document.documentElement.style.setProperty('--discord-safe-area-inset-bottom', '12px')
        })
    },
    { mobile, settings },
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
  // Chrome drops a tap that comes while the frame is still getting its new size.
  const resize = async (width: number, height: number) => {
    await page.setViewportSize({ width, height })
    await frame.locator('body').evaluate(
      async (_, size) => {
        for (let n = 0; n < 200 && (innerWidth !== size[0] || innerHeight !== size[1]); n++)
          await new Promise((ok) => setTimeout(ok, 20))
        for (let n = 0; n < 3; n++) await new Promise(requestAnimationFrame)
      },
      [width, height],
    )
    await page.waitForTimeout(100)
  }
  return { page, frame, calls, lobby, shot, waitPresence, resize }
}
// Pictures of four people for their profiles.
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
export async function close() {
  await browser.close()
  edge.closeAllConnections()
  edge.close()
  await game.close()
  rmSync(temp, { recursive: true, force: true })
}
