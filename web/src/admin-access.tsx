import { useRef, useEffect, useState } from 'react'
import type { Report, AdminRoom } from '../../shared/protocol.ts'
import { Health } from './admin-health.tsx'
import { ChatArchive } from './admin-watch.tsx'
import { Refresh } from './admin-shared.tsx'
export function Verification({
  submit,
  done,
}: {
  submit: (data: object) => Promise<boolean>
  done: (ok: boolean) => void
}) {
  const ref = useRef<HTMLDialogElement>(null)
  const [busy, set] = useState(false),
    [error, fail] = useState(false)
  useEffect(() => {
    ref.current?.showModal()
  }, [])
  return (
    <dialog ref={ref} className="elevate" aria-labelledby="verifyTitle" onCancel={() => done(false)}>
      <form
        onSubmit={async (e) => {
          e.preventDefault()
          const data = new FormData(e.currentTarget)
          e.currentTarget.reset()
          set(true)
          try {
            if (await submit(Object.fromEntries(data))) return done(true)
          } catch {
            /* Keep the session locked. */
          }
          fail(true)
          set(false)
        }}
      >
        <h2 id="verifyTitle">Confirm owner access</h2>
        <p>Confirm your password and reason for the next five minutes of sensitive actions.</p>
        <label>
          Reason
          <select name="reason" required defaultValue="">
            <option value="" disabled>
              Choose a reason
            </option>
            <option value="moderation">Moderation</option>
            <option value="privacy">Verified deletion request</option>
            <option value="recovery">Match recovery</option>
            <option value="maintenance">Maintenance</option>
            <option value="testing">Testing</option>
          </select>
        </label>
        <label>
          Password
          <input type="password" required name="password" autoComplete="current-password" />
        </label>
        {error && <p role="alert">Could not verify. Try again.</p>}
        <div className="foot">
          <button type="button" className="back" onClick={() => done(false)}>
            Cancel
          </button>
          <button type="submit" className="gold" disabled={busy}>
            Confirm
          </button>
        </div>
      </form>
    </dialog>
  )
}
export function StaffView({
  data,
  refresh,
  interrupted,
  feedback,
  mute,
}: {
  data: Report
  refresh: () => void
  interrupted: boolean
  feedback?: { code: string; text: string }
  mute: (r: AdminRoom, seat: number) => void
}) {
  const mod = data.role === 'moderator'
  return (
    <>
      <div className="ops">
        <strong>{mod ? 'Chat moderation' : 'Read only'}</strong>
        <Refresh className="back" run={refresh}>
          Refresh
        </Refresh>
      </div>
      <div className="stats">
        {[
          ['Online', data.online],
          ['Matches', data.matches],
          ['Finished', data.finished],
        ].map(([label, value]) => (
          <div key={label}>
            {label} <b>{value}</b>
          </div>
        ))}
      </div>
      <Health {...{ data, interrupted }} />
      {mod && (
        <>
          <h3>Messages</h3>
          <ChatArchive {...{ refresh }} />
          {data.rooms.map((r) => (
            <section key={r.code} className="panel">
              <h3>{r.code}</h3>
              {feedback?.code === r.code && <small role="status">{feedback.text}</small>}
              {r.players.map(
                (p, i) =>
                  p && (
                    <div key={i} className="ops">
                      <span>{p.name}</span>
                      <button className="back" onClick={() => mute(r, i)}>
                        {p.muted ? 'Unmute' : 'Mute'}
                      </button>
                    </div>
                  ),
              )}
            </section>
          ))}
        </>
      )}
    </>
  )
}
