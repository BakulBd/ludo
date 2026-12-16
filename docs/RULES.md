# Orbit Ludo rules

These are the house rules for this game. The host selects the mode, seats and switches before the match. The settings freeze at start and carry over into rematches.

## Turn sequence

- Classic accepts two to four connected players. Two sit opposite. Teams needs all four. A random occupied seat goes first, then play proceeds clockwise past empty and ranked seats.
- Tap the die. The server draws with Node crypto.randomInt(1,7). Quick opening is on by default. If a player's first two rolls both miss six, their own third is a guaranteed six. This is the only assisted result. A natural six ends that assistance. Turn it off for independent fair rolls throughout.
- A six deploys one piece from the yard, consuming the roll, or advances one legal piece by six. The entry switch also permits deployment with one. Do not split, reverse or overshoot a roll.
- A six, capture or finish grants at most one extra roll. The latter two bonuses are independent switches. A non-six resets the six streak. A third consecutive six normally loses that roll alone and ends the turn. Earlier moves stand. The penalty can be disabled. An unusable six otherwise earns the extra roll. Other unusable rolls pass.
- Tap a legal piece to preview, then confirm or tap its destination. Equal moves from the same position count as one choice for optional automatic play. Selecting a piece cancels automatic play.

## Route and capture

Red, yellow, green and blue start at ring indices 0, 13, 26 and 39. The 52-cell shared path is generated from one 13-coordinate quadrant. Yard progress is −1. Progress 0–50 follows the shared ring, 51–55 follows the five private cells and 56 finishes in the middle. Ring cells 0, 8, 13, 21, 26, 34, 39 and 47 are safe and marked by stars. Finishing requires an exact roll.

Only landing captures. All players can share safe cells. Partners never capture one another. With pair protection on, an unsafe cell occupied by two or more enemy pieces is unavailable as a destination, including a mixed stack of partners. Passing is allowed. A single enemy returns to its yard. With protection off, landing returns the entire enemy stack. There are no split moves or moving pairs as a single piece.

## Winning

In Classic, the first player to finish all four wins. By default that player remains ranked first, while others continue for later places. Finishing removes the player from rotation without a bonus. The last remaining player takes the final place. Disable ranking to end immediately at the first win.

In Teams, red and green are A. Yellow and blue are B. Finish your own four first. On your turns after that, move only your partner's remaining pieces using their route, deployment and lane. A finish bonus may carry over. The first team home with eight wins immediately. A rematch requires all seats' consent and resets the match ID, opening assistance, pieces, timing, ranking, votes and captures.

## Clocks and return

Roll and move each have a fresh server deadline of 15, 30 (default) or 60 seconds with a bounded animation allowance. Connected players timing out get a server roll or the first legal piece in stable order. If you disconnect, play continues to your seat. Allow up to five seconds for reconnection once per interruption before bot takeover. Subsequent bot turns proceed without repeating that pause. Deliberate leave during a match hands over directly. A bot prioritizes finishing, captures and safety with the same dice and intent checks. The original guest can resume a live game with their cookie. Disconnected hosts have a 60-second grace period before leadership transfers. In a lobby the seat is released at that point. Active seats remain reserved even under bot control.

When everyone goes offline the game suspends, including a pending die. The default expiration is 15 minutes. A clean shutdown preserves remaining time. A crash recovery grants at least 15 seconds on a previously live, unpaused decision. The server never runs a chain of missed offline actions at startup.

## Pass & play

Two to four players share a device. Two teams still need four players. Use distinct names so everyone can tell whose turn it is. The board stays fixed. The same engine handles captures, assistance, rank order, bonus rolls, team handoff and winning. The browser draws the first seat and rolls with Web Crypto, rejecting excess values before taking a remainder. There are no timeouts or bots in this mode. The save includes the pending die. A local rematch is started on the shared screen without a network vote.

## Rule comparisons

The [public server implementation](https://raw.githubusercontent.com/rdravgroup/ludo-game/main/server/gameLogic.js) provides a comparison for the ring, safe indices and stack rules. [ludo_engine](https://github.com/SedemGarr/ludo_engine) documents progress and configurable assists. [Another implementation](https://github.com/rohit-0000/ludo/blob/main/README.md) describes continuing after first place. Orbit uses its own engine, color order, assistance, team and ranking rules. These settings do not imply exact parity with a particular commercial app.
