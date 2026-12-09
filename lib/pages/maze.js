// Draws a maze from the server's /maze.json onto a canvas.
// Each cell is a number with a bit set for every open side:
// north 1, east 2, south 4, west 8.
function drawMaze(canvas, maze, size) {
  const ratio = window.devicePixelRatio || 1;
  const margin = 6;
  const cell = Math.floor((size - 2 * margin) / Math.max(maze.width, maze.height));
  const width = cell * maze.width + 2 * margin;
  const height = cell * maze.height + 2 * margin;
  canvas.width = width * ratio;
  canvas.height = height * ratio;
  canvas.style.width = width + 'px';
  canvas.style.height = height + 'px';
  const ctx = canvas.getContext('2d');
  ctx.scale(ratio, ratio);
  ctx.fillStyle = '#fff';
  ctx.fillRect(0, 0, width, height);

  const square = ([x, y], color) => {
    ctx.fillStyle = color;
    ctx.fillRect(margin + x * cell + 2, margin + y * cell + 2, cell - 4, cell - 4);
  };
  square(maze.start, '#7bd88f');
  square(maze.exit, '#ff6b6b');

  ctx.strokeStyle = '#222';
  ctx.lineWidth = 2;
  ctx.lineCap = 'round';
  ctx.beginPath();
  maze.cells.forEach((row, y) => row.forEach((open, x) => {
    const left = margin + x * cell, top = margin + y * cell;
    // Only north and west walls are drawn here, plus the far edges, so
    // that a wall shared by two cells is drawn once.
    if (!(open & 1)) { ctx.moveTo(left, top); ctx.lineTo(left + cell, top); }
    if (!(open & 8)) { ctx.moveTo(left, top); ctx.lineTo(left, top + cell); }
    if (x === maze.width - 1 && !(open & 2)) {
      ctx.moveTo(left + cell, top); ctx.lineTo(left + cell, top + cell);
    }
    if (y === maze.height - 1 && !(open & 4)) {
      ctx.moveTo(left, top + cell); ctx.lineTo(left + cell, top + cell);
    }
  }));
  ctx.stroke();
}

// The largest square, in pixels, that leaves the maze fully visible. Sideways
// screens are short, so there the maze is limited by height and shares the
// width with a 200 px side panel (and a 1 em gap), as in phone.html.
function mazeSize(innerWidth, innerHeight) {
  const margin = 16, panel = 216, most = 600;
  const landscape = innerWidth > innerHeight;
  return Math.max(100, Math.min(most, landscape
    ? Math.min(innerHeight - margin, innerWidth - panel - margin)
    : innerWidth - margin));
}
if (typeof module !== 'undefined') module.exports = { mazeSize };
