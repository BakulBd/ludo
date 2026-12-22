import { defaults, type Rules } from './game.ts'

export type Step = { key: 'roll' | 'out' | 'capture' | 'safe' | 'home'; title: string; text: string }
/** The game in five sentences, for the help window and the public guide. Follows the rules of the room. */
export function steps(rules: Rules = defaults): Step[] {
  return [
    { key: 'roll', title: 'Roll', text: 'Tap the die when it is your turn.' },
    {
      key: 'out',
      title: 'Come out',
      text: (rules.one ? 'A 1 or a 6' : 'A six') + ' brings a piece out of your yard.',
    },
    {
      key: 'capture',
      title: 'Capture',
      text:
        'Land on a single rival to send it back to its yard.' +
        (rules.capture ? ' You get another roll.' : ''),
    },
    { key: 'safe', title: 'Stay safe', text: 'Nobody can capture you on a star.' },
    {
      key: 'home',
      title: 'Get home',
      text:
        'Bring ' +
        (rules.sprint ? 'both' : 'all four') +
        ' pieces to the center. The last roll must be exact.',
    },
  ]
}
