#!/usr/bin/env python
"""Run the network check. Usage: .venv/bin/python -m script.network_check"""
import argparse

from aiohttp import web

from lib import netguard, server


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('--port', type=int, default=8000)
    port = parser.parse_args().port
    try:
        ip = netguard.lan_ip()
    except OSError:
        raise SystemExit('No network found. Connect to Wi-Fi and try again.')
    if not netguard.is_local_address(ip):
        raise SystemExit(f'{ip} is not a private address; refusing to serve.')
    print(f'Big screen: http://localhost:{port}/')
    print(f'Phones:     http://{ip}:{port}/phone')
    web.run_app(server.create_app(ip, port), host=[ip, '127.0.0.1'],
                port=port, print=None)


if __name__ == '__main__':
    main()
