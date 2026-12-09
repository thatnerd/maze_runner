const test = require('node:test');
const assert = require('node:assert');
const MiniPy = require('../lib/pages/interpreter.js');
const { DEFAULT_CODE } = require('../lib/pages/default_code.js');
const { SimRobot, drive } = require('./robot_sim.js');
const mazes = require('./fixtures/mazes.json');

test('the starter code is valid', () => {
  assert.doesNotThrow(() => MiniPy.compile(DEFAULT_CODE));
});

test('the starter code is a start, not a solution', () => {
  const all = [...mazes.normal, ...mazes.loops];
  let solved = 0;
  for (const maze of all) {
    const robot = new SimRobot(maze);
    drive(MiniPy, MiniPy.compile(DEFAULT_CODE), robot);
    if (robot.finished) solved += 1;
  }
  assert.ok(solved <= all.length / 4, `solved ${solved} of ${all.length}`);
});

test('the starter code gives the robot something to do in every maze', () => {
  for (const maze of mazes.normal) {
    const robot = new SimRobot(maze);
    const actions = drive(MiniPy, MiniPy.compile(DEFAULT_CODE), robot, 200);
    assert.ok(actions.length > 0 && robot.moves > 0);
  }
});
