#!/usr/bin/env python
import random
import unittest

from lib import maze


def reachable(m):
    seen, todo = {m.start}, [m.start]
    while todo:
        cell = todo.pop()
        for direction in range(4):
            if not m.has_wall(cell, direction):
                neighbor = maze.step(cell, direction)
                if neighbor not in seen:
                    seen.add(neighbor)
                    todo.append(neighbor)
    return seen


class TestMaze(unittest.TestCase):

    def make(self, loops=False, seed=1, width=15, height=15, hard=False):
        return maze.generate(width, height, loops, random.Random(seed),
                             hard=hard)

    def test_perfect_maze_is_a_spanning_tree(self):
        for seed in range(20):
            m = self.make(seed=seed)
            self.assertEqual(len(reachable(m)), 225)
            self.assertEqual(len(m.passages), 224)

    def test_loops_add_passages_and_stay_connected(self):
        m = self.make(loops=True)
        self.assertGreater(len(m.passages), 224)
        self.assertEqual(len(reachable(m)), 225)

    def test_exit_is_on_the_east_or_south_edge(self):
        exits = set()
        for seed in range(50):
            m = self.make(seed=seed)
            x, y = m.exit
            self.assertEqual(m.start, (0, 0))
            self.assertTrue(x == 14 or y == 14, m.exit)
            exits.add(m.exit)
        self.assertGreater(len(exits), 10)

    def test_hard_mode_has_a_middle_exit_and_loops(self):
        m = self.make(hard=True)
        self.assertEqual(m.exit, (7, 7))
        self.assertGreater(len(m.passages), 224)

    def test_outer_boundary_is_walled(self):
        m = self.make(loops=True)
        for i in range(15):
            self.assertTrue(m.has_wall((i, 0), maze.NORTH))
            self.assertTrue(m.has_wall((14, i), maze.EAST))
            self.assertTrue(m.has_wall((i, 14), maze.SOUTH))
            self.assertTrue(m.has_wall((0, i), maze.WEST))

    def test_same_seed_gives_same_maze(self):
        self.assertEqual(self.make(seed=5).passages, self.make(seed=5).passages)

    def test_to_dict_lists_open_sides_per_cell(self):
        data = self.make(width=2, height=1).to_dict()
        self.assertEqual((data['width'], data['height']), (2, 1))
        # Bit values: north 1, east 2, south 4, west 8.
        self.assertEqual(data['cells'], [[2, 8]])


if __name__ == '__main__':
    unittest.main()
