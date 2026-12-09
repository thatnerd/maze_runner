// MiniPy: a small, safe subset of Python for steering a robot.
//
// Student code never touches the page or the server. It can only ask the robot
// to move, and read what the robot can sense.
//
//   const program = MiniPy.compile(source);        // throws MiniPyError
//   const run = MiniPy.run(program, senses);       // a generator
//   let step = run.next();                         // {value: {action, line}}
//   step = run.next(newSenses);                    // reply to the last action
//
// Each action ({action: 'forward' | 'turn_left' | 'turn_right', line}) pauses
// the program until the caller sends back what the robot now senses. The
// caller decides how fast to go, and can stop at any time with run.return().
(function (root, factory) {
  if (typeof module === 'object' && module.exports) module.exports = factory();
  else root.MiniPy = factory();
})(typeof self !== 'undefined' ? self : this, function () {
  'use strict';

  class MiniPyError extends Error {
    constructor(message, line) {
      super(message);
      this.name = 'MiniPyError';
      this.line = line;
    }
    toString() {
      return this.line ? `Line ${this.line}: ${this.message}` : this.message;
    }
  }

  const ACTIONS = ['forward', 'turn_left', 'turn_right'];
  const SENSORS = ['wall_ahead', 'wall_left', 'wall_right',
                   'visited_ahead', 'visited_left', 'visited_right', 'at_exit'];
  const COMMANDS = new Set([...ACTIONS, ...SENSORS, 'range']);
  const KEYWORDS = new Set(['if', 'elif', 'else', 'while', 'for', 'in', 'def',
    'return', 'break', 'continue', 'pass', 'global', 'and', 'or', 'not']);
  const UNSUPPORTED = new Set(['import', 'from', 'class', 'try', 'except',
    'finally', 'with', 'lambda', 'del', 'assert', 'raise', 'yield', 'async',
    'await', 'nonlocal', 'is', 'None']);
  const COMPARISONS = new Set(['==', '!=', '<', '<=', '>', '>=']);
  const CURLY_QUOTES = '‘’“”';

  const fail = (message, line) => { throw new MiniPyError(message, line); };

  // ---- Suggestions for misspelled names ----

  function distance(a, b) {
    let previous = Array.from({ length: b.length + 1 }, (_, j) => j);
    for (let i = 1; i <= a.length; i++) {
      const row = [i];
      for (let j = 1; j <= b.length; j++) {
        row[j] = Math.min(previous[j] + 1, row[j - 1] + 1,
          previous[j - 1] + (a[i - 1] === b[j - 1] ? 0 : 1));
      }
      previous = row;
    }
    return previous[b.length];
  }

  function suggestion(name, candidates) {
    let best = null, bestDistance = Infinity;
    const allowed = name.length <= 4 ? 1 : 2;
    for (const candidate of candidates) {
      const d = candidate.toLowerCase() === name.toLowerCase()
        ? 0.5 : distance(name, candidate);
      if (d < bestDistance && d <= allowed) { best = candidate; bestDistance = d; }
    }
    return best ? ` Did you mean '${best}'?` : '';
  }

  // ---- Tokenizer: text -> tokens with INDENT/DEDENT like Python ----

  function tokenize(source) {
    const lines = source.split(/\r\n|\r|\n/);
    const tokens = [];
    const indents = [0];
    const openParens = [];  // line numbers of '(' not yet closed
    const TWO = ['==', '!=', '<=', '>=', '//', '+=', '-=', '*=', '**'];

    lines.forEach((text, index) => {
      const line = index + 1;
      let pos = 0;
      if (openParens.length === 0) {
        while (text[pos] === ' ') pos++;
        if (text[pos] === '\t') {
          fail("Tabs aren't allowed. Use spaces (the indent buttons add them).", line);
        }
        if (pos >= text.length || text[pos] === '#') return;  // blank line
        if (pos > indents[indents.length - 1]) {
          indents.push(pos);
          tokens.push({ type: 'INDENT', line });
        } else {
          while (pos < indents[indents.length - 1]) {
            indents.pop();
            tokens.push({ type: 'DEDENT', line });
          }
          if (pos !== indents[indents.length - 1]) {
            fail("This line's indentation doesn't match any line above it.", line);
          }
        }
      }
      while (pos < text.length) {
        const c = text[pos];
        if (c === ' ' || c === '\t') { pos++; continue; }
        if (c === '#') break;
        if (/[0-9]/.test(c)) {
          let end = pos;
          while (/[0-9]/.test(text[end] || '')) end++;
          if (text[end] === '.' || /[A-Za-z_]/.test(text[end] || '')) {
            fail('Only whole numbers are supported (no decimal points or letters inside numbers).', line);
          }
          tokens.push({ type: 'NUM', value: Number(text.slice(pos, end)), line });
          pos = end;
        } else if (/[A-Za-z_]/.test(c)) {
          let end = pos;
          while (/[A-Za-z0-9_]/.test(text[end] || '')) end++;
          tokens.push({ type: 'NAME', value: text.slice(pos, end), line });
          pos = end;
        } else if (TWO.includes(text.slice(pos, pos + 2))) {
          const op = text.slice(pos, pos + 2);
          if (op === '**') fail("'**' isn't supported. Use * to multiply.", line);
          tokens.push({ type: 'OP', value: op, line });
          pos += 2;
        } else if ('+-*%<>=,:'.includes(c)) {
          tokens.push({ type: 'OP', value: c, line });
          pos++;
        } else if (c === '(') {
          openParens.push(line);
          tokens.push({ type: 'OP', value: c, line });
          pos++;
        } else if (c === ')') {
          if (openParens.length === 0) fail("There's a ')' with no '(' before it.", line);
          openParens.pop();
          tokens.push({ type: 'OP', value: c, line });
          pos++;
        } else if (c === '"' || c === "'" || CURLY_QUOTES.includes(c)) {
          fail("Text (words in quotes) isn't supported yet. Numbers and True/False only.", line);
        } else if (c === '/') {
          fail("Use // for whole-number division.", line);
        } else {
          fail(`I don't understand the symbol '${c}'.`, line);
        }
      }
      if (openParens.length === 0) tokens.push({ type: 'NEWLINE', line });
    });

    if (openParens.length > 0) {
      fail("Missing a closing parenthesis for the '(' on this line.",
           openParens[openParens.length - 1]);
    }
    while (indents.length > 1) {
      indents.pop();
      tokens.push({ type: 'DEDENT', line: lines.length });
    }
    tokens.push({ type: 'EOF', line: lines.length });
    return tokens;
  }

  // ---- Parser: tokens -> syntax tree ----

  function describe(token) {
    switch (token.type) {
      case 'NEWLINE': return 'the end of the line';
      case 'EOF': return 'the end of the program';
      case 'INDENT': case 'DEDENT': return 'this indentation';
      default: return `'${token.value}'`;
    }
  }

  class Parser {
    constructor(tokens) {
      this.tokens = tokens;
      this.pos = 0;
      this.loopDepth = 0;
      this.functionDepth = 0;
    }

    peek() { return this.tokens[this.pos]; }
    next() { return this.tokens[this.pos++]; }
    isOp(value) { const t = this.peek(); return t.type === 'OP' && t.value === value; }
    isName(value) { const t = this.peek(); return t.type === 'NAME' && t.value === value; }
    isEnd() { return ['NEWLINE', 'EOF'].includes(this.peek().type); }
    fail(message, token) { fail(message, (token || this.peek()).line); }

    expectOp(value, message) {
      if (!this.isOp(value)) this.fail(message);
      return this.next();
    }

    program() {
      const body = [];
      while (this.peek().type !== 'EOF') body.push(this.statement());
      return { type: 'Program', body };
    }

    statement() {
      const token = this.peek();
      if (token.type === 'INDENT') {
        this.fail('This line is indented more than the line above it. Remove the extra spaces.');
      }
      if (token.type === 'DEDENT') {
        this.fail("This line's indentation doesn't match the lines above it.");
      }
      if (token.type === 'NAME') {
        switch (token.value) {
          case 'if': return this.ifStatement();
          case 'while': return this.whileStatement();
          case 'for': return this.forStatement();
          case 'def': return this.defStatement();
          case 'elif': case 'else':
            this.fail(`'${token.value}' needs an 'if' above it.`);
        }
        const lower = token.value.toLowerCase();
        if (lower !== token.value && KEYWORDS.has(lower)) {
          this.fail(`Python is case-sensitive: write '${lower}' in lower case.`);
        }
      }
      const node = this.simpleStatement();
      this.endLine();
      return node;
    }

    endLine() {
      if (this.peek().type === 'NEWLINE') { this.next(); return; }
      if (this.peek().type === 'EOF') return;
      this.fail(`I didn't expect ${describe(this.peek())} here.`);
    }

    block(word) {
      this.expectOp(':', `Missing ':' at the end of the '${word}' line.`);
      if (this.peek().type !== 'NEWLINE') {  // body on the same line
        const node = this.simpleStatement();
        this.endLine();
        return [node];
      }
      this.next();
      if (this.peek().type !== 'INDENT') {
        this.fail(`Expected the lines inside the '${word}' to be indented.`);
      }
      this.next();
      const body = [];
      while (!['DEDENT', 'EOF'].includes(this.peek().type)) body.push(this.statement());
      if (this.peek().type === 'DEDENT') this.next();
      return body;
    }

    condition() {
      const expression = this.expression();
      if (this.isOp('=')) {
        this.fail('Use == to compare two values. A single = stores a value in a variable.');
      }
      return expression;
    }

    ifStatement() {
      const start = this.next();
      const clauses = [];
      let test = this.condition();
      clauses.push({ test, body: this.block('if') });
      while (this.isName('elif')) {
        this.next();
        test = this.condition();
        clauses.push({ test, body: this.block('elif') });
      }
      let orelse = null;
      if (this.isName('else')) {
        this.next();
        if (this.isName('if')) this.fail("Use 'elif' instead of 'else if'.");
        orelse = this.block('else');
      }
      return { type: 'If', clauses, orelse, line: start.line };
    }

    whileStatement() {
      const start = this.next();
      const test = this.condition();
      this.loopDepth++;
      const body = this.block('while');
      this.loopDepth--;
      return { type: 'While', test, body, line: start.line };
    }

    forStatement() {
      const start = this.next();
      const name = this.peek();
      if (name.type !== 'NAME' || KEYWORDS.has(name.value)) {
        this.fail('A for loop looks like: for i in range(5):');
      }
      this.next();
      this.checkAssignable(name.value, name.line);
      if (!this.isName('in')) this.fail('A for loop looks like: for i in range(5):');
      this.next();
      if (!this.isName('range') || this.tokens[this.pos + 1].value !== '(') {
        this.fail('for loops only work with range(...), like: for i in range(5):');
      }
      this.next();
      this.next();
      const args = this.arguments();
      if (args.length < 1 || args.length > 3) {
        this.fail('range() takes one, two or three values.', start);
      }
      this.loopDepth++;
      const body = this.block('for');
      this.loopDepth--;
      return { type: 'For', name: name.value, args, body, line: start.line };
    }

    defStatement() {
      const start = this.next();
      const name = this.peek();
      if (name.type !== 'NAME' || KEYWORDS.has(name.value)) {
        this.fail('A function looks like: def name():');
      }
      this.next();
      this.checkAssignable(name.value, name.line);
      this.expectOp('(', "Expected '(' after the function name.");
      const params = [];
      while (!this.isOp(')')) {
        const param = this.next();
        if (param.type !== 'NAME' || KEYWORDS.has(param.value)) {
          this.fail('Expected a name for the value this function takes.', param);
        }
        this.checkAssignable(param.value, param.line);
        if (params.includes(param.value)) {
          this.fail(`The name '${param.value}' is used twice in the function's values.`, param);
        }
        params.push(param.value);
        if (this.isOp(',')) this.next();
        else if (!this.isOp(')')) this.fail("Expected ',' or ')' here.");
      }
      this.next();
      const savedLoops = this.loopDepth;
      this.loopDepth = 0;
      this.functionDepth++;
      const body = this.block('def');
      this.functionDepth--;
      this.loopDepth = savedLoops;
      return { type: 'Def', name: name.value, params, body, line: start.line };
    }

    checkAssignable(name, line) {
      if (COMMANDS.has(name)) {
        fail(`'${name}' is a command, so it can't be used as a variable or function name.`, line);
      }
    }

    simpleStatement() {
      const token = this.peek();
      if (token.type === 'NAME') {
        switch (token.value) {
          case 'break': case 'continue':
            if (this.loopDepth === 0) this.fail(`'${token.value}' only works inside a loop.`);
            this.next();
            return { type: token.value === 'break' ? 'Break' : 'Continue', line: token.line };
          case 'pass':
            this.next();
            return { type: 'Pass', line: token.line };
          case 'return': {
            if (this.functionDepth === 0) this.fail("'return' only works inside a function.");
            this.next();
            const value = this.isEnd() ? null : this.expression();
            return { type: 'Return', value, line: token.line };
          }
          case 'global': {
            this.next();
            const names = [];
            do {
              const name = this.next();
              if (name.type !== 'NAME') this.fail("'global' needs a variable name.", name);
              names.push(name.value);
            } while (this.isOp(',') && this.next());
            return { type: 'Global', names, line: token.line };
          }
        }
        if (UNSUPPORTED.has(token.value)) {
          this.fail(`'${token.value}' isn't part of this mini Python.`);
        }
      }
      const left = this.expression();
      const t = this.peek();
      if (t.type === 'OP' && ['=', '+=', '-=', '*='].includes(t.value)) {
        if (left.type !== 'Name') {
          this.fail('You can only store a value in a variable name, like total = 3.');
        }
        this.checkAssignable(left.name, left.line);
        this.next();
        const value = this.expression();
        return t.value === '='
          ? { type: 'Assign', name: left.name, value, line: t.line }
          : { type: 'AugAssign', name: left.name, op: t.value[0], value, line: t.line };
      }
      return { type: 'ExprStmt', expr: left, line: token.line };
    }

    // Expressions, from loosest binding to tightest.
    expression() { return this.orExpression(); }

    orExpression() {
      let left = this.andExpression();
      while (this.isName('or')) {
        const t = this.next();
        left = { type: 'Logic', op: 'or', left, right: this.andExpression(), line: t.line };
      }
      return left;
    }

    andExpression() {
      let left = this.notExpression();
      while (this.isName('and')) {
        const t = this.next();
        left = { type: 'Logic', op: 'and', left, right: this.notExpression(), line: t.line };
      }
      return left;
    }

    notExpression() {
      if (this.isName('not')) {
        const t = this.next();
        return { type: 'Not', operand: this.notExpression(), line: t.line };
      }
      return this.comparison();
    }

    isComparison() {
      const t = this.peek();
      return t.type === 'OP' && COMPARISONS.has(t.value);
    }

    comparison() {
      const left = this.sum();
      if (!this.isComparison()) return left;
      const t = this.next();
      const right = this.sum();
      if (this.isComparison()) {
        this.fail("Comparisons can't be chained (like 1 < x < 5). Use 'and': 1 < x and x < 5.");
      }
      return { type: 'Compare', op: t.value, left, right, line: t.line };
    }

    sum() {
      let left = this.product();
      while (this.isOp('+') || this.isOp('-')) {
        const t = this.next();
        left = { type: 'Binary', op: t.value, left, right: this.product(), line: t.line };
      }
      return left;
    }

    product() {
      let left = this.unary();
      while (this.isOp('*') || this.isOp('//') || this.isOp('%')) {
        const t = this.next();
        left = { type: 'Binary', op: t.value, left, right: this.unary(), line: t.line };
      }
      return left;
    }

    unary() {
      if (this.isOp('-') || this.isOp('+')) {
        const t = this.next();
        const operand = this.unary();
        return t.value === '-' ? { type: 'Negate', operand, line: t.line } : operand;
      }
      return this.primary();
    }

    arguments() {  // after '(' up to and including ')'
      const args = [];
      while (!this.isOp(')')) {
        args.push(this.expression());
        if (this.isOp(',')) this.next();
        else if (!this.isOp(')')) this.fail("Expected ',' or ')' here.");
      }
      this.next();
      return args;
    }

    primary() {
      const t = this.next();
      if (t.type === 'NUM') return { type: 'Num', value: t.value, line: t.line };
      if (t.type === 'OP' && t.value === '(') {
        const inner = this.expression();
        this.expectOp(')', "Expected ')' here.");
        return inner;
      }
      if (t.type === 'NAME') {
        const v = t.value;
        if (v === 'True' || v === 'False') {
          return { type: 'Lit', value: v === 'True', line: t.line };
        }
        if (v === 'print') {
          this.fail("print() isn't available here. Your robot shows what it does on the big screen.", t);
        }
        if (UNSUPPORTED.has(v)) this.fail(`'${v}' isn't part of this mini Python.`, t);
        if (KEYWORDS.has(v)) this.fail(`I didn't expect '${v}' here.`, t);
        if (this.isOp('(')) {
          this.next();
          return { type: 'Call', name: v, args: this.arguments(), line: t.line };
        }
        return { type: 'Name', name: v, line: t.line };
      }
      this.fail(`I didn't expect ${describe(t)} here.`, t);
    }
  }

  function compile(source) {
    return new Parser(tokenize(String(source))).program();
  }

  // ---- Interpreter: runs the tree, pausing at every robot action ----

  function readSenses(reply) {
    const senses = {};
    for (const name of SENSORS) senses[name] = Boolean(reply && reply[name]);
    return senses;
  }

  function* run(program, initialSenses, options = {}) {
    const maxSteps = options.maxStepsPerAction || 100000;
    const maxDepth = options.maxCallDepth || 400;
    let senses = readSenses(initialSenses);
    let steps = 0;   // work done since the robot last acted
    let depth = 0;   // function calls in progress
    const globals = new Map();

    const tick = (line) => {
      if (++steps > maxSteps) {
        fail(`Your program did ${maxSteps} steps without moving the robot. ` +
             'Is a loop missing a forward() or a turn?', line);
      }
    };

    const toNumber = (v) => (typeof v === 'boolean' ? Number(v) : v);
    const truthy = (v) => (typeof v === 'boolean' ? v : v !== 0);
    const checked = (n, line) => {
      if (!Number.isSafeInteger(n)) fail('That number got too big.', line);
      return n;
    };

    const find = (name, frame) =>
      frame.vars.has(name) ? frame.vars.get(name) : globals.get(name);

    const unknownName = (name, frame, line, kind) => {
      const known = [...COMMANDS, 'True', 'False', ...globals.keys(), ...frame.vars.keys()];
      const hint = suggestion(name, known) ||
        (kind === 'name' ? ' If it is a variable, give it a value first, like count = 0.' : '');
      return fail(`I don't know the ${kind} '${name}'.${hint}`, line);
    };

    const setVar = (frame, name, value) => {
      (frame.globalNames.has(name) ? globals : frame.vars).set(name, value);
    };

    const arity = (name, expected, given, line) => {
      if (expected !== given) {
        fail(`${name}() takes ${expected} value${expected === 1 ? '' : 's'} ` +
             `but ${given} ${given === 1 ? 'was' : 'were'} given.`, line);
      }
    };

    // Evaluate and insist on a number or True/False.
    function* value(node, frame) {
      const v = yield* evaluate(node, frame);
      if (v === undefined) {
        fail(node.type === 'Call'
          ? `${node.name}() doesn't give back a value, so it can't be used here.`
          : "That doesn't have a value.", node.line);
      }
      return v;
    }

    function* callFunction(node, frame) {
      const name = node.name;
      if (name === 'range') {
        fail('range() only works in a for loop, like: for i in range(5):', node.line);
      }
      const args = [];
      for (const arg of node.args) args.push(yield* value(arg, frame));
      if (ACTIONS.includes(name)) {
        arity(name, 0, args.length, node.line);
        senses = readSenses(yield { action: name, line: node.line });
        steps = 0;
        return undefined;
      }
      if (SENSORS.includes(name)) {
        arity(name, 0, args.length, node.line);
        return senses[name];
      }
      const fn = find(name, frame);
      if (fn === undefined) unknownName(name, frame, node.line, 'command');
      if (typeof fn !== 'object') {
        fail(`'${name}' isn't a command or function, so it can't be used with ().`, node.line);
      }
      arity(name, fn.params.length, args.length, node.line);
      if (++depth > maxDepth) {
        fail(`The function '${name}' has called itself more than ${maxDepth} times ` +
             'without finishing. Does it ever stop?', node.line);
      }
      const local = { vars: new Map(), globalNames: new Set() };
      fn.params.forEach((p, i) => local.vars.set(p, args[i]));
      const signal = yield* execBlock(fn.body, local);
      depth--;
      return signal && signal.kind === 'return' ? signal.value : undefined;
    }

    function* evaluate(node, frame) {
      tick(node.line);
      switch (node.type) {
        case 'Num': case 'Lit': return node.value;
        case 'Name': {
          if (COMMANDS.has(node.name)) {
            fail(`'${node.name}' is a command. Add () to use it: ${node.name}()`, node.line);
          }
          const v = find(node.name, frame);
          if (v === undefined) unknownName(node.name, frame, node.line, 'name');
          if (typeof v === 'object') {
            fail(`'${node.name}' is a function. Add () to use it: ${node.name}()`, node.line);
          }
          return v;
        }
        case 'Call': return yield* callFunction(node, frame);
        case 'Negate': return checked(-toNumber(yield* value(node.operand, frame)), node.line);
        case 'Not': return !truthy(yield* value(node.operand, frame));
        case 'Logic': {
          const left = yield* value(node.left, frame);
          if (node.op === 'or' ? truthy(left) : !truthy(left)) return left;
          return yield* value(node.right, frame);
        }
        case 'Compare': {
          const a = toNumber(yield* value(node.left, frame));
          const b = toNumber(yield* value(node.right, frame));
          switch (node.op) {
            case '==': return a === b;
            case '!=': return a !== b;
            case '<': return a < b;
            case '<=': return a <= b;
            case '>': return a > b;
            default: return a >= b;
          }
        }
        default: {  // Binary
          const a = toNumber(yield* value(node.left, frame));
          const b = toNumber(yield* value(node.right, frame));
          return arithmetic(node.op, a, b, node.line);
        }
      }
    }

    function arithmetic(op, a, b, line) {
      switch (op) {
        case '+': return checked(a + b, line);
        case '-': return checked(a - b, line);
        case '*': return checked(a * b, line);
      }
      if (b === 0) fail("You can't divide by zero.", line);
      if (op === '//') return Math.floor(a / b);
      return ((a % b) + b) % b;
    }

    function* execBlock(statements, frame) {
      for (const statement of statements) {
        const signal = yield* execute(statement, frame);
        if (signal) return signal;
      }
      return null;
    }

    function* execute(node, frame) {
      tick(node.line);
      switch (node.type) {
        case 'ExprStmt': yield* evaluate(node.expr, frame); return null;
        case 'Assign': setVar(frame, node.name, yield* value(node.value, frame)); return null;
        case 'AugAssign': {
          const current = find(node.name, frame);
          if (current === undefined) unknownName(node.name, frame, node.line, 'name');
          const result = arithmetic(node.op, toNumber(current),
                                    toNumber(yield* value(node.value, frame)), node.line);
          setVar(frame, node.name, result);
          return null;
        }
        case 'If':
          for (const clause of node.clauses) {
            if (truthy(yield* value(clause.test, frame))) {
              return yield* execBlock(clause.body, frame);
            }
          }
          return node.orelse ? yield* execBlock(node.orelse, frame) : null;
        case 'While':
          while (truthy(yield* value(node.test, frame))) {
            tick(node.line);
            const signal = yield* execBlock(node.body, frame);
            if (signal) {
              if (signal.kind === 'break') break;
              if (signal.kind === 'return') return signal;
            }
          }
          return null;
        case 'For': {
          const numbers = [];
          for (const arg of node.args) numbers.push(toNumber(yield* value(arg, frame)));
          const [start, stop, step] = numbers.length === 1 ? [0, numbers[0], 1]
            : numbers.length === 2 ? [numbers[0], numbers[1], 1] : numbers;
          if (step === 0) fail("range() step can't be zero.", node.line);
          for (let i = start; step > 0 ? i < stop : i > stop; i += step) {
            tick(node.line);
            setVar(frame, node.name, i);
            const signal = yield* execBlock(node.body, frame);
            if (signal) {
              if (signal.kind === 'break') break;
              if (signal.kind === 'return') return signal;
            }
          }
          return null;
        }
        case 'Break': return { kind: 'break' };
        case 'Continue': return { kind: 'continue' };
        case 'Pass': return null;
        case 'Return':
          return { kind: 'return',
                   value: node.value ? yield* evaluate(node.value, frame) : undefined };
        case 'Global': node.names.forEach((n) => frame.globalNames.add(n)); return null;
        default:  // Def
          setVar(frame, node.name, { params: node.params, body: node.body });
          return null;
      }
    }

    try {
      yield* execBlock(program.body, { vars: globals, globalNames: new Set() });
    } catch (e) {
      if (e instanceof RangeError) fail('Your program is nested too deeply.');
      throw e;
    }
  }

  function formatError(error) {
    return error instanceof MiniPyError
      ? String(error) : `Something went wrong: ${error.message}`;
  }

  return { compile, run, formatError, MiniPyError, ACTIONS, SENSORS };
});
