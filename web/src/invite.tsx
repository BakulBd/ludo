import { Check, Copy, ExternalLink, Link2, Share2 } from 'lucide-react'
import { useRef, useState } from 'react'

// Embedded browsers can deny Clipboard or Web Share at the iframe level.
// Never claim success unless the browser confirms the write.
export async function writeClipboard(text: string) {
  try {
    if (!navigator.clipboard?.writeText) return false
    await navigator.clipboard.writeText(text)
    return true
  } catch {
    return false
  }
}
export async function shareLink(url: string) {
  if (!navigator.share) return false
  try {
    await navigator.share({ title: 'Orbit Ludo', url })
    return true
  } catch (e) {
    return (e as Error).name === 'AbortError'
  }
}

export function InviteLink({
  value,
  external,
  code = false,
  manual = false,
}: {
  value: string
  external?: (url: string) => Promise<boolean>
  code?: boolean
  manual?: boolean
}) {
  const field = useRef<HTMLInputElement>(null)
  const [status, report] = useState(manual ? 'select' : '')
  const [busy, setBusy] = useState(false)
  const label = code ? 'Room code' : 'Private link'
  function select() {
    const input = field.current
    input?.focus({ preventScroll: true })
    input?.select()
    input?.setSelectionRange(0, value.length)
  }
  async function copy() {
    select()
    if (await writeClipboard(value)) report('copied')
    else {
      select()
      report('select')
    }
  }
  return (
    <div className="inviteLink">
      <label>
        {label}
        <input
          aria-label={label}
          dir="ltr"
          ref={field}
          readOnly
          value={value}
          onFocus={(e) => e.target.select()}
          onClick={select}
        />
      </label>
      <div className="linkActions">
        <button className="back copyValue" onClick={copy}>
          {status === 'copied' ? <Check /> : <Copy />}
          {status === 'copied' ? 'Copied!' : 'Copy'}
        </button>
        {!code && navigator.share !== undefined && (
          <button
            className="back"
            onClick={async () => {
              if (!(await shareLink(value))) {
                report('select')
                select()
              }
            }}
          >
            <Share2 />
            Share
          </button>
        )}
        {!code && external && (
          <button
            className="back"
            disabled={busy}
            onClick={async () => {
              setBusy(true)
              try {
                if (!(await external(value))) {
                  select()
                  report('select')
                }
              } finally {
                setBusy(false)
              }
            }}
          >
            <ExternalLink />
            Open in browser
          </button>
        )}
        {(!external || code) && status === 'select' && (
          <button className="back" onClick={select}>
            <Link2 />
            Select all
          </button>
        )}
      </div>
      {status === 'select' && (
        <small role="status">Hold the selected text and choose Copy, or press Ctrl / ⌘ + C.</small>
      )}
    </div>
  )
}
