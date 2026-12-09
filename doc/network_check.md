# Network check

## One-time setup
    python3 -m venv .venv
    .venv/bin/pip install -r requirements.txt

## Run (from the repository root)
    .venv/bin/python -m script.network_check

With direnv (`direnv allow` once in the repository), entering the directory puts
the virtualenv first on `PATH` and the repository root on `PYTHONPATH`, so this
also works:

    ./script/network_check.py

Open http://localhost:8000/ on the Mac and scan the QR code with a phone on the
same Wi-Fi. If macOS asks whether to accept incoming connections, allow it.
Stop with Ctrl-C.

## Pass
The phone says the live connection is working, and the round-trip count keeps
rising for a minute. Averages well under 250 ms suit 4 actions per second.

## If the phone cannot load the page
- Check the phone is on the same Wi-Fi, not cellular, with any VPN off.
- Check the macOS firewall settings.
- At school, the network may block device-to-device traffic. A travel router or
  hotspot is the fallback.

Restart the command after changing networks, since the address changes.
