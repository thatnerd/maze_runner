#!/usr/bin/env python
"""Write mazes for the JavaScript tests to test/fixtures/mazes.json.

Run from the repository root: .venv/bin/python -m script.make_test_mazes
"""
import json
import random
from pathlib import Path

from lib import maze

OUTPUT = Path(__file__).parent.parent / 'test' / 'fixtures' / 'mazes.json'


def main():
    mazes = {
        'normal': [maze.generate(15, 15, False, random.Random(s)).to_dict()
                   for s in range(10)],
        'loops': [maze.generate(15, 15, True, random.Random(s)).to_dict()
                  for s in range(10)],
        'hard': [maze.generate(15, 15, False, random.Random(s),
                               hard=True).to_dict() for s in range(10)],
    }
    OUTPUT.write_text(json.dumps(mazes, separators=(',', ':')) + '\n')
    print(f'wrote {OUTPUT}')


if __name__ == '__main__':
    main()
