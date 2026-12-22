# Graphics

How the 3D board gets its look without heating a phone.

## The idea

Almost everything on a Ludo board stands still. The table is therefore lit slowly and carefully once, stored as one picture, and reused. Only pieces, their shadows, the turn light and short effects are drawn while playing. An idle board draws nothing at all.

## Parts

| Part        | File                             | What it does                                                                                                                                                     |
| ----------- | -------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Studio      | `web/src/studio.ts`, `studio()`  | A small photo studio made in code: softbox, strip light, rim light and a dim violet room. The board, pieces and die all reflect it                               |
| Table light | `web/src/studio.ts`, `TableBake` | Renders the table up to 48 times with a slightly different light and camera, then averages the results. This gives soft shadows, shaded corners and smooth edges |
| Materials   | `web/src/models.ts`              | Glazed ceramic tiles, enamel homes with real bowls, brushed brass, navy lacquer, lacquered pieces, a die with really carved dots                                 |
| Turn light  | `web/src/models.ts`, `turnRim()` | The rim of the active home and its color on the tiles around it, in one transparent picture                                                                      |
| Flashes     | `web/src/scene.tsx`, `Sparks`    | A short light on a capture and on arrival at home                                                                                                                |
| Colors      | Khronos Neutral tone mapping     | Keeps red, yellow, green and blue strong under bright light                                                                                                      |

## How the table light runs

1. Shaders are prepared first. The 2D board stays on screen until then.
2. Two passes make the first picture. One more pass follows per screen refresh.
3. Passes wait while a piece moves. The one exception is the center, which opens while the first piece is on its way home.
4. After the last pass the working memory is released and drawing stops. The canvas then has a `data-baked` attribute with the number of passes and the time they took.
5. The table is lit again only if its size, the view, the seat rotation or the center changes.

Battery saver and reduced effects use 14 passes. A device that needs over 70 ms per pass on average stops after about 0.6 seconds of work. Its next picture has a rest between passes, so taps still work. A single hiccup changes nothing. A device without a graphics chip gets a single plain pass with one soft shadow and one glossy layer, at about 1000 pixels. After a resize it waits until the view is still, so it draws only once.

## How the die moves

The server picks the number. The throw only shows it.

1. `scripts/throws.ts` simulates 560,000 throws of a cube with gravity, bounce, friction and the walls of the tray, and keeps sixteen good ones that differ the most. Each becomes a few numbers in `web/src/throws-data.ts`: the time, the speed and the spin between two contacts.
2. A cube turns at a constant speed in free flight. `web/src/throws.ts` therefore plays a throw as exact curves, equally smooth at every frame rate. The mirror image and the four sides of the table make 128 throws.
3. The time of the roll alone picks the throw. All screens show the same one and it gives no hint about the number. The sides of the cube are arranged so that the number of the server lands on top after 940 ms. Until about 730 ms another side is still on top.
4. Your own tap lifts the die at once (`web/src/die-motion.ts`). It flows into the throw when the answer arrives, and lies down again if the roll is refused, the connection breaks or no answer comes for 2.5 seconds.
5. The shadow under the die gets smaller and darker as it lands. The 2D die shows the same throw from above.

`npm run test:tap` checks the tap with a slow, refused, lost and doubled roll. The unit tests check all 128 throws at 240 pictures a second: no corner below the table, never outside the tray or the canvas, no jump, and the right number at the end.

## Limits

- At most 14 draw calls while a piece moves and 17 during a capture. `npm run test:render` checks this, that a capture never lights the table again, and that an idle board stops drawing.
- Heat and slow devices are handled in `web/src/quality.ts`: frame rate first, effects second, resolution last.
- A new effect stays only if it can be seen at phone size. A mirror image under each piece was tried and removed for this reason.

## Measuring a device

Open the game with `?diagnostics`, start a match and press **Graphics test**. It shows the graphics chip, picture size, table light time, the time for one frame, and how much of it each part takes. Nothing is sent anywhere. Run it twice and ignore the first result, because the chip may still be at a low clock speed.
