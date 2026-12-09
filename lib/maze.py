"""Maze generation. Cells are (x, y) with (0, 0) in the north-west corner."""
from dataclasses import dataclass

NORTH, EAST, SOUTH, WEST = range(4)
OFFSETS = ((0, -1), (1, 0), (0, 1), (-1, 0))
LOOP_FRACTION = 0.15  # share of remaining inner walls removed to make loops


def step(cell, direction):
    """Return the cell next to cell in the given direction."""
    dx, dy = OFFSETS[direction]
    return cell[0] + dx, cell[1] + dy


@dataclass
class Maze:
    width: int
    height: int
    passages: set  # frozensets of two neighboring cells with no wall between
    start: tuple
    exit: tuple

    def has_wall(self, cell, direction):
        return frozenset({cell, step(cell, direction)}) not in self.passages

    def to_dict(self):
        """For drawing: one number per cell, a bit set for each open side."""
        cells = [[sum(1 << d for d in range(4) if not self.has_wall((x, y), d))
                  for x in range(self.width)] for y in range(self.height)]
        return {'width': self.width, 'height': self.height, 'cells': cells,
                'start': list(self.start), 'exit': list(self.exit)}


def generate(width, height, loops, rng, hard=False):
    """Carve a maze with one path between any two cells, optionally add loops.

    The exit is normally on the east or south edge, where following one wall
    always finds it, loops or not. Hard mode always adds loops and puts the
    exit in the middle, where following one wall usually fails.
    """
    def inside(cell):
        return 0 <= cell[0] < width and 0 <= cell[1] < height

    passages = set()
    visited = {(0, 0)}
    path = [(0, 0)]
    while path:
        cell = path[-1]
        choices = [n for d in range(4)
                   if inside(n := step(cell, d)) and n not in visited]
        if not choices:
            path.pop()
            continue
        neighbor = rng.choice(choices)
        passages.add(frozenset({cell, neighbor}))
        visited.add(neighbor)
        path.append(neighbor)

    if loops or hard:
        walls = [pair for y in range(height) for x in range(width)
                 for d in (EAST, SOUTH)
                 if inside(n := step((x, y), d))
                 and (pair := frozenset({(x, y), n})) not in passages]
        count = min(len(walls), max(1, round(len(walls) * LOOP_FRACTION)))
        passages.update(rng.sample(walls, count))

    if hard:
        goal = (width // 2, height // 2)
    else:
        east = [(width - 1, y) for y in range(height)]
        south = [(x, height - 1) for x in range(width - 1)]
        goal = rng.choice([c for c in east + south if c != (0, 0)])
    return Maze(width, height, passages, start=(0, 0), exit=goal)
