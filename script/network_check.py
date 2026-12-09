#!/usr/bin/env python
"""The network check is now part of the main server: use script/serve.py.

The phone page shows the connection speed under the maze, and the big screen
shows how many phones are connected.
"""
from script import serve

if __name__ == '__main__':
    serve.main()
