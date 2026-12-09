#!/usr/bin/env python
"""Run the Maze Runner server.

Usage (from the repository root): python -m script.serve [--port 8000]
"""
import argparse

from aiohttp import web

from lib import netguard, server


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('--port', type=int, default=8000)
    parser.add_argument('--action-interval', type=float, default=0.25,
                        help='seconds between a robot\'s actions (default 0.25)')
    parser.add_argument('--localhost', action='store_true',
                        help='serve this computer only (for testing)')
    args = parser.parse_args()

    if args.localhost:
        ip = '127.0.0.1'
        hosts = [ip]
    else:
        try:
            ip = netguard.lan_ip()
        except OSError:
            raise SystemExit('No network found. Connect to Wi-Fi and try again.')
        if not netguard.is_local_address(ip):
            raise SystemExit(f'{ip} is not a private address; refusing to serve.')
        hosts = [ip, '127.0.0.1']
    print(f'Big screen: http://localhost:{args.port}/')
    print(f'Phones:     http://{ip}:{args.port}/phone')
    web.run_app(server.create_app(ip, args.port,
                                  action_interval=args.action_interval),
                host=hosts, port=args.port, print=None)


if __name__ == '__main__':
    main()
