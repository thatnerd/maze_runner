# Maze Runner design (draft for review)

A club fair booth: high school students scan a QR code, write a short script on
their phones, and watch their robot explore a maze on the big screen.

## Pieces

| Piece | Runs on | Job |
| --- | --- | --- |
| Server | the Mac (Python 3.11, aiohttp) | Holds the maze and robot positions, checks every move |
| Big screen | browser on the Mac | Draws maze, robots, QR code, finishers, club details |
| Phone page | student's browser | Code editor and mini-language interpreter (plain JavaScript) |

Student code never runs on the Mac. A phone can only send: join, launch,
forward, turn left, turn right, stop, re-roll name (and a ping). Each reply says whether
there is a wall or a visited cell ahead, left and right, and whether the robot
is at the exit.
Everything is served from the Mac.

## Mini-language

Valid Python syntax, small subset, implemented in `lib/pages/interpreter.js`.
It runs on the phone as a generator: it pauses at each robot action, the page
sends the action to the server, and the server's reply (what the robot now
senses) is handed back to resume it. The page sets the pace and can stop it at
any time.

- Statements: `while`, `for i in range(n)` (also two or three values), `if`/
  `elif`/`else` (also on one line), `break`, `continue`, `pass`, `def` with
  values and `return`, `global`, assignment, and `+=`, `-=`, `*=`
- Expressions: whole numbers, `True`/`False`, `+ - * // %`, comparisons (not
  chained), `and`/`or`/`not`, parentheses (a line may be split inside them)
- Comments
- Movement: `forward()`, `turn_left()`, `turn_right()`
- Sensing: `wall_ahead()`, `wall_left()`, `wall_right()`, `at_exit()`
- Memory: `visited_ahead()`, `visited_left()`, `visited_right()`: true if this
  robot has been in that neighboring cell since launch (false through a wall)
- Functions may call themselves (up to 400 deep), which allows backtracking
- Not available: `print()`, imports, strings, decimals, lists, classes
- Safety: no access to the page or network. A program that does 100,000 steps
  without moving the robot is stopped with an explanation.
- Errors name the line and use plain words. Common slips get a specific hint:
  a missing `:`, a single `=` in a condition, a command without `()`, wrong
  capitals (`While`), a misspelled command ("Did you mean 'forward'?"), `else if`.
- The phone editor must turn off autocapitalize, autocorrect and spellcheck,
  or phones will capitalize the start of each line.

## Default script

A short loop that moves and avoids walls but does not reliably reach the exit,
with commented hints. A complete wall follower is not given.

## Protocol

JSON messages over one WebSocket (`/ws`). Every message from a phone gets one
reply, in order. The server also pushes a `world` message (started robots and
the finisher list) to everyone, at most ten times a second.

| Phone sends | Reply |
| --- | --- |
| `join` (optional saved `name`, `color`) | `joined`: id, identity, maze, senses |
| `launch` | `launched`: senses |
| `action` (`forward`, `turn_left`, `turn_right`) | `result`: senses, bumped, state, moves |
| `stop`, `reroll`, `ping` | `stopped`, `identity`, `pong` |
| anything invalid | `error` with a message that is safe to show |

The server paces each robot to one action per interval (4 a second by default),
whatever the phone does. Messages over 4 KB close the connection.

## Student experience

- Random name and unique color, with a re-roll button. One robot per phone.
- Buttons to insert commands, indent and outdent.
- Launch, Stop, and "Reset to default code" (asks before replacing the code).
- Every launch starts at the beginning of the maze.
- Code, name and color are saved on the phone and survive reloads, Back, new
  mazes and server restarts. Private browsing may discard them.
- Leaving or reloading the page removes the robot (its finish, if any, stays on
  the list). The page reconnects by itself and gets the same name and color back
  if they are free; press Launch again.
- Not built yet: freezing the robot for 60 seconds when the screen locks. For now
  a locked screen that drops the connection removes the robot like leaving does.

## Game rules

- Shared start in the north-west corner, facing east. Robots pass through each
  other.
- Normal mode: the exit is a random cell on the east or south edge, so wall
  following works with or without loops.
- Hard mode: loops are always on and the exit is in the middle.
- About 15x15. One path between any two cells by default; host can add loops.
- `forward()` into a wall does not move the robot and is reported to the student.
- 4 actions per second (host adjustable), 30 robots.
- Finishers are ranked by fewest forward moves (turns are not counted).
- Each attempt is limited to 3000 actions (moves, turns and bumps),
  and the interpreter stops loops that never act.

## Host controls (Mac only)

New maze (ends the run), loops on/off, hard mode, pause, speed, kick a robot. No automatic
timers. A demo robot is optional, after the rest works.

## Security

- Listens only on the Mac's local network address and localhost.
- Refuses non-private source addresses and unexpected Host or Origin headers.
- Host controls and the big screen are accepted from localhost only.
- The server validates every message and limits size and rate.
- Plain HTTP, no join code, no personal data collected.
- Anyone on the same school network can reach the page, not only booth visitors.

## Layout and process

`lib/` server and pages, `script/` launch commands, `test/` unittest (Python)
and `node --test` (interpreter), `doc/`. Tests first. MIT license. Club details
live in a config file as placeholders.

## Status

Built: network check, maze generation, game rules, interpreter, protocol, phone
page (maze with robots, editor, Launch and Stop). Not built: big-screen maze and
robots, host controls, new maze and hard mode switches, the 60 second grace.

## Order of work

1. Network check (built): test at home, then at school.
2. Maze generation and movement rules.
3. Interpreter.
4. Server protocol, phone page, big screen, host controls.
5. Rehearsal with several real phones.
