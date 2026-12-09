const test = require('node:test');
const assert = require('node:assert');
const { Connection } = require('../lib/pages/connection.js');

class FakeSocket {
  constructor(url) {
    this.url = url;
    this.sent = [];
    FakeSocket.last = this;
    setTimeout(() => this.onopen && this.onopen(), 0);
  }
  send(text) { this.sent.push(JSON.parse(text)); }
  close() { this.onclose && this.onclose({}); }
  receive(message) { this.onmessage({ data: JSON.stringify(message) }); }
}

async function open(handlers = {}) {
  const connection = new Connection('ws://x/ws', FakeSocket, handlers);
  await connection.connect();
  return { connection, socket: FakeSocket.last };
}

test('replies answer requests in the order they were sent', async () => {
  const { connection, socket } = await open();
  const first = connection.request({ type: 'launch' });
  const second = connection.request({ type: 'stop' });
  assert.deepStrictEqual(socket.sent, [{ type: 'launch' }, { type: 'stop' }]);
  socket.receive({ type: 'launched' });
  socket.receive({ type: 'stopped' });
  assert.strictEqual((await first).type, 'launched');
  assert.strictEqual((await second).type, 'stopped');
});

test('world updates go to the handler, not to requests', async () => {
  const worlds = [];
  const { connection, socket } = await open({ onWorld: (w) => worlds.push(w) });
  const pending = connection.request({ type: 'launch' });
  socket.receive({ type: 'world', robots: [] });
  socket.receive({ type: 'launched' });
  assert.strictEqual((await pending).type, 'launched');
  assert.strictEqual(worlds.length, 1);
});

test('an error reply rejects only its own request', async () => {
  const { connection, socket } = await open();
  const bad = connection.request({ type: 'launch' });
  const good = connection.request({ type: 'ping', t: 1 });
  socket.receive({ type: 'error', message: 'Join the maze first.' });
  socket.receive({ type: 'pong', t: 1 });
  await assert.rejects(bad, /Join the maze first/);
  assert.strictEqual((await good).type, 'pong');
});

test('closing rejects waiting requests and tells the handler', async () => {
  let closed = 0;
  const { connection, socket } = await open({ onClose: () => closed++ });
  const pending = connection.request({ type: 'launch' });
  socket.close();
  await assert.rejects(pending, /connection/i);
  assert.strictEqual(closed, 1);
  await assert.rejects(connection.request({ type: 'launch' }), /connection/i);
});

test('connect fails if the socket errors before opening', async () => {
  class Broken { constructor() { setTimeout(() => this.onerror && this.onerror({}), 0); } }
  await assert.rejects(new Connection('ws://x', Broken).connect(), /connect/i);
});

test('unparseable messages are ignored', async () => {
  const { connection, socket } = await open();
  socket.onmessage({ data: 'not json' });
  const pending = connection.request({ type: 'ping' });
  socket.receive({ type: 'pong' });
  assert.strictEqual((await pending).type, 'pong');
});
