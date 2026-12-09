// Runs a compiled MiniPy program against the server, one action at a time.
//
//   runProgram(MiniPy, program, senses, sendAction, isStopped, onStep)
//
// sendAction(action) returns a promise of the server's reply, which says what
// the robot now senses and its state ('running', 'finished', ...). isStopped()
// is checked before every action. onStep({action, line}) is called just before
// each action is sent. The result is one of:
//   {outcome: 'finished'}          the robot reached the exit
//   {outcome: 'program_ended'}     the code ran out without reaching the exit
//   {outcome: 'out_of_actions'}    the server ended the attempt
//   {outcome: 'stopped'}           the student (or the server) stopped it
//   {outcome: 'error', error}      a MiniPyError while running
//   {outcome: 'connection_lost', message}
(function (root, factory) {
  if (typeof module === 'object' && module.exports) module.exports = factory();
  else root.Runner = factory();
})(typeof self !== 'undefined' ? self : this, function () {
  'use strict';

  async function runProgram(MiniPy, program, senses, sendAction, isStopped, onStep) {
    const run = MiniPy.run(program, senses);
    try {
      let step = run.next();
      while (!step.done) {
        if (isStopped()) return { outcome: 'stopped' };
        if (onStep) onStep(step.value);
        let reply;
        try {
          reply = await sendAction(step.value.action);
        } catch (e) {
          return { outcome: 'connection_lost', message: e.message };
        }
        if (reply.state !== 'running') {
          return { outcome: ['finished', 'out_of_actions'].includes(reply.state)
            ? reply.state : 'stopped' };
        }
        step = run.next(reply);
      }
      return { outcome: 'program_ended' };
    } catch (e) {
      if (e instanceof MiniPy.MiniPyError) return { outcome: 'error', error: e };
      throw e;
    } finally {
      run.return();
    }
  }

  return { runProgram };
});
