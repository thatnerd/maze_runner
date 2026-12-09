const test = require('node:test');
const assert = require('node:assert');
const MiniPy = require('../lib/pages/interpreter.js');
const { SimRobot, drive } = require('./robot_sim.js');
const mazes = require('./fixtures/mazes.json');

const NO_WALLS = {
  wall_ahead: false, wall_left: false, wall_right: false,
  visited_ahead: false, visited_left: false, visited_right: false,
  at_exit: false,
};

// Run source against fixed sensor readings; return the actions it asked for.
function actionsFor(source, senses = NO_WALLS, limit = 1000) {
  const run = MiniPy.run(MiniPy.compile(source), senses);
  const actions = [];
  let step = run.next();
  while (!step.done && actions.length < limit) {
    actions.push(step.value.action);
    step = run.next(senses);
  }
  return actions;
}

function errorFor(source, senses = NO_WALLS) {
  try {
    actionsFor(source, senses, 50);
  } catch (e) {
    assert.ok(e instanceof MiniPy.MiniPyError, `not a MiniPyError: ${e}`);
    return e;
  }
  assert.fail('expected an error for:\n' + source);
}

test('commands become actions, with their line numbers', () => {
  const run = MiniPy.run(MiniPy.compile('forward()\n\nturn_left()\nturn_right()'),
                         NO_WALLS);
  const seen = [];
  for (let s = run.next(); !s.done; s = run.next(NO_WALLS)) {
    seen.push([s.value.action, s.value.line]);
  }
  assert.deepStrictEqual(seen,
    [['forward', 1], ['turn_left', 3], ['turn_right', 4]]);
});

test('an empty or comment-only program does nothing', () => {
  assert.deepStrictEqual(actionsFor(''), []);
  assert.deepStrictEqual(actionsFor('# just a note\n\n   \n'), []);
});

test('for loops repeat, and range takes one to three values', () => {
  assert.strictEqual(actionsFor('for i in range(3):\n    forward()').length, 3);
  assert.strictEqual(actionsFor('for i in range(2, 5):\n    forward()').length, 3);
  assert.strictEqual(actionsFor('for i in range(10, 0, -3):\n    forward()').length, 4);
  assert.strictEqual(actionsFor('for i in range(0):\n    forward()').length, 0);
});

test('the loop variable can be used', () => {
  const actions = actionsFor(
    'for i in range(4):\n    for j in range(i):\n        forward()');
  assert.strictEqual(actions.length, 0 + 1 + 2 + 3);
});

test('while, break and continue', () => {
  const source = [
    'n = 0',
    'while True:',
    '    n += 1',
    '    if n == 2:',
    '        continue',
    '    if n > 4:',
    '        break',
    '    forward()',
  ].join('\n');
  assert.strictEqual(actionsFor(source).length, 3);
});

test('if, elif and else choose one branch', () => {
  const source = (x) => `x = ${x}\nif x < 0:\n    turn_left()\nelif x == 0:\n    forward()\nelse:\n    turn_right()`;
  assert.deepStrictEqual(actionsFor(source(-1)), ['turn_left']);
  assert.deepStrictEqual(actionsFor(source(0)), ['forward']);
  assert.deepStrictEqual(actionsFor(source(7)), ['turn_right']);
});

test('one-line bodies work', () => {
  assert.deepStrictEqual(actionsFor('if True: forward()\nwhile False: turn_left()'),
                         ['forward']);
});

test('arithmetic follows Python precedence and rounding', () => {
  const count = (expr) => actionsFor(`for i in range(${expr}):\n    forward()`).length;
  assert.strictEqual(count('2 + 3 * 4'), 14);
  assert.strictEqual(count('(2 + 3) * 4'), 20);
  assert.strictEqual(count('7 // 2'), 3);
  assert.strictEqual(count('-7 // 2 + 10'), 6);   // floors toward minus infinity
  assert.strictEqual(count('7 % 4'), 3);
  assert.strictEqual(count('-1 % 4'), 3);          // result takes the sign of 4
  assert.strictEqual(count('10 - 4 - 3'), 3);
  assert.strictEqual(count('--3'), 3);
});

test('augmented assignment', () => {
  const source = 'n = 1\nn += 4\nn *= 2\nn -= 7\nfor i in range(n):\n    forward()';
  assert.strictEqual(actionsFor(source).length, 3);
});

