#!/usr/bin/env python
import random
import unittest

from lib import game, maze


def corridor():
    """Three cells in a row: start at the west end, exit at the east end."""
    passages = {frozenset({(0, 0), (1, 0)}), frozenset({(1, 0), (2, 0)})}
    return maze.Maze(3, 1, passages, start=(0, 0), exit=(2, 0))


class GameCase(unittest.TestCase):

    def setUp(self):
        self.game = game.Game(corridor(), random.Random(1))

    def launched(self):
        robot = self.game.add_robot()
        self.game.launch(robot.id)
        return robot


class TestRobots(GameCase):

    def test_robots_get_unique_names_and_colors(self):
        robots = [self.game.add_robot() for _ in range(game.MAX_ROBOTS)]
        self.assertEqual(len({r.name for r in robots}), game.MAX_ROBOTS)
        self.assertEqual(len({r.color for r in robots}), game.MAX_ROBOTS)
        self.assertEqual(len({r.id for r in robots}), game.MAX_ROBOTS)

    def test_full_game_refuses_another_robot(self):
        for _ in range(game.MAX_ROBOTS):
            self.game.add_robot()
        with self.assertRaises(game.GameError):
            self.game.add_robot()

    def test_saved_identity_is_restored_when_free(self):
        first = self.game.add_robot()
        other = game.Game(corridor(), random.Random(2))
        again = other.add_robot(first.name, first.color)
        self.assertEqual((again.name, again.color), (first.name, first.color))

    def test_taken_or_invented_identity_is_replaced(self):
        first = self.game.add_robot()
        copy = self.game.add_robot(first.name, first.color)
        self.assertNotEqual(copy.name, first.name)
        self.assertNotEqual(copy.color, first.color)
        rude = self.game.add_robot('Something Rude', 'url(evil)')
        self.assertIn(rude.name, game.NAMES)
        self.assertIn(rude.color, game.COLORS)

    def test_reroll_changes_name_and_color(self):
        robot = self.game.add_robot()
        before = (robot.name, robot.color)
        self.game.reroll(robot.id)
        self.assertNotEqual(robot.name, before[0])
        self.assertNotEqual(robot.color, before[1])

    def test_unknown_robot_is_an_error(self):
        with self.assertRaises(game.GameError):
            self.game.launch(999)


class TestMovement(GameCase):

    def test_launch_places_robot_at_start_facing_east(self):
        robot = self.launched()
        self.assertEqual((robot.cell, robot.heading), ((0, 0), maze.EAST))
        self.assertEqual(robot.state, game.RUNNING)

    def test_sensing_is_relative_to_heading(self):
        robot = self.launched()
        self.assertEqual(self.game.sense(robot.id), {
            'wall_ahead': False, 'wall_left': True, 'wall_right': True,
            'visited_ahead': False, 'visited_left': False,
            'visited_right': False, 'at_exit': False})
        self.game.turn_left(robot.id)
        self.assertEqual(self.game.sense(robot.id), {
            'wall_ahead': True, 'wall_left': True, 'wall_right': False,
            'visited_ahead': False, 'visited_left': False,
            'visited_right': False, 'at_exit': False})

    def test_forward_moves_one_cell(self):
        robot = self.launched()
        self.assertFalse(self.game.forward(robot.id)['bumped'])
        self.assertEqual((robot.cell, robot.moves), ((1, 0), 1))

    def test_forward_into_wall_bumps_without_moving(self):
        robot = self.launched()
        self.game.turn_right(robot.id)
        self.assertTrue(self.game.forward(robot.id)['bumped'])
        self.assertEqual((robot.cell, robot.moves, robot.actions),
                         ((0, 0), 0, 2))

    def test_robot_cannot_act_before_launch_or_after_stop(self):
        robot = self.game.add_robot()
        with self.assertRaises(game.GameError):
            self.game.forward(robot.id)
        self.game.launch(robot.id)
        self.game.stop(robot.id)
        with self.assertRaises(game.GameError):
            self.game.turn_left(robot.id)

    def test_relaunch_starts_over(self):
        robot = self.launched()
        self.game.forward(robot.id)
        self.game.turn_left(robot.id)
        self.game.launch(robot.id)
        self.assertEqual(
            (robot.cell, robot.heading, robot.moves, robot.actions),
            ((0, 0), maze.EAST, 0, 0))

    def test_action_limit_ends_the_attempt(self):
        robot = self.launched()
        for _ in range(game.ACTION_LIMIT):
            self.game.turn_left(robot.id)
        self.assertEqual(robot.state, game.OUT_OF_ACTIONS)
        with self.assertRaises(game.GameError):
            self.game.turn_left(robot.id)


