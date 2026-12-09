#!/usr/bin/env python
import random
import unittest

from lib import game, maze, protocol


def corridor():
    """Three cells in a row: start at the west end, exit at the east end."""
    passages = {frozenset({(0, 0), (1, 0)}), frozenset({(1, 0), (2, 0)})}
    return maze.Maze(3, 1, passages, start=(0, 0), exit=(2, 0))


class ProtocolCase(unittest.TestCase):

    def setUp(self):
        self.game = game.Game(corridor(), random.Random(1))
        self.session = protocol.Session()

    def send(self, **message):
        return protocol.handle(self.game, self.session, message)

    def joined(self, **identity):
        return self.send(type='join', **identity)

    def launched(self):
        self.joined()
        return self.send(type='launch')


class TestJoin(ProtocolCase):

    def test_join_gives_identity_maze_and_senses(self):
        reply = self.joined()
        self.assertEqual(reply['type'], 'joined')
        self.assertIn(reply['name'], game.NAMES)
        self.assertIn(reply['color'], game.COLORS)
        self.assertEqual(reply['maze'], self.game.maze.to_dict())
        self.assertEqual(reply['senses'], self.game.sense(reply['id']))
        self.assertEqual(self.game.robot(reply['id']).state, game.READY)

    def test_saved_identity_is_restored(self):
        reply = self.joined(name='Swift Fox', color=game.COLORS[3])
        self.assertEqual((reply['name'], reply['color']),
                         ('Swift Fox', game.COLORS[3]))

    def test_odd_identity_values_are_ignored(self):
        reply = self.joined(name=['x'], color=7)
        self.assertIn(reply['name'], game.NAMES)

    def test_joining_twice_is_refused(self):
        self.joined()
        with self.assertRaises(game.GameError):
            self.joined()

    def test_leaving_removes_the_robot_and_is_safe_to_repeat(self):
        self.joined()
        protocol.leave(self.game, self.session)
        protocol.leave(self.game, self.session)
        self.assertEqual(self.game.robots(), [])


class TestPlaying(ProtocolCase):

    def test_commands_need_a_join_first(self):
        for message in ({'type': 'launch'}, {'type': 'stop'},
                        {'type': 'reroll'},
                        {'type': 'action', 'action': 'forward'}):
            with self.subTest(message=message):
                with self.assertRaises(game.GameError):
                    protocol.handle(self.game, self.session, message)

    def test_launch_starts_the_robot(self):
        reply = self.launched()
        self.assertEqual((reply['type'], reply['state']), ('launched', 'running'))
        self.assertFalse(reply['senses']['wall_ahead'])

    def test_action_moves_and_reports_senses(self):
        self.launched()
        reply = self.send(type='action', action='forward')
        self.assertEqual(reply['type'], 'result')
        self.assertEqual((reply['state'], reply['bumped'], reply['moves']),
                         ('running', False, 1))
        self.assertIn('wall_left', reply)

    def test_reaching_the_exit_finishes(self):
        self.launched()
        self.send(type='action', action='forward')
        reply = self.send(type='action', action='forward')
        self.assertEqual((reply['state'], reply['moves'], reply['at_exit']),
                         ('finished', 2, True))

    def test_unknown_action_is_refused(self):
        self.launched()
        with self.assertRaises(game.GameError):
            self.send(type='action', action='fly')

    def test_action_without_launch_is_refused(self):
        self.joined()
        with self.assertRaises(game.GameError):
            self.send(type='action', action='forward')

    def test_stop_ends_the_attempt(self):
        self.launched()
        reply = self.send(type='stop')
        self.assertEqual((reply['type'], reply['state']), ('stopped', 'stopped'))

    def test_reroll_changes_identity(self):
        before = self.joined()
        reply = self.send(type='reroll')
        self.assertEqual(reply['type'], 'identity')
        self.assertNotEqual(reply['name'], before['name'])


class TestOtherMessages(ProtocolCase):

    def test_ping_echoes_a_number(self):
        self.assertEqual(self.send(type='ping', t=12.5),
                         {'type': 'pong', 't': 12.5})

    def test_ping_ignores_other_values(self):
        self.assertEqual(self.send(type='ping', t='x' * 500),
                         {'type': 'pong', 't': None})

    def test_bad_messages_are_refused(self):
        for message in ({'type': 'dance'}, {}, {'type': 7}):
            with self.subTest(message=message):
                with self.assertRaises(game.GameError):
                    protocol.handle(self.game, self.session, message)
        with self.assertRaises(game.GameError):
            protocol.handle(self.game, self.session, ['not', 'a', 'dict'])


class TestWorld(ProtocolCase):

    def test_world_lists_started_robots_only_and_the_leaderboard(self):
        idle = protocol.Session()
        protocol.handle(self.game, idle, {'type': 'join'})
        self.launched()
        self.send(type='action', action='turn_right')
        world = protocol.world(self.game)
        self.assertEqual(world['type'], 'world')
        self.assertEqual(len(world['robots']), 1)
        robot = world['robots'][0]
        self.assertEqual(set(robot), {'id', 'name', 'color', 'cell', 'heading',
                                      'state'})
        self.assertEqual((robot['cell'], robot['heading'], robot['state']),
                         ([0, 0], maze.SOUTH, 'running'))
        self.assertEqual(world['leaderboard'], [])

    def test_world_includes_finishers(self):
        self.launched()
        self.send(type='action', action='forward')
        self.send(type='action', action='forward')
        world = protocol.world(self.game)
        self.assertEqual([r['moves'] for r in world['leaderboard']], [2])


if __name__ == '__main__':
    unittest.main()
