// The code every student starts with: it runs, but it does not solve the maze.
(function (root, factory) {
  if (typeof module === 'object' && module.exports) module.exports = factory();
  else root.DefaultCode = factory();
})(typeof self !== 'undefined' ? self : this, function () {
  'use strict';

  const DEFAULT_CODE = `# Welcome! Your robot starts in the top-left corner.
# Get it to the red square. This code is a start, but it gets stuck.
# Change it and press Launch to try again.

while not at_exit():
    if wall_ahead():
        turn_right()
    else:
        forward()

# Ideas:
#  - wall_left() and wall_right() look at the walls beside you
#  - not wall_ahead() is True when the way ahead is clear
#  - visited_ahead() is True if you have already been in the next cell
`;

  return { DEFAULT_CODE };
});