class TestVisitedSensing(GameCase):

    def visited(self, robot):
        sensed = self.game.sense(robot.id)
        return tuple(sensed[f'visited_{side}']
                     for side in ('ahead', 'left', 'right'))

    def turn_around(self, robot):
        self.game.turn_left(robot.id)
        self.game.turn_left(robot.id)

    def test_cell_just_left_is_visited_relative_to_heading(self):
        robot = self.launched()
        self.game.forward(robot.id)
        self.assertEqual(self.visited(robot), (False, False, False))
        self.turn_around(robot)
        self.assertEqual(self.visited(robot), (True, False, False))

    def test_relaunch_forgets_visited_cells(self):
        robot = self.launched()
        self.game.forward(robot.id)
        self.game.launch(robot.id)
        self.assertEqual(self.visited(robot), (False, False, False))

    def test_robots_do_not_share_memory(self):
        explorer, other = self.launched(), self.launched()
        self.game.forward(explorer.id)
        self.assertEqual(self.visited(other), (False, False, False))

    def test_a_cell_behind_a_wall_does_not_read_as_visited(self):
        # A 2x2 U shape: no wall opening between (0, 0) and (0, 1).
        passages = {frozenset(p) for p in (((0, 0), (1, 0)),
                                           ((1, 0), (1, 1)),
                                           ((1, 1), (0, 1)))}
        self.game.new_maze(maze.Maze(2, 2, passages, (0, 0), (5, 5)))
        robot = self.launched()
        self.game.forward(robot.id)
        self.game.turn_right(robot.id)
        self.game.forward(robot.id)
        self.game.turn_right(robot.id)
        self.game.forward(robot.id)      # now at (0, 1) facing west
        self.game.turn_right(robot.id)   # facing the wall below the start
        self.assertEqual(self.visited(robot)[0], False)


class TestFinishing(GameCase):

    def finish(self, wasted_moves=0):
        robot = self.launched()
        for _ in range(wasted_moves):
            self.game.forward(robot.id)
            self.game.turn_left(robot.id)
            self.game.turn_left(robot.id)
            self.game.forward(robot.id)
            self.game.turn_left(robot.id)
            self.game.turn_left(robot.id)
        self.game.forward(robot.id)
        self.game.forward(robot.id)
        return robot

    def test_reaching_exit_finishes(self):
        robot = self.finish()
        self.assertEqual(robot.state, game.FINISHED)
        self.assertTrue(self.game.sense(robot.id)['at_exit'])
        with self.assertRaises(game.GameError):
            self.game.forward(robot.id)

    def test_ranking_is_by_fewest_moves_then_finish_order(self):
        slow = self.finish(wasted_moves=1)
        first = self.finish()
        second = self.finish()
        self.assertEqual(
            [(r['name'], r['moves']) for r in self.game.leaderboard()],
            [(first.name, 2), (second.name, 2), (slow.name, 4)])

    def test_best_result_is_kept_across_relaunch(self):
        robot = self.finish()
        self.game.launch(robot.id)
        self.game.forward(robot.id)
        self.game.turn_left(robot.id)
        self.game.turn_left(robot.id)
        self.game.forward(robot.id)
        self.game.turn_left(robot.id)
        self.game.turn_left(robot.id)
        self.game.forward(robot.id)
        self.game.forward(robot.id)
        self.assertEqual([r['moves'] for r in self.game.leaderboard()], [2])

    def test_leaving_keeps_result_but_kicking_removes_it(self):
        left, kicked = self.finish(), self.finish()
        self.game.remove(left.id)
        self.game.remove(kicked.id, forget_result=True)
        self.assertEqual([r['name'] for r in self.game.leaderboard()],
                         [left.name])

    def test_new_maze_keeps_robots_and_clears_results(self):
        robot = self.finish()
        self.game.new_maze(corridor())
        self.assertEqual((robot.state, robot.cell, robot.moves),
                         (game.READY, (0, 0), 0))
        self.assertEqual(self.game.leaderboard(), [])
        self.assertEqual([r.id for r in self.game.robots()], [robot.id])


if __name__ == '__main__':
    unittest.main()