test('comparisons and logic', () => {
  const yes = (cond) => actionsFor(`if ${cond}:\n    forward()`).length === 1;
  assert.ok(yes('1 < 2 and 2 <= 2'));
  assert.ok(yes('not (3 < 2)'));
  assert.ok(yes('3 != 4'));
  assert.ok(yes('False or 5 >= 5'));
  assert.ok(!yes('1 > 2 or 2 > 3'));
  assert.ok(yes('1'));
  assert.ok(!yes('0'));
});

test('and/or stop early, so a command on the right is not run', () => {
  assert.deepStrictEqual(actionsFor('if False and wall_ahead():\n    forward()'), []);
});

test('sensing reads the latest robot reading', () => {
  const walled = { ...NO_WALLS, wall_ahead: true, visited_left: true };
  const source = [
    'if wall_ahead():', '    turn_left()',
    'if visited_left():', '    turn_right()',
    'if wall_right() or at_exit():', '    forward()',
  ].join('\n');
  assert.deepStrictEqual(actionsFor(source, walled), ['turn_left', 'turn_right']);
});

test('readings are refreshed by each action reply', () => {
  const run = MiniPy.run(MiniPy.compile(
    'turn_left()\nif wall_ahead():\n    forward()\nelse:\n    turn_right()'), NO_WALLS);
  assert.strictEqual(run.next().value.action, 'turn_left');
  assert.strictEqual(run.next({ ...NO_WALLS, wall_ahead: true }).value.action, 'forward');
});

test('functions take values, return results and may recurse', () => {
  const source = [
    'def twice(n):', '    return n * 2', '',
    'def fact(n):', '    if n <= 1:', '        return 1', '    return n * fact(n - 1)', '',
    'for i in range(twice(2) + fact(3)):', '    forward()',
  ].join('\n');
  assert.strictEqual(actionsFor(source).length, 10);
});

test('functions can move the robot', () => {
  const source = 'def square():\n    for i in range(4):\n        forward()\n        turn_right()\n\nsquare()\nsquare()';
  assert.strictEqual(actionsFor(source).length, 16);
});

test('assignment inside a function is local unless declared global', () => {
  const local = 'n = 1\ndef f():\n    n = 5\nf()\nfor i in range(n):\n    forward()';
  const shared = 'n = 1\ndef f():\n    global n\n    n = 5\nf()\nfor i in range(n):\n    forward()';
  assert.strictEqual(actionsFor(local).length, 1);
  assert.strictEqual(actionsFor(shared).length, 5);
});

test('lines inside parentheses may be split', () => {
  assert.strictEqual(actionsFor('if (1 < 2 and\n        2 < 3):\n    forward()').length, 1);
});

test('stopping early ends the program', () => {
  const run = MiniPy.run(MiniPy.compile('while True:\n    forward()'), NO_WALLS);
  assert.ok(!run.next().done);
  assert.ok(run.return().done);
  assert.ok(run.next().done);
});

// ---- Errors students are likely to make ----

const ERRORS = [
  ['missing colon', 'while True\n    forward()', 1, "':'"],
  ['missing indent', 'while True:\nforward()', 2, 'indent'],
  ['extra indent', 'forward()\n    forward()', 2, 'indent'],
  ['uneven unindent', 'if True:\n        forward()\n    forward()', 3, 'indent'],
  ['tab', 'if True:\n\tforward()', 2, 'tab'],
  ['unknown command with suggestion', 'forwrd()', 1, "Did you mean 'forward'"],
  ['unknown variable', 'for i in range(n):\n    forward()', 1, "'n'"],
  ['command without parentheses', 'forward', 1, 'forward()'],
  ['single = in a condition', 'if wall_ahead() = True:\n    forward()', 1, '=='],
  ['text', 'x = "hi"', 1, 'Text'],
  ['decimal', 'x = 1.5', 1, 'whole number'],
  ['print', 'print(3)', 1, 'print'],
  ['import', 'import os', 1, 'import'],
  ['break outside loop', 'break', 1, 'loop'],
  ['return outside function', 'return 1', 1, 'function'],
  ['wrong number of values', 'def f(a):\n    return a\nf(1, 2)', 3, 'takes 1'],
  ['chained comparison', 'if 1 < 2 < 3:\n    forward()', 1, 'chain'],
  ['wrong capitals', 'While True:\n    forward()', 1, "'while'"],
  ['True spelled wrong', 'while true:\n    forward()', 1, "'True'"],
  ['else if', 'if True:\n    forward()\nelse if False:\n    forward()', 3, 'elif'],
  ['lonely else', 'else:\n    forward()', 1, 'if'],
  ['divide by zero', 'x = 1 // 0', 1, 'zero'],
  ['slash', 'x = 4 / 2', 1, '//'],
  ['assign to a command', 'forward = 3', 1, 'command'],
  ['redefine a command', 'def forward():\n    turn_left()', 1, 'command'],
  ['using a command as a value', 'x = forward()', 1, 'value'],
  ['for without range', 'for i in 5:\n    forward()', 1, 'range'],
  ['range step zero', 'for i in range(0, 5, 0):\n    forward()', 1, 'zero'],
  ['unclosed parenthesis', 'if (True:\n    forward()', 1, 'parenthes'],
  ['stray closing parenthesis', 'forward())', 1, ')'],
  ['unknown symbol', 'x = 3 $ 4', 1, '$'],
  ['calling a number', 'x = 3\nx()', 2, 'x'],
  ['huge number', 'x = 99999999\nwhile True:\n    x = x * x', 3, 'big'],
];

