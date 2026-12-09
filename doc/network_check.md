# Running the server and checking the network

## One-time setup
    python3 -m venv .venv
    .venv/bin/pip install -r requirements.txt

## Run (from the repository root)
    .venv/bin/python -m script.serve

With direnv (`direnv allow` once in the repository), entering the directory puts
the virtualenv first on `PATH` and the repository root on `PYTHONPATH`, so this
also works:

    ./script/serve.py

(`script/network_check.py` still works; it just runs the same server.)

Options: `--port 8000`, `--action-interval 0.25` (seconds between a robot's
actions), and `--localhost` (this computer only, for testing).

Open http://localhost:8000/ on the Mac and scan the QR code with a phone on the
same Wi-Fi. If macOS asks whether to accept incoming connections, allow it.
Stop with Ctrl-C.

## Pass
The phone shows the maze, its name and the code editor, and "Connection: N ms"
under the editor stays steady. Averages well under 250 ms suit 4 actions per
second. The big screen counts connected phones and robots.

## If the phone cannot load the page
- Check the phone is on the same Wi-Fi, not cellular, with any VPN off.
- Check the macOS firewall settings.
- At school, the network may block device-to-device traffic. A travel router or
  hotspot is the fallback.

Restart the command after changing networks, since the address changes.
