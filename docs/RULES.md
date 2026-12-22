# Orbit Ludo rules

These are the house rules for this game. The host selects the mode, seats and switches before the match. The host settings freeze at start and carry over into rematches. Online settings can vary by player and change during a match as described in the Terms.

## Turn sequence

- Classic accepts two to four connected players. Two sit opposite. Teams needs all four. A random occupied seat goes first, then play proceeds clockwise past empty and ranked seats.
- Tap the die. In a standard match the server draws with Node crypto.randomInt(1,7). Quick opening is on by default. If a player's first two rolls both miss six, their own third is a guaranteed six. This is the only assisted result in standard play. A natural six ends that assistance. Turn it off for independent rolls throughout. A saved dice setting changes the chances of the faces, as described below.
- A six deploys one piece from the yard, consuming the roll, or advances one legal piece by six. The entry switch also permits deployment with one. Do not split, reverse or overshoot a roll.
- A six, capture or finish grants at most one extra roll. The latter two bonuses are independent switches. A non-six resets the six streak. A third consecutive six normally loses that roll alone and ends the turn. Earlier moves stand. The penalty can be disabled. An unusable six otherwise earns the extra roll. Other unusable rolls pass.
- Tap a legal piece to move it. All legal pieces share the same highlight. Players spot their own opportunities, with capture feedback only after a move. Turn on Preview before moving in Settings to see the path first, then confirm or tap its destination. Equal moves from the same position count as one choice for optional automatic play. Selecting a piece cancels automatic play.

## Route and capture

Red, yellow, green and blue start at ring indices 0, 13, 26 and 39. The 52-cell shared path is generated from one 13-coordinate quadrant. Yard progress is −1. Progress 0–50 follows the shared ring, 51–55 follows the five private cells and 56 finishes in the middle. Ring cells 0, 8, 13, 21, 26, 34, 39 and 47 are safe and marked by stars. Finishing requires an exact roll.

By default you can pass or land on occupied cells. The optional “Block passing over rival pairs” switch stops a move that would cross two or more pieces of a single rival color on a non-star ring cell. You can still land there, move off that cell, pass your own team or pass a star. This switch is independent of the capture rule. Sharing a star never captures. On any other shared track cell, only the arriving side attacks, and only when a piece lands. Moving away does not trigger a capture. Partners never capture each other.

With the default pair rule, count the arriving piece and all friendly pieces already on the destination. In Teams both colors on a side count together. In Classic each rival color is evaluated separately. An equal or larger attacking group sends all of that rival’s pieces back to their own yards. Smaller groups share the cell and earn no capture bonus. For example, a single blue landing on two greens leaves three pieces on the square. A second blue arriving while the first is still there returns both greens. Three defenders require three attackers. Taking multiple pieces counts each captured piece and grants at most one bonus roll.

Turning off the pair rule allows a lone piece to take any number of rivals on an unsafe cell. Each move always advances one piece.

## Winning

In Classic, the first player to finish all four wins. By default that player remains ranked first, while others continue for later places. Finishing removes the player from rotation without a bonus. The last remaining player takes the final place. The optional first-win house rule ends play after the winner. In that case no further finishers are invented.

Friendly online standings count completed games in which every participant rolled manually. Room settings and occasional automatic turns are allowed. Local play, test rounds, awarded victories and unfinished or abandoned games stay outside the seven-day leaderboard. Finishing first and leaving while the other players continue preserves the first-place result.

In Teams, red and green are A. Yellow and blue are B. Finish your own four first. On your turns after that, move only your partner's remaining pieces using their route, deployment and lane. A finish bonus may carry over. The first team home with eight wins immediately. A rematch needs a vote from every player still at the table and resets the match ID, opening assistance, pieces, timing, ranking, votes and captures. Players who left, or stayed away past the one-minute reconnect window, give up their seat instead of blocking it. Two remaining players are seated opposite each other. If too few remain for the mode (Teams needs four), the room returns to its lobby, where the same link admits new players.

## Clocks and return

Roll and move each have a fresh server deadline of 15, 30 (default) or 60 seconds with a bounded animation allowance. Connected players timing out get a server roll or the move the Hard computer would choose. If you disconnect, play continues to your seat. Allow up to five seconds for reconnection once per interruption before bot takeover. Subsequent bot turns proceed without repeating that pause. Deliberate leave during a match hands over directly. The bot weighs finishing, captures, safety from rivals behind it and pressure on rivals ahead, with the same dice and intent checks. The original guest can resume a live game with their cookie. Disconnected hosts have a 60-second grace period before leadership transfers. In a lobby the seat is released at that point. Active seats remain reserved even under bot control.

When everyone goes offline the game suspends, including a pending die. The default expiration is 15 minutes. A clean shutdown preserves remaining time. A crash recovery grants at least 15 seconds on a previously live, unpaused decision. The server never runs a chain of missed offline actions at startup.

## Movement and controls

Dice settle after 940 ms. A legal roll allows a move after 1,020 ms. A blocked roll or third-six penalty allows the next roll after 1,550 ms. The authoritative deadline starts after that wait. The optional automatic move waits 680 ms once a sole distinct choice is ready. A normal step takes 210 ms and a yard release takes 560 ms. The final step of a capture takes 305 ms. The victim flies for 1,040 ms, bounces for 228 ms and settles for 128 ms.

