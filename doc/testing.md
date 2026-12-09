# Running the tests

From the repository root, with the virtualenv active (direnv does this):

    python -m unittest test.test_maze test.test_game test.test_server test.test_netguard
    node --test test/*.test.js

(`node --test` on its own also works. Naming the `test/` directory does not.)

The interpreter tests run student programs against real mazes in
`test/fixtures/mazes.json`. Regenerate that file after changing maze
generation:

    python -m script.make_test_mazes
