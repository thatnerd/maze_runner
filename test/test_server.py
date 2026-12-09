#!/usr/bin/env python
import random
import unittest

from aiohttp import WSServerHandshakeError
from aiohttp.test_utils import TestClient, TestServer

from lib import maze, server

LAN_IP = '192.168.1.20'
PORT = 8000
LAN_HOST = f'{LAN_IP}:{PORT}'


class TestNetworkCheckServer(unittest.IsolatedAsyncioTestCase):

    async def asyncSetUp(self):
        self.maze = maze.generate(15, 15, False, random.Random(1))
        self.client = TestClient(TestServer(
            server.create_app(LAN_IP, PORT, self.maze)))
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

    async def test_websocket_echoes_and_counts_phone(self):
        ws = await self.client.ws_connect(
            '/ws', headers={'Host': LAN_HOST, 'Origin': f'http://{LAN_HOST}'})
        await ws.send_str('ping 1')
        self.assertEqual(await ws.receive_str(), 'ping 1')
        status = await (await self.get('/status', f'localhost:{PORT}')).json()
        self.assertEqual(status, {'connected': 1, 'succeeded': 1})
        await ws.close()

    async def test_websocket_from_foreign_origin_is_refused(self):
        with self.assertRaises(WSServerHandshakeError):
            await self.client.ws_connect(
                '/ws', headers={'Host': LAN_HOST,
                                'Origin': 'http://evil.example.com'})


if __name__ == '__main__':
    unittest.main()
