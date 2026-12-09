"""Network check server: can a phone reach this machine and stay connected?"""
import io
import random
from pathlib import Path

import segno
from aiohttp import web

from lib import maze as mazes, netguard

PAGES = Path(__file__).parent / 'pages'


def create_app(lan_ip, port, maze=None):
    """Build the web app. A fresh normal-mode maze is made if none is given."""
    maze = maze or mazes.generate(15, 15, False, random.Random())
    phone_url = f'http://{lan_ip}:{port}/phone'
    allowed_hosts = {f'{h}:{port}' for h in (lan_ip, 'localhost', '127.0.0.1')}
    connected = set()
    succeeded = set()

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

    async def maze_json(request):
        return web.json_response(maze.to_dict())

    async def maze_js(request):
        return web.FileResponse(PAGES / 'maze.js')

    async def qr(request):
        buffer = io.BytesIO()
        segno.make(phone_url).save(buffer, kind='svg', scale=10, border=4,
                                   light='white')
        return web.Response(body=buffer.getvalue(),
                            content_type='image/svg+xml')

    async def info(request):
        return web.json_response({'url': phone_url})

    async def status(request):
        return web.json_response({'connected': len(connected),
                                  'succeeded': len(succeeded)})

    async def echo(request):
        if request.headers.get('Origin') != f'http://{request.host}':
            raise web.HTTPForbidden()
        ws = web.WebSocketResponse(heartbeat=10, max_msg_size=256)
        await ws.prepare(request)
        connected.add(ws)
        try:
            async for message in ws:
                if message.type == web.WSMsgType.TEXT:
                    succeeded.add(request.remote)
                    await ws.send_str(message.data)
        finally:
            connected.discard(ws)
        return ws

    app = web.Application(middlewares=[local_only])
    app.add_routes([web.get('/', screen), web.get('/phone', phone),
                    web.get('/qr.svg', qr),
                    web.get('/maze.json', maze_json),
                    web.get('/maze.js', maze_js), web.get('/info', info),
                    web.get('/status', status), web.get('/ws', echo)])
    return app
