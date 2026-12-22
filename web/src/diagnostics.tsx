import { useState } from 'react'
import type { Bench } from './bench.ts'
import { step } from './frames.ts'

type Host = Window & { orbitBench?: () => Promise<Bench>; orbitDiagnostics?: () => object }
// Opened with ?diagnostics on a test device. Nothing here is sent anywhere.
export default function Diagnostics() {
  const [text, set] = useState('')
  const [busy, work] = useState(false)
  async function run() {
    const host = window as Host
    if (!host.orbitBench) return set('Start a match with the 3D board, then test again.')
    work(true)
    try {
      const { costs, ...rest } = await host.orbitBench()
      const lines = {
        ...rest,
        ...Object.fromEntries(Object.entries(costs).map(([name, ms]) => ['  ' + name, ms])),
        'quality step': step(),
        ...host.orbitDiagnostics?.(),
      }
      set(
        Object.entries(lines)
          .map(([key, value]) => key + ': ' + (typeof value === 'number' ? +value.toFixed(2) : value))
          .join('\n'),
      )
    } catch (e) {
      set(String(e))
    }
    work(false)
  }
  return (
    <div className="diagnostics">
      <button type="button" disabled={busy} onClick={() => void run()}>
        {busy ? 'Testing…' : 'Graphics test'}
      </button>
      {text && <pre>{text}</pre>}
    </div>
  )
}
