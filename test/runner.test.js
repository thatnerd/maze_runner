const test = require('node:test');
const assert = require('node:assert');
const MiniPy = require('../lib/pages/interpreter.js');
const { runProgram } = require('../lib/pages/runner.js');
const { SimRobot } = require('./robot_sim.js');
const mazes = require('./fixtures/mazes.json');

// Stands in for the server: applies the action and reports the new state.
function server(robot, limit = 3000) {
  const calls = [];
  const send = async (action) => {
    calls.push(action);
    const senses = robot.act(action);
    const state = robot.finished ? 'finished'
      : robot.actions >= limit ? 'out_of_actions' : 'running';
    return { ...senses, bumped: false, state, moves: robot.moves };
  };
  return { send, calls };
}

const WALL_FOLLOWER = [
  'while not at_exit():', '    if not wall_right():', '        turn_right()',
  '        forward()', '    elif not wall_ahead():', '        forward()',
  '    else:', '        turn_left()'].join('\n');

const run = (source, robot, send, isStopped = () => false, onStep) =>
  runProgram(MiniPy, MiniPy.compile(source), robot.sense(), send, isStopped, onStep);

test('a program that reaches the exit ends as finished', async () => {
  const robot = new SimRobot(mazes.normal[0]);
  const { send } = server(robot);
  assert.deepStrictEqual(await run(WALL_FOLLOWER, robot, send), { outcome: 'finished' });
});

test('a program that ends away from the exit says so', async () => {
  const robot = new SimRobot(mazes.normal[0]);
  const { send, calls } = server(robot);
  const result = await run('forward()\nturn_left()', robot, send);
  assert.deepStrictEqual(result, { outcome: 'program_ended' });
  assert.deepStrictEqual(calls, ['forward', 'turn_left']);
});

test('stopping takes effect before the next action', async () => {
  const robot = new SimRobot(mazes.normal[0]);
  const { send, calls } = server(robot);
  let stop = false;
  const result = await run('while True:\n    turn_left()', robot,
    async (action) => { const r = await send(action); stop = calls.length >= 3; return r; },
    () => stop);
  assert.deepStrictEqual(result, { outcome: 'stopped' });
  assert.strictEqual(calls.length, 3);
});

test('the server ending the attempt ends the program', async () => {
  const robot = new SimRobot(mazes.normal[0]);
  const { send, calls } = server(robot, 5);
  const result = await run('while True:\n    turn_left()', robot, send);
  assert.deepStrictEqual(result, { outcome: 'out_of_actions' });
  assert.strictEqual(calls.length, 5);
});

test('a mistake while running is reported with its line', async () => {
  const robot = new SimRobot(mazes.normal[0]);
  const { send, calls } = server(robot);
  const result = await run('forward()\nx = turn_left()', robot, send);
  assert.strictEqual(result.outcome, 'error');
  assert.strictEqual(result.error.line, 2);
  assert.deepStrictEqual(calls, ['forward', 'turn_left']);
});

test('losing the connection ends the program quietly', async () => {
  const robot = new SimRobot(mazes.normal[0]);
  const result = await run('while True:\n    forward()', robot,
    async () => { throw new Error('socket closed'); });
  assert.strictEqual(result.outcome, 'connection_lost');
  assert.strictEqual(result.message, 'socket closed');
});

test('the line about to run is reported before each action', async () => {
  const robot = new SimRobot(mazes.normal[0]);
  const { send } = server(robot);
  const lines = [];
  await run('forward()\n\nturn_left()', robot, send, () => false,
            (step) => lines.push(step.line));
  assert.deepStrictEqual(lines, [1, 3]);
});

test('a mistake in the code is found when compiling, before launching', () => {
  assert.throws(() => MiniPy.compile('while True\n    forward()'), MiniPy.MiniPyError);
});
