import { Bot, ChevronDown, Flag, Smartphone, Star, UsersRound } from 'lucide-react'
import { steps } from '../../shared/how.ts'
import type { Rules } from '../../shared/game.ts'
import roll from './how/roll.webp'
import out from './how/out.webp'
import capture from './how/capture.webp'
import safe from './how/safe.webp'
import home from './how/home.webp'

const pictures = { roll, out, capture, safe, home }
/** Five pictures say what a new player needs. The rest is folded below. */
export function HowTo({ rules, guide }: { rules?: Rules; guide: boolean }) {
  return (
    <>
      <ol className="steps">
        {steps(rules).map(({ key, title, text }) => (
          <li key={key}>
            <img src={pictures[key]} width={480} height={360} alt="" />
            <div>
              <h3>{title}</h3>
              <p>{text}</p>
            </div>
          </li>
        ))}
      </ol>
      <details className="guideSections">
        <summary>
          All rules <ChevronDown aria-hidden="true" />
        </summary>
        <h3>
          <Star /> Captures and extra rolls
        </h3>
        <p>
          Two pieces of one color on a square protect each other. You can land beside them, and your second
          piece there captures both. A stack of three needs three attackers. Partners count together.
        </p>
        <p>
          A six, a capture or a finished piece earns one extra roll. A third six in a row is lost. By default,
          if your first two rolls miss six, your third is a six. After first place, the others play for rank.
        </p>
        <h3>
          <UsersRound /> Teams
        </h3>
        <p>
          Opposite colors are partners and cannot capture one another. Finish your pieces, then help your
          partner. Bring home eight pieces as a team, or four in Sprint.
        </p>
        <h3>
          <Smartphone /> {'Pass & play'}
        </h3>
        <p>
          Sharing a phone? Tap the die beside your name. The board stays still. Use Home to save and leave,
          and Resume local on this device to continue.
        </p>
        <h3>
          <Bot /> vs Computer
        </h3>
        <p>
          Works offline. Choose Easy, Normal or Hard, and switch any seat between a person and the computer.
        </p>
        <h3>
          <Flag /> Mute or report
        </h3>
        <p>
          Online, tap a player’s card or their picture in the chat. You can mute them for yourself or report
          them to the staff.
        </p>
        {guide && (
          <a href="/guide" target="_blank" rel="noopener">
            Read the guide with examples
          </a>
        )}
      </details>
    </>
  )
}
