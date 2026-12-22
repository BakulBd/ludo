import { reactions } from '../../shared/protocol.ts'
import './reactions.css'

// One picture set on every device, in the order of `reactions`. See docs/AUDIO.md for credits.
const pictures = [
  new URL('./emoji/joy.webp', import.meta.url),
  new URL('./emoji/fire.webp', import.meta.url),
  new URL('./emoji/clap.webp', import.meta.url),
  new URL('./emoji/scream.webp', import.meta.url),
  new URL('./emoji/broken.webp', import.meta.url),
  new URL('./emoji/party.webp', import.meta.url),
  new URL('./emoji/cool.webp', import.meta.url),
  new URL('./emoji/mind.webp', import.meta.url),
  new URL('./emoji/sob.webp', import.meta.url),
  new URL('./emoji/heart.webp', import.meta.url),
  new URL('./emoji/wink.webp', import.meta.url),
  new URL('./emoji/crown.webp', import.meta.url),
].map((url) => url.href)

// The alternative text is the emoji itself, so a missing picture still shows one.
export function Emoji({ i }: { i: number }) {
  return <img className="emoji" src={pictures[i]} alt={reactions[i]} draggable={false} />
}
const ready: HTMLImageElement[] = []
// Decode them before the first one is needed. A late picture would miss its sound.
export function warmEmojis() {
  if (ready.length) return
  for (const src of pictures) {
    const img = new Image()
    img.src = src
    void img.decode?.().catch(() => {})
    ready.push(img)
  }
}
