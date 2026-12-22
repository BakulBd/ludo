import { DiscordSDK, Events } from '@discord/embedded-app-sdk'
import { applicationId, activityScopes, type ActivityAccess } from '../../shared/discord.ts'
import type { View } from '../../shared/protocol.ts'

function bounded<T>(operation: Promise<T>, ms = 10000) {
  let timer: number
  return Promise.race([
    operation,
    new Promise<never>((_, reject) => {
      timer = window.setTimeout(() => reject(Error('discordTimeout')), ms)
    }),
  ]).finally(() => clearTimeout(timer))
}
const base64 = (bytes: Uint8Array) =>
  btoa(String.fromCharCode(...bytes))
    .replaceAll('+', '-')
    .replaceAll('/', '_')
    .replace(/=+$/, '')
export class Activity {
  private sdk = new DiscordSDK(applicationId, { disableConsoleLogOverride: true })
  private ticket = ''
  private basic = false
  private until = 0
  private proxyUntil = Infinity
  private listening = false
  private since = Math.floor(Date.now() / 1000)
  private presence = ''
  private update?: number
  website = ''
  private user = ''
  async access(force = false) {
    if (!force && this.ticket && Date.now() < this.until) return this.ticket
    await bounded(this.sdk.ready())
    const cmd = this.sdk.commands
    const verifier = base64(crypto.getRandomValues(new Uint8Array(32)))
    const digest = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(verifier))
    const includeGuild = !!this.sdk.guildId && !this.basic
    const grant = await bounded(
      cmd.authorize({
        client_id: applicationId,
        response_type: 'code',
        prompt: 'none',
        state: crypto.randomUUID(),
        scope: includeGuild ? [...activityScopes, 'guilds'] : [...activityScopes],
        code_challenge_method: 'S256',
        code_challenge: base64(new Uint8Array(digest)),
      }),
      120000,
    ).catch((error) => {
      // A user pressing Try again after declining can play with the original minimal grant.
      if (includeGuild) this.basic = true
      throw Error(error?.message === 'discordTimeout' ? 'discordTimeout' : 'discordConsent')
    })
    let path = '/api/discord/exchange'
    if (this.proxyUntil < Date.now() + 120000) {
      const { ticket } = await bounded(cmd.requestProxyTicketRefresh())
      path += '?discord_proxy_ticket=' + encodeURIComponent(ticket)
    }
    const response = await fetch(path, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      cache: 'no-store',
      redirect: 'error',
      signal: AbortSignal.timeout(25000),
      body: JSON.stringify({
        code: grant.code,
        verifier,
        instance: this.sdk.instanceId,
        channel: this.sdk.channelId,
      }),
    })
    if (!response.ok)
      throw Error(
        response.status === 429
          ? 'slow'
          : response.status === 503
            ? 'discordSetup'
            : response.status === 401 || response.status === 403
              ? 'discordAccess'
              : 'server',
      )
    const access: ActivityAccess = await response.json()
    const auth = await bounded(cmd.authenticate({ access_token: access.accessToken }))
    if (
      !auth ||
      auth.user.id !== access.userId ||
      auth.application.id !== applicationId ||
      (this.user && this.user !== auth.user.id) ||
      !activityScopes.every((s) => auth.scopes.includes(s))
    )
      throw Error('discordAccess')
    this.user = auth.user.id
    this.website = access.website
    this.ticket = access.ticket
    this.until = Date.now() + access.lifetime - 5000
    this.proxyUntil = access.proxyLifetime ? Date.now() + access.proxyLifetime : Infinity
    this.presence = ''
    if (!this.listening) {
      this.listening = true
      if (this.sdk.platform === 'mobile')
        void bounded(
          cmd.setOrientationLockState({
            lock_state: 1,
            picture_in_picture_lock_state: 1,
            grid_lock_state: 1,
          }),
        ).catch(() => {})
      if (this.sdk.platform === 'mobile') this.watchHeat()
      // Discord decides who can join. A native join only refreshes this
      // verified session. Never interpret an RPC secret as a room code.
      void bounded(
        this.sdk.subscribe(Events.ACTIVITY_JOIN, ({ applicationId: id }) => {
          if (id === applicationId) window.dispatchEvent(new Event('orbit-activity-join'))
        }),
      ).catch(() => {})
      addEventListener('pagehide', () => this.publish(undefined))
    }
    return this.ticket
  }
  // Discord reports heat only when it changes. Subscribe again after a failure
  // and whenever the game returns, in case a change was missed in between.
  private watchHeat() {
    const report = ({ thermal_state }: { thermal_state: number }) => {
      window.dispatchEvent(new CustomEvent('orbit-thermal', { detail: thermal_state }))
    }
    let timer = 0
    let tries = 0
    let busy = false
    const subscribe = async () => {
      clearTimeout(timer)
      if (busy || document.hidden) return
      busy = true
      try {
        await bounded(this.sdk.unsubscribe(Events.THERMAL_STATE_UPDATE, report)).catch(() => {
          // The SDK keeps the listener when this fails, then skips the next subscribe command.
          this.sdk['eventBus'].off(Events.THERMAL_STATE_UPDATE, report)
        })
        await bounded(this.sdk.subscribe(Events.THERMAL_STATE_UPDATE, report))
        tries = 0
      } catch {
        if (tries < 4) timer = window.setTimeout(subscribe, 5000 * 4 ** tries++)
      } finally {
        busy = false
      }
    }
    void subscribe()
    document.addEventListener('visibilitychange', () => {
      tries = 0
      void subscribe()
    })
  }
  // Keep only the opaque seat hint in this tab, never an invite or OAuth credential.
  seat() {
    try {
      const value = sessionStorage.getItem('orbit.activitySeat')
      if (value && /^[a-f0-9]{64}$/.test(value)) return value
    } catch {
      /* Storage is optional in an embedded web view. */
    }
  }
  watching() {
    try {
      return sessionStorage.getItem('orbit.watching') === '1' && !!this.seat()
    } catch {
      return false
    }
  }
  rememberSeat(seat?: string, watching = false) {
    try {
      if (watching && seat) sessionStorage.setItem('orbit.watching', '1')
      else sessionStorage.removeItem('orbit.watching')
      if (seat) sessionStorage.setItem('orbit.activitySeat', seat)
      else sessionStorage.removeItem('orbit.activitySeat')
    } catch {
      /* Rejoining by code is still available. */
    }
  }
  async open(url: string) {
    return bounded(this.sdk.commands.openExternalLink({ url }), 15000).then(
      (r) => r.opened,
      () => false,
    )
  }
  async invite() {
    if (!this.sdk.guildId) return false
    // Discord enforces channel permissions. Reading permissions separately
    // would require an extra OAuth scope for a nonessential preflight.
    return bounded(this.sdk.commands.openInviteDialog(), 30000).then(
      () => true,
      () => false,
    )
  }
  publish(room?: View) {
    clearTimeout(this.update)
    const g = room?.game
    const active = room?.players.filter((p) => p && !p.left && p.bot === undefined).length || 0
    const details = room?.spectating
      ? !g
        ? 'Watching the lobby'
        : g.phase === 'finished'
          ? 'Watching results'
          : 'Watching a match'
      : !g
        ? 'Waiting for players'
        : g.phase === 'finished'
          ? 'Match finished'
          : 'Match in progress'
    const mode = room?.mode === 'teams' ? 'Teams · 2v2' : 'Classic'
    // Discord handles Join and Ask to Join. Private browser tables cannot
    // be reached by joining the Activity, so never advertise their open seats.
    const free = 4 - active
    const context = room?.locked
      ? 'Locked'
      : room?.spectating
        ? 'Spectating'
        : !room?.activityRoom
          ? 'Private room'
          : !g
            ? free > 0
              ? free + (free === 1 ? ' seat open' : ' seats open')
              : 'Full table'
            : g.phase === 'finished'
              ? 'Results'
              : room.paused
                ? 'Paused'
                : !room.noSpectators
                  ? 'Watch live'
                  : 'Playing'
    const activity = room
      ? {
          type: 0,
          details,
          state: mode + ' · ' + context,
          timestamps: { start: this.since },
          party: room.spectating ? undefined : { size: [active, 4] },
          assets: { large_image: 'orbit_ludo', large_text: 'Orbit Ludo · ' + mode + ' · ' + context },
        }
      : null
    const key = JSON.stringify(activity)
    if (key === this.presence || !this.ticket) return
    const send = () => {
      this.presence = key
      void bounded(this.sdk.commands.setActivity({ activity })).catch(() => {
        if (this.presence === key) this.presence = ''
      })
    }
    if (room) this.update = window.setTimeout(send, 250)
    else send()
  }
}
