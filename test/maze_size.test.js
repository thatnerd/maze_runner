const test = require('node:test');
const assert = require('node:assert');
const { mazeSize } = require('../lib/pages/maze.js');

test('portrait phone is limited by width', () => {
  assert.strictEqual(mazeSize(390, 700), 374);
});

test('landscape phone is limited by height so the maze fits', () => {
  // iPhone-like: 750 x 330 visible. Maze plus margin must fit in the height.
  assert.strictEqual(mazeSize(750, 330), 314);
});

test('narrow landscape leaves half the width for the controls', () => {
  assert.strictEqual(mazeSize(480, 320), 224);
});

test('large screens are capped and tiny ones stay drawable', () => {
  assert.strictEqual(mazeSize(1400, 1000), 600);
  assert.strictEqual(mazeSize(1400, 700), 600);
  assert.strictEqual(mazeSize(100, 60), 100);
});