If a network delay delivers a roll and a move together, the board shows the roll first and then the move. It buffers at most two actions. Reconnecting, returning to the tab or starting a new match clears the buffer. The game server keeps the decision deadline throughout.

The board highlights every legal token. When there are multiple choices, match the number on a piece to its shortcut below the board. Stacked pieces on the same route share a single shortcut. Use + to bring out a piece. Tap a particular token on the board if several share that position. Turning off auto-move keeps the alternative button available for a forced move.

## Custom online matches

The admin can change a live room from the console. Match updates, sync and acknowledgements omit all weights, administrative revisions and private statistics. Only the setting for **Everyone** is sent to browsers, as a separate `dice` event, because games on one device roll in the browser. Interventions appear in the activity log. An awarded result is counted separately in the report. A dice edit preserves the public version and current decision clock. The player receives the next roll through normal gameplay.

Without a saved setting each player starts with equal odds. Pick a face and enter a percentage from 1 to 95 with at most two decimals. The other five faces share the remainder equally. For example, a 33% chance of six leaves 13.4% each for one through five. A chance such as 22.67% uses the closest weights that fit, at most 0.012 of a percent away. The panel shows the result. Alternatively, enter six relative weights from 0.1 to 100 with at most one decimal place. The server uses integer tickets to represent fractional weights exactly. The chance of a face is its weight divided by the total. Each face must retain at least 1% after normalisation. The server rejects impossible rows and removes legacy rows that could prevent entry or an exact finish. **Restore defaults** uses the saved personal setting for the player currently in that seat, then the setting for everyone, then equal chances. To use equal chances for this match even if a saved setting exists, choose **Equal** and apply. A roll already on the board stays unchanged. The quick opening still guarantees a six on the third roll if necessary.

The admin may exchange two connected players before anyone ranks. The pawns, scores, remaining time and pending roll stay with the colors. Live weights and per-player statistics move with the player. The players exchange control of those colors. Declaring a winner immediately ends a live match and replaces any provisional standings. Both partners win together in Teams. Completed results are final. A rematch keeps the current seating and clears any live edits.

**Future matches** applies to new games including rematches. **Everyone** covers online matches, vs Computer and Pass & play. A game on one device takes the setting with its first roll and keeps it until it ends. The browser remembers the last setting for games without a connection, and rolls with equal chances if it never received one. Personal settings are for online matches only and override the one for everyone. Removing a personal setting restores inheritance. A guest is identified by their browser session until it expires or is revoked. A Discord account uses a one-way identifier until removal. The saved table contains no display names or avatar URLs. Resetting future settings does not change a game in progress.

**Player statistics** counts the actual die after quick opening, including blocked rolls and third sixes. Bonus counts moves granting an extra turn. Automatic rolls include missed deadlines and disconnected seats. Partner assists credit the actor. Player counters reset for a new match. The aggregate chart includes all online rolls since instrumentation began.

## Pass & play

Two to four players share a device. Two teams still need four players. Use distinct names so everyone can tell whose turn it is. When people share a phone, the board stays fixed. Tap the die beside the active player’s name, outside the board, then tap a piece. With Preview enabled, tap its destination, the same piece again or the gold button to confirm. Pieces sharing the same move have a single shortcut. The same engine handles captures, assistance, rank order, bonus rolls, team handoff and winning. The browser draws the first seat and rolls with Web Crypto, rejecting excess values before taking a remainder. People and computers roll with the same dice setting for **Everyone** as online matches. There are no timeouts in this mode. Any seat can be a computer at Easy, Normal or Hard. Computers think for about half a second, wait while the game is paused or the tab is hidden, and never see future dice. Easy takes obvious captures and finishes and otherwise plays loosely. Normal sometimes takes the second-best move. Hard always takes its best-scored move. Once every person has finished, the computers stop and the remaining places go by pieces home, then distance travelled. The save includes the pending die. A local rematch is started on the shared screen without a network vote.

## Rule comparisons

The [public server implementation](https://raw.githubusercontent.com/rdravgroup/ludo-game/main/server/gameLogic.js) provides a comparison for the ring, safe indices and stack rules. [ludo_engine](https://github.com/SedemGarr/ludo_engine) documents progress and configurable assists. [Another implementation](https://github.com/rohit-0000/ludo/blob/main/README.md) describes continuing after first place. Orbit uses its own engine, color order, assistance, team and ranking rules. These settings do not imply exact parity with a particular commercial app.


## Sprint and results

Select Sprint in game rules to play with two pieces per color. All four colors use the same goal. A completed partner helps the other finish, so a pair wins with four pieces home in total. The board, dice and capture timing match the four-piece game. Older saves use four pieces.

In ranked Classic, players who finish keep their place and can follow the remaining turns. A rematch starts once every remaining human has voted. When at least half have voted, the rest have a limited time: 20 seconds if one player is missing, 40 if there are more. After that their seats are freed, first for waiting spectators in the order they asked, and the others go on. Computers always play again. A player can withdraw a vote while others decide. Votes apply to one match ID. A local rematch starts immediately.

A shared result card is generated on the device using only the winning colors, mode and number of captures. Its link is the public homepage. Room invitations are separate.
