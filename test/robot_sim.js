// A small stand-in for the server's robot rules, for testing the interpreter.
// Mazes use the /maze.json format: one number per cell, bit d set when the
// side in direction d (north 0, east 1, south 2, west 3) is open.
const DX = [0, 1, 0, -1];
const DY = [-1, 0, 1, 0];

class SimRobot {
  constructor(maze) {
    this.maze = maze;
    this.cell = maze.start.slice();
    this.heading = 1;
    this.visited = new Set([this.key(this.cell)]);
    this.actions = 0;
    this.moves = 0;
  }

  key(cell) { return cell[0] + ',' + cell[1]; }

  open(cell, direction) {
    return (this.maze.cells[cell[1]][cell[0]] >> direction & 1) === 1;
  }

  next(direction) {
    return [this.cell[0] + DX[direction], this.cell[1] + DY[direction]];
  }

  sense() {
    const result = { at_exit: this.key(this.cell) === this.key(this.maze.exit) };
    [['ahead', 0], ['left', 3], ['right', 1]].forEach(([side, turn]) => {
      const direction = (this.heading + turn) % 4;
      const open = this.open(this.cell, direction);
      result['wall_' + side] = !open;
      result['visited_' + side] =
        open && this.visited.has(this.key(this.next(direction)));
    });
    return result;
  }

  act(action) {
    this.actions += 1;
    if (action === 'turn_left') this.heading = (this.heading + 3) % 4;
    if (action === 'turn_right') this.heading = (this.heading + 1) % 4;
    if (action === 'forward' && this.open(this.cell, this.heading)) {
      this.cell = this.next(this.heading);
      this.visited.add(this.key(this.cell));
      this.moves += 1;
    }
    return this.sense();
  }

  get finished() { return this.sense().at_exit; }
}

// Run a compiled program against a robot like the phone will, one action at a
// time. Stops at the exit or after maxActions. Returns the list of actions.
function drive(MiniPy, program, robot, maxActions = 3000) {
  const run = MiniPy.run(program, robot.sense());
  const actions = [];
  let step = run.next();
  while (!step.done && actions.length < maxActions) {
    actions.push(step.value.action);
    const reply = robot.act(step.value.action);
    if (robot.finished) { run.return(); break; }
    step = run.next(reply);
  }
  return actions;
}

module.exports = { SimRobot, drive };
