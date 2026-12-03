"""Keep the server reachable from the local network only."""
import ipaddress
import socket

LOCAL_NETWORKS = tuple(ipaddress.ip_network(n) for n in (
    '127.0.0.0/8', '10.0.0.0/8', '172.16.0.0/12', '192.168.0.0/16',
    '169.254.0.0/16'))


def is_local_address(ip):
    """True if ip is a loopback, private or link-local IPv4 address."""
    try:
        address = ipaddress.ip_address(ip)
    except ValueError:
        return False
    return any(address in network for network in LOCAL_NETWORKS)


def lan_ip():
    """Return this machine's address on its default network."""
    with socket.socket(socket.AF_INET, socket.SOCK_DGRAM) as sock:
        # Connecting a UDP socket sends nothing; it only picks a route.
        sock.connect(('10.255.255.255', 1))
        return sock.getsockname()[0]
