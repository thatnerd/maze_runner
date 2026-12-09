// Draws a maze from the server's /maze.json onto a canvas.
// Each cell is a number with a bit set for every open side:
// north 1, east 2, south 4, west 8.
function drawMaze(canvas, maze, size, robots = [], selfId = null) {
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

  // Robots that have not started are not drawn, except your own. Yours goes
  // last so it is never hidden.
  const shown = robots.filter((r) => r.state !== 'ready' || r.id === selfId);
  shown.filter((r) => r.id !== selfId).forEach((r) => drawRobot(ctx, r, cell, margin, false));
  shown.filter((r) => r.id === selfId).forEach((r) => drawRobot(ctx, r, cell, margin, true));
}

function drawRobot(ctx, robot, cell, margin, isSelf) {
  const cx = margin + (robot.cell[0] + 0.5) * cell;
  const cy = margin + (robot.cell[1] + 0.5) * cell;
  const radius = cell * 0.32;
  ctx.beginPath();
  ctx.arc(cx, cy, radius, 0, 2 * Math.PI);
  ctx.fillStyle = robot.color;
  ctx.fill();
  ctx.lineWidth = isSelf ? 3 : 1.5;
  ctx.strokeStyle = isSelf ? '#000' : '#fff';
  ctx.stroke();
  // A small dark triangle shows which way the robot faces.
  const angle = [-Math.PI / 2, 0, Math.PI / 2, Math.PI][robot.heading];
  const tip = radius * 0.9, back = radius * 0.1, half = radius * 0.4;
  ctx.save();
  ctx.translate(cx, cy);
  ctx.rotate(angle);
  ctx.beginPath();
  ctx.moveTo(tip, 0);
  ctx.lineTo(back, -half);
  ctx.lineTo(back, half);
  ctx.closePath();
  ctx.fillStyle = '#222';
  ctx.fill();
  ctx.restore();
}

// The largest square, in pixels, that leaves the maze fully visible. Sideways
// screens are short, so there the maze is limited by height, and takes at most
// half the width so the controls fit beside it.
function mazeSize(innerWidth, innerHeight) {
  const margin = 16, most = 600;
  const landscape = innerWidth > innerHeight;
  return Math.max(100, Math.min(most, landscape
    ? Math.min(innerHeight - margin, Math.floor(innerWidth / 2) - margin)
    : innerWidth - margin));
}
if (typeof module !== 'undefined') module.exports = { mazeSize };
