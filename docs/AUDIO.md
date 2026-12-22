# Sound and emojis

## Recordings

These [CC0](https://creativecommons.org/publicdomain/zero/1.0/) recordings from Freesound are trimmed, set to an even level, converted to mono MP3 and bundled for offline playback. No requests are sent to Freesound during play.

| Used for        | Recording                                                                                                  | Changes                                 |
| --------------- | ---------------------------------------------------------------------------------------------------------- | --------------------------------------- |
| 😂              | [Female laugh by OwlStorm](https://freesound.org/people/OwlStorm/sounds/151223/)                           | Trimmed                                 |
| 🔥              | [red whoosh gladiator 04 by martian](https://freesound.org/people/martian/sounds/178886/)                  | Trimmed, less rumble                    |
| 👏              | [Hand Claps by Jofae](https://freesound.org/people/Jofae/sounds/362954/)                                   | Shorter intervals                       |
| 😱              | [Gasp 1 with surprise by jayfrosting](https://freesound.org/people/jayfrosting/sounds/333412/)             | Quicker attack                          |
| 💔              | [Small Crack by eben-frostey](https://freesound.org/people/eben-frostey/sounds/608677/)                    | Trimmed, two falling notes              |
| 🎉              | [yay! by Reitanna](https://freesound.org/people/Reitanna/sounds/235122/)                                   | Trimmed                                 |
| 😎              | [Finger snap by banan\_](https://freesound.org/people/banan_/sounds/387082/)                               | Trimmed, two low notes                  |
| 🤯              | [Short Explosion by animationIsaac](https://freesound.org/people/animationIsaac/sounds/207322/)            | Trimmed, less rumble                    |
| 😭              | [Tiny Alien Sobbing by Mastersoundboy2005](https://freesound.org/people/Mastersoundboy2005/sounds/763344/) | Trimmed                                 |
| ❤️              | [Single Heartbeat Clean by Lunardrive](https://freesound.org/people/Lunardrive/sounds/22440/)              | Two beats, overtones for small speakers |
| 😜              | [BlowingRaspberry by flowerdove2168](https://freesound.org/people/flowerdove2168/sounds/466900/)           | Trimmed                                 |
| 👑              | [Tada Fanfare A by plasterbrain](https://freesound.org/people/plasterbrain/sounds/397355/)                 | Trimmed                                 |
| Steps, landings | [Ceramic Cup Hit by johnnydekk](https://freesound.org/people/johnnydekk/sounds/615308/)                    | Trimmed                                 |
| Captures        | [Ceramic Tink by OwlStorm](https://freesound.org/people/OwlStorm/sounds/209014/)                           | Trimmed                                 |

More recordings of the table come from [Casino Audio 1.1 by Kenney](https://kenney.nl/assets/casino-audio), also CC0. They are trimmed, pitched to match the ceramic, set to an even level and saved as mono MP3.

| File in `web/src/audio`   | Used for                     | Recording in the pack                            |
| ------------------------- | ---------------------------- | ------------------------------------------------ |
| `tap-2`, `tap-3`, `tap-4` | Steps, landings, soft knocks | `chips-collide-2`, `chips-stack-5`, `chip-lay-1` |
| `clink-2`, `clink-3`      | Captures                     | `chips-collide-3`, `chips-stack-6`               |
| `die-1` to `die-4`        | Knocks of the die            | `die-throw-1` to `die-throw-4`                   |

The same recording never plays twice in a row.

Everything else is generated: the felt thud under each step, the turn and chat notices, the music at the end, and the short sounds for three sixes, no move, a piece coming out and a safe star. If a recording cannot be decoded, a generated sound takes its place.

## Emoji pictures

The twelve reactions use the 3D style of [Fluent Emoji](https://github.com/microsoft/fluentui-emoji) by Microsoft under the MIT license, scaled to 256 pixels as WebP, about 80 KB together. They load when a match starts, not on the home page. They look the same on every device. If a picture is missing, the emoji of the device appears.

> MIT License. Copyright (c) Microsoft Corporation. Permission is hereby granted, free of charge, to any person obtaining a copy of this software and associated documentation files (the "Software"), to deal in the Software without restriction, including without limitation the rights to use, copy, modify, merge, publish, distribute, sublicense, and/or sell copies of the Software, and to permit persons to whom the Software is furnished to do so, subject to the following conditions: The above copyright notice and this permission notice shall be included in all copies or substantial portions of the Software. THE SOFTWARE IS PROVIDED "AS IS", WITHOUT WARRANTY OF ANY KIND, EXPRESS OR IMPLIED, INCLUDING BUT NOT LIMITED TO THE WARRANTIES OF MERCHANTABILITY, FITNESS FOR A PARTICULAR PURPOSE AND NONINFRINGEMENT. IN NO EVENT SHALL THE AUTHORS OR COPYRIGHT HOLDERS BE LIABLE FOR ANY CLAIM, DAMAGES OR OTHER LIABILITY, WHETHER IN AN ACTION OF CONTRACT, TORT OR OTHERWISE, ARISING FROM, OUT OF OR IN CONNECTION WITH THE SOFTWARE OR THE USE OR OTHER DEALINGS IN THE SOFTWARE.

## One beat

`onBeat()` in `web/src/sound.ts` starts every reaction and turn notice. It asks the device how long its speaker needs and starts the sound that much earlier. If there is no time for that, the picture and vibration wait up to 0.12 seconds instead. Moves and dice are scheduled ahead on the audio clock with the same correction, up to 0.3 seconds for wireless headphones.

The die, the steps, the capture and their sounds share the times in `shared/timing.ts`. Each throw of the die has its own knocks. `knocks()` in `web/src/throws.ts` gives their times and strengths, and the sound and the vibration both follow them. The phone feels the last two bounces of your own die, then the landing. `npm run test:sound` listens to the real output with a fast and a slow simulated speaker and allows two frames of difference at most. It cannot measure a real speaker. Some devices report no delay, and only a recording of the phone can show that.

## The mix

- A sound comes from the side of the board where its player sits, with a small room echo.
- A capture, a piece reaching home and the end of a match lower the reactions for a moment.
- Each seat has one active reaction. A new one replaces the old one. Several seats at once share the volume, and a limiter prevents distortion.
- Winners, spectators and shared phones hear a fanfare at the end. The other players hear a short, calm tune.
- A reaction that arrives while a dialog covers the board appears when the dialog closes, for up to 15 seconds.

On browsers that support vibration, turn on Vibration in Settings. The phone responds to your own actions and captures of your pieces. A chat or reaction tap cannot interrupt a capture pattern. Sound and vibration have separate switches.
