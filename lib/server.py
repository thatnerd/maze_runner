"""The web server: pages for the big screen and phones, and the game socket."""
import asyncio
import contextlib
import io
import json
import random
from pathlib import Path

import segno
from aiohttp import web

from lib import game as games
from lib import maze as mazes
from lib import netguard, protocol

PAGES = Path(__file__).parent / 'pages'
SCRIPTS = {'maze', 'interpreter', 'runner', 'connection', 'editor_tools',
           'default_code', 'phone'}
MAX_MESSAGE_BYTES = 4096


def create_app(lan_ip, port, maze=None, action_interval=0.25,
               broadcast_interval=0.1):
    """Build the web app.

    A fresh normal-mode maze is made if none is given. Robots act at most once
    every action_interval seconds, and the world is pushed to everyone at most
    once every broadcast_interval seconds.
    """
    maze = maze or mazes.generate(15, 15, False, random.Random())
    game = games.Game(maze, random.Random())
    phone_url = f'http://{lan_ip}:{port}/phone'
    allowed_hosts = {f'{h}:{port}' for h in (lan_ip, 'localhost', '127.0.0.1')}
    clients = set()
    changed = {'world': False}

    @web.middleware
    async def local_only(request, handler):
        # The Host check stops other web sites reaching us by DNS rebinding.
        if (not netguard.is_local_address(request.remote)
                or request.host not in allowed_hosts):
            raise web.HTTPForbidden()
        return await handler(request)

    async def screen(request):
        return web.FileResponse(PAGES / 'screen.html')

    async def phone(request):
        return web.FileResponse(PAGES / 'phone.html')

    async def script(request):
        name = request.match_info['name']
        if name not in SCRIPTS:
            raise web.HTTPNotFound()
        return web.FileResponse(PAGES / f'{name}.js')

    async def maze_json(request):
        return web.json_response(game.maze.to_dict())

    async def qr(request):
        buffer = io.BytesIO()
        segno.make(phone_url).save(buffer, kind='svg', scale=10, border=4,
                                   light='white')
        return web.Response(body=buffer.getvalue(),
                            content_type='image/svg+xml')

    async def info(request):
        return web.json_response({'url': phone_url})

    async def status(request):
        return web.json_response({'connected': len(clients),
                                  'robots': len(game.robots())})

    async def play(request):
        # Browsers always send Origin on a WebSocket; refuse other web sites.
        origin = request.headers.get('Origin')
        if origin is not None and origin != f'http://{request.host}':
            raise web.HTTPForbidden()
        ws = web.WebSocketResponse(heartbeat=10, max_msg_size=MAX_MESSAGE_BYTES)
        await ws.prepare(request)
        clients.add(ws)
        session = protocol.Session()
        loop = asyncio.get_running_loop()
        last_action = -action_interval
        try:
            async for message in ws:
                if message.type != web.WSMsgType.TEXT:
                    continue
                try:
                    data = json.loads(message.data)
                    if isinstance(data, dict) and data.get('type') == 'action':
                        wait = last_action + action_interval - loop.time()
                        if wait > 0:
                            await asyncio.sleep(wait)
                        last_action = loop.time()
                    reply = protocol.handle(game, session, data)
                except ValueError:
                    reply = {'type': 'error', 'message': 'Not valid JSON.'}
                except games.GameError as error:
                    reply = {'type': 'error', 'message': str(error)}
                await ws.send_json(reply)
                changed['world'] = True
        finally:
            clients.discard(ws)
            protocol.leave(game, session)
            changed['world'] = True
        return ws

    async def broadcast_forever():
        while True:
            await asyncio.sleep(broadcast_interval)
            if not changed['world']:
                continue
            changed['world'] = False
            text = json.dumps(protocol.world(game))
            await asyncio.gather(*(ws.send_str(text) for ws in list(clients)),
                                 return_exceptions=True)

    async def broadcaster(app):
        task = asyncio.create_task(broadcast_forever())
        yield
        task.cancel()
        with contextlib.suppress(asyncio.CancelledError):
            await task

    app = web.Application(middlewares=[local_only])
    app['game'] = game
    app.cleanup_ctx.append(broadcaster)
    app.add_routes([web.get('/', screen), web.get('/phone', phone),
                    web.get('/{name:[a-z_]+}.js', script),
                    web.get('/qr.svg', qr), web.get('/maze.json', maze_json),
                    web.get('/info', info), web.get('/status', status),
                    web.get('/ws', play)])
    return app
