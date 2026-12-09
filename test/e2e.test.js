// Starts the real server and drives it like phones do: real WebSockets, the
// real interpreter and the real program runner.
const test = require('node:test');
const assert = require('node:assert');
const fs = require('node:fs');
const net = require('node:net');
const path = require('node:path');
const { spawn } = require('node:child_process');

const MiniPy = require('../lib/pages/interpreter.js');
const { Connection } = require('../lib/pages/connection.js');
const { runProgram } = require('../lib/pages/runner.js');
const { DEFAULT_CODE } = require('../lib/pages/default_code.js');

const root = path.join(__dirname, '..');
const python = path.join(root, '.venv', 'bin', 'python');
const skip = fs.existsSync(python) ? false : 'no .venv to start the server with';

const WALL_FOLLOWER = [
  'while not at_exit():', '    if not wall_right():', '        turn_right()',
  '        forward()', '    elif not wall_ahead():', '        forward()',
  '    else:', '        turn_left()'].join('\n');

function freePort() {
  return new Promise((resolve) => {
    const probe = net.createServer().listen(0, () => {
      const { port } = probe.address();
      probe.close(() => resolve(port));
    });
  });
}

async function startServer() {
  const port = await freePort();
  const child = spawn(python, ['-m', 'script.serve', '--localhost', '--port',
    String(port), '--action-interval', '0'], { cwd: root, stdio: 'ignore' });
  for (let i = 0; i < 100; i++) {
    try {
      if ((await fetch(`http://127.0.0.1:${port}/status`)).ok) return { port, child };
    } catch { /* not up yet */ }
    await new Promise((r) => setTimeout(r, 50));
  }
  child.kill();
  throw new Error('server did not start');
}

async function phone(port) {
  const worlds = [];
  const connection = new Connection(`ws://127.0.0.1:${port}/ws`, WebSocket,
                                    { onWorld: (w) => worlds.push(w) });
  await connection.connect();
  const joined = await connection.request({ type: 'join' });
  return { connection, joined, worlds };
}

async function play({ connection }, code) {
  const program = MiniPy.compile(code);
  const launched = await connection.request({ type: 'launch' });
  return runProgram(MiniPy, program, launched.senses,
    (action) => connection.request({ type: 'action', action }), () => false);
}

const wait = (ms) => new Promise((r) => setTimeout(r, ms));
async function eventually(check, what) {
  for (let i = 0; i < 100; i++) {
    if (await check()) return;
    await wait(30);
  }
  assert.fail(`timed out waiting for ${what}`);
}

test('phones play against the real server', { skip }, async (t) => {
  const { port, child } = await startServer();
  t.after(() => child.kill());
  const status = async () => (await fetch(`http://127.0.0.1:${port}/status`)).json();

  await t.test('a wall follower reaches the exit and is ranked', async () => {
    const one = await phone(port);
    assert.deepStrictEqual(await play(one, WALL_FOLLOWER), { outcome: 'finished' });
    await eventually(() => one.worlds.some((w) => w.leaderboard.length === 1),
                     'the leaderboard');
    const entry = one.worlds.at(-1).leaderboard[0];
    assert.strictEqual(entry.name, one.joined.name);
    one.connection.close();
  });

  await t.test('two phones get different identities and both finish', async () => {
    const [a, b] = await Promise.all([phone(port), phone(port)]);
    assert.notStrictEqual(a.joined.name, b.joined.name);
    assert.notStrictEqual(a.joined.color, b.joined.color);
    const results = await Promise.all([play(a, WALL_FOLLOWER), play(b, WALL_FOLLOWER)]);
    assert.deepStrictEqual(results, [{ outcome: 'finished' }, { outcome: 'finished' }]);
    a.connection.close();
    b.connection.close();
  });

  await t.test('the starter code runs without errors', async () => {
    const p = await phone(port);
    const result = await play(p, DEFAULT_CODE);
    assert.notStrictEqual(result.outcome, 'error', String(result.error));
    p.connection.close();
  });

  await t.test('a robot disappears when its phone goes away', async () => {
    await eventually(async () => (await status()).robots === 0, 'earlier phones to leave');
    const p = await phone(port);
    assert.strictEqual((await status()).robots, 1);
    p.connection.close();
    await eventually(async () => (await status()).robots === 0, 'the robot to leave');
  });

  await t.test('stopping a running program stops the robot', async () => {
    const p = await phone(port);
    let stop = false;
    const program = MiniPy.compile('while True:\n    turn_left()');
    const launched = await p.connection.request({ type: 'launch' });
    let count = 0;
    const result = await runProgram(MiniPy, program, launched.senses, async (action) => {
      if (++count === 5) stop = true;
      return p.connection.request({ type: 'action', action });
    }, () => stop);
    assert.deepStrictEqual(result, { outcome: 'stopped' });
    const stopped = await p.connection.request({ type: 'stop' });
    assert.strictEqual(stopped.state, 'stopped');
    p.connection.close();
  });
});
