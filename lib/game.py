"""Rules of the game: robots, movement, sensing and results."""
import itertools
from dataclasses import dataclass, field

from lib import maze as mazes

MAX_ROBOTS = 30
ACTION_LIMIT = 3000
START_HEADING = mazes.EAST

READY = 'ready'
RUNNING = 'running'
STOPPED = 'stopped'
FINISHED = 'finished'
OUT_OF_ACTIONS = 'out_of_actions'

# 15 hues in a bright and a dark shade.
COLORS = (
    '#e6194b', '#3cb44b', '#ffe119', '#4363d8', '#f58231', '#911eb4',
    '#42d4f4', '#f032e6', '#bfef45', '#fabed4', '#469990', '#dcbeff',
    '#9a6324', '#aaffc3', '#808080',
    '#800000', '#006400', '#808000', '#000075', '#b34700', '#4b0f6b',
    '#006d82', '#8b0a7a', '#5f7f00', '#c2185b', '#004d40', '#6a5acd',
    '#4e342e', '#2e8b57', '#37474f')
ADJECTIVES = ('Brave', 'Clever', 'Swift', 'Sunny', 'Cosmic', 'Mighty',
              'Quiet', 'Zippy', 'Lucky', 'Nimble')
ANIMALS = ('Otter', 'Falcon', 'Panda', 'Gecko', 'Badger', 'Dolphin', 'Fox',
           'Koala', 'Lynx', 'Owl')
NAMES = tuple(f'{a} {b}' for a in ADJECTIVES for b in ANIMALS)


class GameError(Exception):
    """A request the rules do not allow. The message is safe to show."""


@dataclass
class Robot:
    id: int
    name: str
    color: str
    cell: tuple
    heading: int = START_HEADING
    state: str = READY
    moves: int = 0    # successful forward steps, used for ranking
    actions: int = 0  # all moves, turns and bumps, used for the limit
    visited: set = field(default_factory=set)  # cells, this attempt only


class Game:

    def __init__(self, maze, rng):
        self.maze = maze
        self._rng = rng
        self._robots = {}
        self._results = {}  # robot id -> result, in order achieved
        self._ids = itertools.count(1)

    def robots(self):
        return list(self._robots.values())

    def robot(self, robot_id):
        try:
            return self._robots[robot_id]
        except KeyError:
            raise GameError('That robot is no longer in the maze.') from None

    def _pick(self, options, used, wanted=None):
        """Return wanted if it is a free option, else a random free one."""
        free = [o for o in options if o not in used]
        return wanted if wanted in free else self._rng.choice(free)

    def add_robot(self, name=None, color=None):
        if len(self._robots) >= MAX_ROBOTS:
            raise GameError('The maze is full. Try again in a few minutes.')
        robot = Robot(
            next(self._ids),
            self._pick(NAMES, {r.name for r in self.robots()}, name),
            self._pick(COLORS, {r.color for r in self.robots()}, color),
            self.maze.start)
        self._robots[robot.id] = robot
        return robot

    def reroll(self, robot_id):
        robot = self.robot(robot_id)
        names = {r.name for r in self.robots()}
        colors = {r.color for r in self.robots()}
        # With every color in use there is nothing to change to.
        if len(colors) < len(COLORS):
            robot.color = self._pick(COLORS, colors)
        robot.name = self._pick(NAMES, names)
        if robot_id in self._results:
            self._results[robot_id].update(name=robot.name, color=robot.color)

    def remove(self, robot_id, forget_result=False):
        self._robots.pop(robot_id, None)
        if forget_result:
            self._results.pop(robot_id, None)

    def _reset(self, robot, state):
        robot.cell, robot.heading = self.maze.start, START_HEADING
        robot.moves = robot.actions = 0
        robot.state = state
        robot.visited = {robot.cell}

    def launch(self, robot_id):
        self._reset(self.robot(robot_id), RUNNING)

    def stop(self, robot_id):
        robot = self.robot(robot_id)
        if robot.state == RUNNING:
            robot.state = STOPPED

    def new_maze(self, maze):
        self.maze = maze
        self._results.clear()
        for robot in self.robots():
            self._reset(robot, READY)

    def sense(self, robot_id):
        robot = self.robot(robot_id)

        sensed = {'at_exit': robot.cell == self.maze.exit}
        for side, turn in (('ahead', 0), ('left', -1), ('right', 1)):
            direction = (robot.heading + turn) % 4
            wall = self.maze.has_wall(robot.cell, direction)
            sensed[f'wall_{side}'] = wall
            sensed[f'visited_{side}'] = (
                not wall
                and mazes.step(robot.cell, direction) in robot.visited)
        return sensed

    def forward(self, robot_id):
        robot = self._acting(robot_id)
        bumped = self.maze.has_wall(robot.cell, robot.heading)
        if not bumped:
            robot.cell = mazes.step(robot.cell, robot.heading)
            robot.moves += 1
            robot.visited.add(robot.cell)
        return self._acted(robot, bumped)

    def turn_left(self, robot_id):
        return self._turn(robot_id, -1)

    def turn_right(self, robot_id):
        return self._turn(robot_id, 1)

    def _turn(self, robot_id, amount):
        robot = self._acting(robot_id)
        robot.heading = (robot.heading + amount) % 4
        return self._acted(robot, False)

    def _acting(self, robot_id):
        robot = self.robot(robot_id)
        if robot.state != RUNNING:
            raise GameError('Your robot is not running. Press Launch.')
        return robot

    def _acted(self, robot, bumped):
        robot.actions += 1
        if robot.cell == self.maze.exit:
            robot.state = FINISHED
            self._record(robot)
        elif robot.actions >= ACTION_LIMIT:
            robot.state = OUT_OF_ACTIONS
        return {**self.sense(robot.id), 'bumped': bumped, 'state': robot.state}

    def _record(self, robot):
        best = self._results.get(robot.id)
        if best is None or robot.moves < best['moves']:
            self._results.pop(robot.id, None)  # re-insert to keep order
            self._results[robot.id] = {
                'name': robot.name, 'color': robot.color, 'moves': robot.moves}

    def leaderboard(self):
        """Finishers, fewest moves first; earlier finishers win ties."""
        return [dict(r) for r in
                sorted(self._results.values(), key=lambda r: r['moves'])]
