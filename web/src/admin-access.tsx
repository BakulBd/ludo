import { useRef, useEffect, useState } from 'react'
import type { Report, AdminRoom } from '../../shared/protocol.ts'
import { Health } from './admin-health.tsx'
import { ChatArchive } from './admin-watch.tsx'
type Label = (en: string, bn: string) => string
export function Verification({
  l,
  submit,
  done,
}: {
  l: Label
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
        <h2 id="verifyTitle">{l('Confirm owner access', 'মালিকের পরিচয় যাচাই')}</h2>
        <p>
          {l(
            'Confirm your password and reason for the next five minutes of sensitive actions.',
            'পরের পাঁচ মিনিটের সংবেদনশীল কাজের জন্য পাসওয়ার্ড ও কারণ দিন।',
          )}
        </p>
        <label>
          {l('Reason', 'কারণ')}
          <select name="reason" required defaultValue="">
            <option value="" disabled>
              {l('Choose a reason', 'কারণ বাছুন')}
            </option>
            <option value="moderation">{l('Moderation', 'মডারেশন')}</option>
            <option value="privacy">{l('Verified deletion request', 'যাচাইকৃত তথ্য মোছার অনুরোধ')}</option>
            <option value="recovery">{l('Match recovery', 'ম্যাচ পুনরুদ্ধার')}</option>
            <option value="maintenance">{l('Maintenance', 'রক্ষণাবেক্ষণ')}</option>
            <option value="testing">{l('Testing', 'পরীক্ষা')}</option>
          </select>
        </label>
        <label>
          {l('Password', 'পাসওয়ার্ড')}
          <input type="password" required name="password" autoComplete="current-password" />
        </label>
        {error && <p role="alert">{l('Could not verify. Try again.', 'যাচাই হয়নি। আবার চেষ্টা করুন।')}</p>}
        <button type="submit" className="gold" disabled={busy}>
          {l('Confirm', 'নিশ্চিত করুন')}
        </button>
        <button type="button" className="back" onClick={() => done(false)}>
          {l('Cancel', 'বাতিল')}
        </button>
      </form>
    </dialog>
  )
}
export function StaffView({
  data,
  l,
  refresh,
  interrupted,
  mute,
}: {
  data: Report
  l: Label
  refresh: () => void
  interrupted: boolean
  mute: (r: AdminRoom, seat: number) => void
}) {
  const mod = data.role === 'moderator'
  return (
    <>
      <div className="ops">
        <strong>{mod ? l('Chat moderation', 'চ্যাট পরিচালনা') : l('Read only', 'শুধু পর্যবেক্ষণ')}</strong>
        <button className="back" onClick={refresh}>
          {l('Refresh', 'রিফ্রেশ')}
        </button>
      </div>
      <div className="stats">
        {[
          [l('Online', 'অনলাইন'), data.online],
          [l('Matches', 'ম্যাচ'), data.matches],
          [l('Finished', 'শেষ'), data.finished],
        ].map(([label, value]) => (
          <div key={label}>
            {label} <b>{value}</b>
          </div>
        ))}
      </div>
      <Health {...{ data, l, interrupted }} />
      {mod && (
        <>
          <ChatArchive {...{ l, refresh }} />
          {data.rooms.map((r) => (
            <section key={r.code} className="panel">
              <h3>{r.code}</h3>
              {r.players.map(
                (p, i) =>
                  p && (
                    <div key={i} className="ops">
                      <span>{p.name}</span>
                      <button className="back" onClick={() => mute(r, i)}>
                        {p.muted ? l('Unmute', 'চালু') : l('Mute', 'বন্ধ')}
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
