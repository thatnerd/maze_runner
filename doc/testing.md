# Running the tests

From the repository root, with the virtualenv active (direnv does this):

    python -m unittest test.test_maze test.test_game test.test_server test.test_netguard
    node --test test/*.test.js

The JavaScript tests include `test/e2e.test.js`, which starts the real server
from `.venv` and plays phones against it with real WebSockets. It is skipped if
there is no `.venv`.

(`node --test` on its own also works. Naming the `test/` directory does not.)

The interpreter tests run student programs against real mazes in
`test/fixtures/mazes.json`. Regenerate that file after changing maze
generation:

    python -m script.make_test_mazes
