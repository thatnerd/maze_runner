// The phone page: connects to the maze, edits code, and runs it.
(function () {
  'use strict';
  const $ = (id) => document.getElementById(id);
  const CODE_KEY = 'maze_runner_code';
  const IDENTITY_KEY = 'maze_runner_identity';

  const store = {
    get(key) { try { return localStorage.getItem(key); } catch { return null; } },
    set(key, value) { try { localStorage.setItem(key, value); } catch { /* private mode */ } },
  };

  const state = {
    connection: null, id: null, maze: null, robots: [],
    running: false, stopRequested: false, reconnectTimer: null,
  };
  const code = $('code');
  const saved = store.get(CODE_KEY);
  code.value = saved !== null ? saved : DefaultCode.DEFAULT_CODE;

  const setStatus = (text) => { $('status').textContent = text; };
  const setError = (text) => { $('error').textContent = text; };

  function redraw() {
    if (!state.maze) return;
    drawMaze($('maze'), state.maze, mazeSize(window.innerWidth, window.innerHeight),
             state.robots, state.id);
  }

  function updateButtons() {
    const ready = state.id !== null;
    $('launch').disabled = !ready || state.running;
    $('stop').disabled = !state.running;
    $('reroll').disabled = !ready || state.running;
  }

  function setIdentity(name, color) {
    $('name').textContent = name;
    $('dot').style.background = color;
    store.set(IDENTITY_KEY, JSON.stringify({ name, color }));
  }

  // ---- Connection ----

  function onWorld(world) {
    state.robots = world.robots;
    const board = $('board');
    board.textContent = '';
    world.leaderboard.slice(0, 5).forEach((entry) => {
      const item = document.createElement('li');
      item.textContent = `${entry.name}: ${entry.moves} moves`;
      item.style.color = '#222';
      board.appendChild(item);
    });
    redraw();
  }

  function onClose() {
    state.connection = null;
    state.id = null;
    state.stopRequested = true;
    state.robots = [];
    setStatus('Disconnected. Reconnecting…');
    updateButtons();
    redraw();
    scheduleReconnect();
  }

  function scheduleReconnect() {
    if (state.reconnectTimer) return;
    state.reconnectTimer = setTimeout(() => {
      state.reconnectTimer = null;
      connect();
    }, 2000);
  }

  async function connect() {
    const scheme = location.protocol === 'https:' ? 'wss' : 'ws';
    const connection = new ConnectionModule.Connection(
      `${scheme}://${location.host}/ws`, WebSocket, { onWorld, onClose });
    try {
      await connection.connect();
    } catch {
      setStatus('Could not reach the maze. Trying again…');
      scheduleReconnect();
      return;
    }
    state.connection = connection;
    let identity = {};
    try { identity = JSON.parse(store.get(IDENTITY_KEY)) || {}; } catch { /* none saved */ }
    try {
      const joined = await connection.request(
        { type: 'join', name: identity.name, color: identity.color });
      state.id = joined.id;
      state.maze = joined.maze;
      setIdentity(joined.name, joined.color);
      setStatus('Ready. Edit the code, then press Launch.');
      redraw();
    } catch (e) {
      setStatus(e.message);
    }
    updateButtons();
  }

  // ---- Running the code ----

  async function launch() {
    const connection = state.connection;
    if (state.running || !connection || state.id === null) return;
    setError('');
    let program;
    try {
      program = MiniPy.compile(code.value);
    } catch (e) {
      setStatus('Your code has a mistake.');
      setError(MiniPy.formatError(e));
      return;
    }
    state.running = true;
    state.stopRequested = false;
    updateButtons();
    setStatus('Running…');
    let moves = 0;
    try {
      const launched = await connection.request({ type: 'launch' });
      const result = await Runner.runProgram(MiniPy, program, launched.senses,
        (action) => connection.request({ type: 'action', action })
          .then((reply) => { moves = reply.moves; return reply; }),
        () => state.stopRequested);
      await finish(connection, result, moves);
    } catch (e) {
      setStatus('Something went wrong.');
      setError(e.message);
    } finally {
      state.running = false;
      updateButtons();
    }
  }

  async function finish(connection, result, moves) {
    const messages = {
      finished: `🎉 You reached the exit in ${moves} moves!`,
      program_ended: "Your code finished, but the robot isn't at the exit. Change it and Launch again.",
      out_of_actions: 'Your robot ran out of actions. Can you find a shorter way?',
      stopped: 'Stopped.',
      connection_lost: 'The connection was lost. Press Launch again when it is back.',
    };
    if (result.outcome === 'error') {
      setStatus('Your code has a mistake.');
      setError(MiniPy.formatError(result.error));
    } else {
      setStatus(messages[result.outcome]);
    }
    // Tell the server the robot is done if it is still marked as running.
    if (['program_ended', 'stopped', 'error'].includes(result.outcome)) {
      try { await connection.request({ type: 'stop' }); } catch { /* disconnected */ }
    }
  }

  // ---- Editor ----

  function applyEdit(edit) {
    code.value = edit.text;
    code.setSelectionRange(edit.start, edit.end);
    store.set(CODE_KEY, code.value);
    code.focus();
  }

  const KEYS = ['forward()', 'turn_left()', 'turn_right()', 'wall_ahead()',
    'wall_left()', 'wall_right()', 'visited_ahead()', 'at_exit()', 'while ',
    'if ', 'else:', 'not ', 'and ', 'or ', ':'];

  function addKey(label, onPress, title) {
    const button = document.createElement('button');
    button.textContent = label;
    if (title) button.setAttribute('aria-label', title);
    // Keep the keyboard open: do not let the button take focus from the editor.
    button.addEventListener('mousedown', (e) => e.preventDefault());
    button.addEventListener('click', onPress);
    $('keys').appendChild(button);
  }

  addKey('⇥', () => applyEdit(EditorTools.indentLines(
    code.value, code.selectionStart, code.selectionEnd)), 'Indent');
  addKey('⇤', () => applyEdit(EditorTools.outdentLines(
    code.value, code.selectionStart, code.selectionEnd)), 'Outdent');
  KEYS.forEach((text) => addKey(text.trim(), () => applyEdit(EditorTools.insertAt(
    code.value, code.selectionStart, code.selectionEnd, text))));

  code.addEventListener('input', () => store.set(CODE_KEY, code.value));
  code.addEventListener('keydown', (e) => {
    if (e.key === 'Enter' && !e.shiftKey && !e.isComposing) {
      e.preventDefault();
      applyEdit(EditorTools.insertAt(code.value, code.selectionStart, code.selectionEnd,
        EditorTools.newlineIndent(code.value, code.selectionStart)));
    } else if (e.key === 'Tab') {
      e.preventDefault();
      applyEdit(EditorTools.insertAt(code.value, code.selectionStart, code.selectionEnd,
        EditorTools.INDENT));
    }
  });

  // ---- Buttons and start-up ----

  $('launch').addEventListener('click', launch);
  $('stop').addEventListener('click', () => { state.stopRequested = true; });
  $('reroll').addEventListener('click', async () => {
    try {
      const identity = await state.connection.request({ type: 'reroll' });
      setIdentity(identity.name, identity.color);
    } catch (e) {
      setError(e.message);
    }
  });
  $('reset').addEventListener('click', () => {
    if (confirm('Replace your code with the starter code?')) {
      code.value = DefaultCode.DEFAULT_CODE;
      store.set(CODE_KEY, code.value);
      setError('');
    }
  });
  window.addEventListener('resize', redraw);

  setInterval(async () => {
    if (!state.connection || state.running) return;
    const sent = performance.now();
    try {
      await state.connection.request({ type: 'ping', t: sent });
      $('net').textContent = `Connection: ${Math.round(performance.now() - sent)} ms`;
    } catch { /* the close handler deals with it */ }
  }, 3000);

  // Show the maze right away, before joining finishes.
  fetch('/maze.json').then((r) => r.json()).then((maze) => {
    if (!state.maze) { state.maze = maze; redraw(); }
  });
  connect();
})();