for (const [name, source, line, fragment] of ERRORS) {
  test(`error: ${name}`, () => {
    const e = errorFor(source);
    assert.strictEqual(e.line, line, `line, message was: ${e.message}`);
    assert.ok(e.message.toLowerCase().includes(fragment.toLowerCase()),
              `"${e.message}" should mention "${fragment}"`);
    assert.strictEqual(String(e), `Line ${line}: ${e.message}`);
  });
}

test('syntax errors are found by compile, before anything runs', () => {
  assert.throws(() => MiniPy.compile('forward()\nwhile True\n'), MiniPy.MiniPyError);
});

test('a loop that never acts is stopped with a helpful message', () => {
  const e = errorFor('while True:\n    pass');
  assert.match(e.message, /without moving/);
});

test('a function that calls itself forever is stopped', () => {
  const e = errorFor('def f():\n    f()\nf()');
  assert.match(e.message, /itself|too many/i);
});

test('very deep recursion is reported, not a crash', () => {
  const e = errorFor('def f(n):\n    return f(n + 1) + 1\nf(0)');
  assert.ok(e instanceof MiniPy.MiniPyError);
});

test('format helper gives plain text for any error', () => {
  const e = errorFor('forwrd()');
  assert.strictEqual(MiniPy.formatError(e), String(e));
  assert.strictEqual(MiniPy.formatError(new Error('boom')), 'Something went wrong: boom');
});

// ---- Real programs against real mazes ----

const WALL_FOLLOWER = [
  'while not at_exit():',
  '    if not wall_right():',
  '        turn_right()',
  '        forward()',
  '    elif not wall_ahead():',
  '        forward()',
  '    else:',
  '        turn_left()',
].join('\n');

const SEARCH = [
  'def explore():',
  '    for i in range(4):',
  '        if not wall_ahead() and not visited_ahead():',
  '            forward()',
  '            explore()',
  '            turn_left()',
  '            turn_left()',
  '            forward()',
  '            turn_left()',
  '            turn_left()',
  '        turn_left()',
  '',
  'explore()',
].join('\n');

for (const kind of ['normal', 'loops']) {
  test(`wall follower reaches the exit in ${kind} mazes`, () => {
    mazes[kind].forEach((maze, n) => {
      const robot = new SimRobot(maze);
      drive(MiniPy, MiniPy.compile(WALL_FOLLOWER), robot);
      assert.ok(robot.finished, `${kind} maze ${n}`);
    });
  });
}

test('recursive search reaches the exit in every hard maze', () => {
  mazes.hard.forEach((maze, n) => {
    const robot = new SimRobot(maze);
    const actions = drive(MiniPy, MiniPy.compile(SEARCH), robot);
    assert.ok(robot.finished, `hard maze ${n}`);
    assert.ok(actions.length < 3000, `hard maze ${n}: ${actions.length} actions`);
  });
});

test('wall following usually fails in hard mazes', () => {
  const solved = mazes.hard.filter((maze) => {
    const robot = new SimRobot(maze);
    drive(MiniPy, MiniPy.compile(WALL_FOLLOWER), robot);
    return robot.finished;
  }).length;
  assert.ok(solved < mazes.hard.length, `${solved} of ${mazes.hard.length}`);
});
