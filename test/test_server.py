#!/usr/bin/env python
import asyncio
import random
import unittest

import aiohttp

from aiohttp import WSServerHandshakeError
from aiohttp.test_utils import TestClient, TestServer

from lib import maze, server

LAN_IP = '192.168.1.20'
PORT = 8000
ACTION_INTERVAL = 0.05
LAN_HOST = f'{LAN_IP}:{PORT}'


class TestNetworkCheckServer(unittest.IsolatedAsyncioTestCase):

    async def asyncSetUp(self):
        self.maze = maze.generate(15, 15, False, random.Random(1))
        self.client = TestClient(TestServer(
            server.create_app(LAN_IP, PORT, self.maze,
                              action_interval=ACTION_INTERVAL,
                              broadcast_interval=0.02)))
        await self.client.start_server()

    async def asyncTearDown(self):
        await self.client.close()

    async def get(self, path, host=LAN_HOST):
        return await self.client.get(path, headers={'Host': host})

    async def test_phone_page_is_served(self):
        response = await self.get('/phone')
        self.assertEqual(response.status, 200)

    async def test_maze_is_served_as_json(self):
        response = await self.get('/maze.json')
        self.assertEqual(response.status, 200)
        self.assertEqual(await response.json(), self.maze.to_dict())

    async def test_maze_drawing_script_is_served(self):
        response = await self.get('/maze.js')
        self.assertEqual(response.status, 200)
        self.assertIn('javascript', response.content_type)

    async def test_maze_is_refused_for_unknown_host_header(self):
        response = await self.get('/maze.json', host='evil.example.com')
        self.assertEqual(response.status, 403)

    async def test_unknown_host_header_is_refused(self):
        response = await self.get('/phone', host='evil.example.com')
        self.assertEqual(response.status, 403)

    async def test_screen_page_works_via_localhost(self):
        response = await self.get('/', host=f'localhost:{PORT}')
        self.assertEqual(response.status, 200)

    async def test_qr_code_is_svg(self):
        response = await self.get('/qr.svg', host=f'localhost:{PORT}')
        self.assertEqual(response.content_type, 'image/svg+xml')

    async def connect(self, origin=f'http://{LAN_HOST}'):
        headers = {'Host': LAN_HOST}
        if origin:
            headers['Origin'] = origin
        return await self.client.ws_connect('/ws', headers=headers)

    async def reply(self, ws):
        """The next reply, skipping the world updates that arrive any time."""
        while True:
            message = await asyncio.wait_for(ws.receive_json(), 2)
            if message['type'] != 'world':
                return message

    async def receive_until(self, ws, kind):
        while True:
            message = await asyncio.wait_for(ws.receive_json(), 2)
            if message['type'] == kind:
                return message

    async def test_phone_can_join_launch_and_move(self):
        ws = await self.connect()
        await ws.send_json({'type': 'join'})
        joined = await self.reply(ws)
        self.assertEqual(joined['type'], 'joined')
        self.assertEqual(joined['maze'], self.maze.to_dict())
        await ws.send_json({'type': 'launch'})
        self.assertEqual((await self.reply(ws))['state'], 'running')
        await ws.send_json({'type': 'action', 'action': 'turn_left'})
        self.assertEqual((await self.reply(ws))['type'], 'result')
        await ws.close()

    async def test_everyone_receives_world_updates(self):
        first, second = await self.connect(), await self.connect()
        await first.send_json({'type': 'join'})
        await second.send_json({'type': 'join'})
        await first.send_json({'type': 'launch'})
        world = await self.receive_until(second, 'world')
        while not world['robots']:
            world = await self.receive_until(second, 'world')
        self.assertEqual(world['robots'][0]['state'], 'running')
        await first.close()
        await second.close()

    async def test_status_counts_connections_and_robots(self):
        ws = await self.connect()
        await ws.send_json({'type': 'join'})
        await self.reply(ws)
        status = await (await self.get('/status', f'localhost:{PORT}')).json()
        self.assertEqual(status, {'connected': 1, 'robots': 1})
        await ws.close()

    async def test_robot_is_removed_when_the_phone_disconnects(self):
        ws = await self.connect()
        await ws.send_json({'type': 'join'})
        await self.reply(ws)
        self.assertEqual(len(self.client.app['game'].robots()), 1)
        await ws.close()
        for _ in range(50):
            if not self.client.app['game'].robots():
                break
            await asyncio.sleep(0.02)
        self.assertEqual(self.client.app['game'].robots(), [])

    async def test_actions_are_paced(self):
        ws = await self.connect()
        await ws.send_json({'type': 'join'})
        await self.reply(ws)
        await ws.send_json({'type': 'launch'})
        await self.reply(ws)
        loop = asyncio.get_running_loop()
        started = loop.time()
        for _ in range(4):
            await ws.send_json({'type': 'action', 'action': 'turn_left'})
            await self.reply(ws)
        # Four actions at 0.05 s apart: the first goes at once, then three waits.
        self.assertGreaterEqual(loop.time() - started, 3 * ACTION_INTERVAL * 0.9)
        await ws.close()

    async def test_bad_json_gets_an_error_and_the_connection_stays_open(self):
        ws = await self.connect()
        await ws.send_str('not json')
        self.assertEqual((await self.reply(ws))['type'], 'error')
        await ws.send_json({'type': 'ping', 't': 1})
        self.assertEqual((await self.reply(ws))['type'], 'pong')
        await ws.close()

    async def test_game_errors_are_reported_to_the_phone(self):
        ws = await self.connect()
        await ws.send_json({'type': 'launch'})
        reply = await self.reply(ws)
        self.assertEqual(reply['type'], 'error')
        self.assertTrue(reply['message'])
        await ws.close()

    async def test_oversized_messages_close_the_connection(self):
        ws = await self.connect()
        await ws.send_str('x' * 10000)
        message = await ws.receive()
        self.assertIn(message.type, (aiohttp.WSMsgType.CLOSE,
                                     aiohttp.WSMsgType.CLOSING,
                                     aiohttp.WSMsgType.CLOSED))

    async def test_websocket_without_an_origin_header_is_allowed(self):
        # Browsers always send Origin, so a missing one is a script, not a web page.
        ws = await self.connect(origin=None)
        await ws.send_json({'type': 'ping', 't': 1})
        self.assertEqual((await self.reply(ws))['type'], 'pong')
        await ws.close()

    async def test_websocket_from_foreign_origin_is_refused(self):
        with self.assertRaises(WSServerHandshakeError):
            await self.connect(origin='http://evil.example.com')

    async def test_page_scripts_are_served_but_nothing_else(self):
        for name in ('interpreter', 'runner', 'connection', 'editor_tools',
                     'default_code', 'phone', 'maze'):
            with self.subTest(name=name):
                response = await self.get(f'/{name}.js')
                self.assertEqual(response.status, 200)
        self.assertEqual((await self.get('/server.js')).status, 404)


if __name__ == '__main__':
    unittest.main()
