// Helpers for editing code on a phone: indenting, inserting, and keeping
// indentation when Enter is pressed. All functions take the whole text and
// the selection, and return the new text and selection. Nothing here touches
// the page, so it can be tested on its own.
(function (root, factory) {
  if (typeof module === 'object' && module.exports) module.exports = factory();
  else root.EditorTools = factory();
})(typeof self !== 'undefined' ? self : this, function () {
  'use strict';

  const INDENT = '    ';

  const lineStart = (text, pos) => (pos === 0 ? 0 : text.lastIndexOf('\n', pos - 1) + 1);
  const lineEnd = (text, pos) => {
    const found = text.indexOf('\n', pos);
    return found === -1 ? text.length : found;
  };

  // The lines a selection touches. A selection that ends right after a line
  // break does not include the line that follows.
  function touchedLines(text, start, end) {
    const first = lineStart(text, start);
    const last = end > start && text[end - 1] === '\n' ? end - 1 : end;
    const lines = [];
    let at = first;
    for (const line of text.slice(first, lineEnd(text, last)).split('\n')) {
      lines.push({ at, line });
      at += line.length + 1;
    }
    return { first, last: lineEnd(text, last), lines };
  }

  // Rewrite the touched lines with edit(line), and move the selection ends by
  // the sum of shift(line, position, lineStart) over those lines.
  function reindent(text, start, end, edit, shift) {
    const { first, last, lines } = touchedLines(text, start, end);
    const move = (pos) => lines.reduce(
      (moved, { at, line }) => moved + shift(line, pos, at), pos);
    return {
      text: text.slice(0, first) + lines.map(({ line }) => edit(line)).join('\n') + text.slice(last),
      start: move(start),
      end: move(end),
    };
  }

  function indentLines(text, start, end) {
    // Blank lines stay blank. The caret moves right for each indented line
    // that starts at or before it.
    return reindent(text, start, end,
      (line) => (line === '' ? line : INDENT + line),
      (line, pos, at) => (line !== '' && at <= pos ? INDENT.length : 0));
  }

  function outdentLines(text, start, end) {
    // Each line loses up to four spaces. The caret moves left by what was
    // removed before it, but never to before the start of its line.
    const removable = (line) =>
      Math.min(INDENT.length, line.length - line.trimStart().length);
    return reindent(text, start, end,
      (line) => line.slice(removable(line)),
      (line, pos, at) => -Math.min(removable(line), Math.max(0, pos - at)));
  }

  function insertAt(text, start, end, insert) {
    const caret = start + insert.length;
    return { text: text.slice(0, start) + insert + text.slice(end), start: caret, end: caret };
  }

  // What Enter should type: a line break plus the current indentation, and one
  // more level after a line ending in a colon.
  function newlineIndent(text, pos) {
    const before = text.slice(lineStart(text, pos), pos);
    const spaces = before.length - before.trimStart().length;
    const extra = before.trimEnd().endsWith(':') ? INDENT.length : 0;
    return '\n' + ' '.repeat(spaces + extra);
  }

  return { indentLines, outdentLines, insertAt, newlineIndent, INDENT };
});
