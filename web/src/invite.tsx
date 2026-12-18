import { Check, Copy, ExternalLink, Link2, Share2 } from 'lucide-react'
import { useRef, useState } from 'react'

type Label = (en: string, bn: string) => string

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
  l,
  external,
  code = false,
  manual = false,
}: {
  value: string
  l: Label
  external?: (url: string) => Promise<boolean>
  code?: boolean
  manual?: boolean
}) {
  const field = useRef<HTMLInputElement>(null)
  const [status, report] = useState(manual ? 'select' : '')
  const [busy, setBusy] = useState(false)
  const label = code ? l('Room code', 'রুম কোড') : l('Private link', 'ব্যক্তিগত লিংক')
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
          {status === 'copied' ? l('Copied!', 'কপি হয়েছে') : l('Copy', 'কপি')}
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
            {l('Share', 'শেয়ার')}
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
            {l('Open in browser', 'ব্রাউজারে খুলুন')}
          </button>
        )}
        {(!external || code) && status === 'select' && (
          <button className="back" onClick={select}>
            <Link2 />
            {l('Select all', 'সব বাছুন')}
          </button>
        )}
      </div>
      {status === 'select' && (
        <small role="status">
          {l(
            'Hold the selected text and choose Copy, or press Ctrl / ⌘ + C.',
            'লেখাটি চেপে ধরে কপি বাছুন অথবা Ctrl / ⌘ + C চাপুন।',
          )}
        </small>
      )}
    </div>
  )
}
