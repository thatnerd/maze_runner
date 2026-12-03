#!/usr/bin/env python
import unittest

from aiohttp import WSServerHandshakeError
from aiohttp.test_utils import TestClient, TestServer

from lib import server

LAN_IP = '192.168.1.20'
PORT = 8000
LAN_HOST = f'{LAN_IP}:{PORT}'


class TestNetworkCheckServer(unittest.IsolatedAsyncioTestCase):

    async def asyncSetUp(self):
        self.client = TestClient(TestServer(server.create_app(LAN_IP, PORT)))
        await self.client.start_server()

    async def asyncTearDown(self):
        await self.client.close()

    async def get(self, path, host=LAN_HOST):
        return await self.client.get(path, headers={'Host': host})

    async def test_phone_page_is_served(self):
        response = await self.get('/phone')
        self.assertEqual(response.status, 200)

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
