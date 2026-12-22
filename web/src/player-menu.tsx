import { useState } from 'react'
import { ArrowLeft, Check, Flag, Volume2, VolumeX } from 'lucide-react'
import { Avatar } from './avatar.tsx'
import { send } from './net.ts'
import { reasonKeys, reasons, type BanNotice, type Reason } from '../../shared/safety.ts'
import type { Player } from '../../shared/protocol.ts'

// Muted people, kept for this tab. The ids only mean something in one room.
const key = 'orbit.muted'
export function storedMutes(): string[] {
  try {
    const list: unknown = JSON.parse(sessionStorage.getItem(key) || '[]')
    return Array.isArray(list) ? list.filter((v) => typeof v === 'string') : []
  } catch {
    return []
  }
}
export function storeMutes(list: string[]) {
  try {
    sessionStorage.setItem(key, JSON.stringify(list))
  } catch {
    // Private windows can refuse storage. The choice still holds until a reload.
  }
}
export function PlayerMenu({
  code,
  player,
  place,
  muted,
  online,
  mute,
  back,
}: {
  code: string
  player: Player
  place: string
  muted: boolean
  online: boolean
  mute: () => void
  back?: () => void
}) {
  const [step, go] = useState<'menu' | 'reasons' | 'sent'>('menu')
  const [reason, choose] = useState<Reason>()
  const [busy, wait] = useState(false)
  const [error, fail] = useState('')
  async function report() {
    if (!reason || busy) return
    wait(true)
    const res = await send({ cmd: 'report', code, who: player.who, reason })
    wait(false)
    if (!res.error) return go('sent')
    fail(
      res.error === 'slow'
        ? 'You sent several reports. Try again in a few minutes.'
        : res.error === 'server'
          ? 'Not sent. Check your connection and try again.'
          : 'This player already left the room.',
    )
  }
  return (
    <div className="playerMenu">
      <div className="playerHead">
        <Avatar i={player.avatar} photo={player.photo} />
        <div>
          <h2 dir="auto">{player.name}</h2>
          <small>{place}</small>
        </div>
      </div>
      {step === 'menu' && (
        <>
          <button type="button" className="menuRow" aria-pressed={muted} onClick={mute}>
            {muted ? <Volume2 aria-hidden="true" /> : <VolumeX aria-hidden="true" />}
            <span>
              <b>{muted ? 'Unmute' : 'Mute for me'}</b>
              <small>
                {muted
                  ? 'You do not see their messages and emojis.'
                  : 'Hides their messages and emojis. They are not told.'}
              </small>
            </span>
          </button>
          <button type="button" className="menuRow" disabled={!online} onClick={() => go('reasons')}>
            <Flag aria-hidden="true" />
            <span>
              <b>Report</b>
              <small>Tell the Orbit Ludo staff about a problem.</small>
            </span>
          </button>
          {back && (
            <button type="button" className="back" onClick={back}>
              <ArrowLeft aria-hidden="true" />
              Back to chat
            </button>
          )}
        </>
      )}
      {step === 'reasons' && (
        <>
          <fieldset>
            <legend>What is wrong?</legend>
            {reasonKeys.map((k) => (
              <label key={k} className="menuRow">
                <input
                  type="radio"
                  name="reason"
                  checked={reason === k}
                  onChange={() => {
                    choose(k)
                    fail('')
                  }}
                />
                <b>{reasons[k]}</b>
              </label>
            ))}
          </fieldset>
          {error && <p role="alert">{error}</p>}
          <div className="menuActions foot">
            <button type="button" className="back" onClick={() => go('menu')}>
              Cancel
            </button>
            <button
              type="button"
              className="gold"
              disabled={!reason || busy || !online}
              onClick={() => void report()}
            >
              Send report
            </button>
          </div>
        </>
      )}
      {step === 'sent' && (
        <>
          <p role="status" className="menuSent">
            <Check aria-hidden="true" />
            Thank you. The staff will look into it. {player.name} is not told who reported them.
          </p>
          {!muted && (
            <button type="button" className="menuRow" onClick={mute}>
              <VolumeX aria-hidden="true" />
              <span>
                <b>Mute for me</b>
                <small>Hides their messages and emojis.</small>
              </span>
            </button>
          )}
        </>
      )}
    </div>
  )
}
export function banText({ until, reason }: BanNotice) {
  return (
    (until
      ? 'You can’t play online until ' +
        new Date(until).toLocaleString('en-GB', {
          day: 'numeric',
          month: 'long',
          year: 'numeric',
          hour: '2-digit',
          minute: '2-digit',
        })
      : 'You can’t play online anymore') +
    '. Reason: ' +
    reasons[reason].toLowerCase() +
    '.'
  )
}
