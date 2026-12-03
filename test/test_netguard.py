#!/usr/bin/env python
import unittest

from lib import netguard


class TestIsLocalAddress(unittest.TestCase):

    def test_private_and_loopback_addresses_are_local(self):
        for ip in ['127.0.0.1', '10.0.0.6', '172.16.4.1', '172.31.255.254',
                   '192.168.1.20', '169.254.3.3']:
            with self.subTest(ip=ip):
                self.assertTrue(netguard.is_local_address(ip))

    def test_public_and_unparseable_addresses_are_not_local(self):
        for ip in ['8.8.8.8', '172.32.0.1', '192.169.0.1', '', 'nonsense', None]:
            with self.subTest(ip=ip):
                self.assertFalse(netguard.is_local_address(ip))


if __name__ == '__main__':
    unittest.main()
