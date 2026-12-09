const test = require('node:test');
const assert = require('node:assert');
const tools = require('../lib/pages/editor_tools.js');

test('indent adds four spaces to the line with the cursor', () => {
  const r = tools.indentLines('forward()\nturn_left()', 3, 3);
  assert.deepStrictEqual(r, { text: '    forward()\nturn_left()', start: 7, end: 7 });
});

test('indent covers every line touched by the selection', () => {
  const r = tools.indentLines('a\nb\nc', 0, 3);
  assert.strictEqual(r.text, '    a\n    b\nc');
  assert.deepStrictEqual([r.start, r.end], [4, 11]);
});

test('a selection ending at the start of a line leaves that line alone', () => {
  assert.strictEqual(tools.indentLines('a\nb', 0, 2).text, '    a\nb');
});

test('indent skips blank lines', () => {
  assert.strictEqual(tools.indentLines('a\n\nb', 0, 4).text, '    a\n\n    b');
});

test('outdent removes up to four spaces', () => {
  const r = tools.outdentLines('        a\n  b\nc', 0, 14);
  assert.strictEqual(r.text, '    a\nb\nc');
});

test('outdent keeps the cursor on the same character', () => {
  const r = tools.outdentLines('    abc', 6, 6);
  assert.deepStrictEqual(r, { text: 'abc', start: 2, end: 2 });
});

test('outdent never moves the cursor before the line start', () => {
  const r = tools.outdentLines('a\n    b', 3, 3);
  assert.deepStrictEqual(r, { text: 'a\nb', start: 2, end: 2 });
});

test('insert replaces the selection and puts the cursor after the text', () => {
  const r = tools.insertAt('turn()', 4, 4, 'left');
  assert.deepStrictEqual(r, { text: 'turnleft()', start: 8, end: 8 });
  assert.strictEqual(tools.insertAt('abc', 0, 3, 'x').text, 'x');
});

test('Enter keeps the indentation of the current line', () => {
  assert.strictEqual(tools.newlineIndent('    forward()', 13), '\n    ');
});

test('Enter after a colon indents one level deeper', () => {
  assert.strictEqual(tools.newlineIndent('while True:', 11), '\n    ');
  assert.strictEqual(tools.newlineIndent('    if x:  ', 10), '\n        ');
});

test('Enter in the middle of a line only looks at the text before the cursor', () => {
  assert.strictEqual(tools.newlineIndent('while x: forward()', 8), '\n    ');
  assert.strictEqual(tools.newlineIndent('while x: forward()', 4), '\n');
});

test('Enter on the first line with no indent adds no spaces', () => {
  assert.strictEqual(tools.newlineIndent('', 0), '\n');
});
