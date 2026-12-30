"""On-demand EMG only. No Tk, recording.Session files or radio use before consent."""
import asyncio
import json
import os
import sys
import threading
import time
from http.server import ThreadingHTTPServer
from pathlib import Path

from neural_band import Feed, Handler, HOST, ORIGINS


async def acquire(feed, stop, demo):
    folder = Path(__file__).resolve().parents[2] / "NeuralBand"
    if not (folder / "reader.py").is_file():
        return "Install the NeuralBand reader beside StressRecovery on this laptop."
    os.environ['PATH'] = str(Path(sys.executable).parent / 'Library' / 'bin') + ';' + os.environ['PATH']
    sys.path.insert(0, str(folder))
    os.chdir(folder)
    import reader
    import recording

    def consume(event):
        if isinstance(event, recording.EMGBatch) and not stop.is_set():
            feed.add(event)

    if demo:
        await recording.demo(consume, stop)
        return
    if not hasattr(reader, "recording_blocker"):
        return "Update Neural Band Lab to the version requiring verified enrollment."
    store = reader.Store()
    blocker = reader.recording_blocker(store)
    if blocker:
        return blocker
    if stop.is_set():
        return
    if not (folder / "radio_handoff.py").is_file():
        return "Update Neural Band Lab with the Windows Bluetooth handoff before connecting."
    from radio_handoff import HandoffError
    try:
        async with reader.radio(store, lambda _: None, ask=True) as device:
            if not stop.is_set():
                await reader.live(device, store, lambda _: None, consume, stop, True)
    except HandoffError as exc:
        return str(exc)


class Session:
    def __init__(self):
        self.feed = Feed()
        self.owner = None
        self.lock = threading.Lock()
        self.stop = threading.Event()
        self.deadline = time.monotonic() + 30
        self.error = None
        self.worker = None

    def run(self, demo):
        async def watch():
            task = asyncio.create_task(acquire(self.feed, self.stop, demo))
            while not task.done() and not self.stop.is_set():
                await asyncio.wait({task}, timeout=.25)
            if not task.done():
                await asyncio.wait({task}, timeout=5)
                if not task.done():
                    task.cancel()
            return await task
        try:
            self.error = asyncio.run(watch()) or "Band stream ended."
        except asyncio.CancelledError:
            pass
        except Exception as exc:
            # Reader errors are written for people; pass them on instead of hiding them.
            text = str(exc).split(" (operation=")[0].strip()
            self.error = text if text and "http" not in text else "Reader failed. Check the band, radio setup and reader installation."
        finally:
            self.feed.end()

    def expired(self):
        with self.lock:
            if time.monotonic() >= self.deadline:
                self.stop.set()
            return self.stop.is_set()

    def request(self, path, origin, token):
        with self.lock:
            if self.stop.is_set():
                return 410, {}
            if path in ("/connect", "/preview") and self.owner is None:
                self.owner = origin, token
                demo = path == "/preview"
                self.feed.begin(demo)
                self.worker = threading.Thread(target=self.run, args=(demo,))
                self.worker.start()
            if self.owner != (origin, token):
                return 409, {}
            self.deadline = time.monotonic() + 8
            if path == "/stop":
                self.stop.set()
                return 200, {}
            return 200, dict(self.feed.snapshot(), error=self.error)


class Direct(Handler):
    def respond(self, preflight=False):
        origin = self.headers.get("Origin")
        method = "GET" if self.path == "/emg" else "POST"
        if (self.headers.get("Host") != HOST or origin not in ORIGINS or
                self.path not in ("/connect", "/preview", "/emg", "/stop") or
                (not preflight and self.command != method)):
            return self.send_error(403)
        code, result = 204, {}
        if not preflight:
            auth = self.headers.get("Authorization", "")
            if not auth.startswith("Bearer ") or len(auth) != 43:
                return self.send_error(401)
            code, result = self.server.session.request(self.path, origin, auth)
        body = b"" if preflight else json.dumps(result, allow_nan=False).encode()
        self.send_response(code)
        self.send_header("Access-Control-Allow-Origin", origin)
        self.send_header("Access-Control-Allow-Methods", method)
        self.send_header("Access-Control-Allow-Headers", "Authorization")
        self.send_header("Access-Control-Allow-Private-Network", "true")
        self.send_header("Cache-Control", "no-store")
        self.send_header("Content-Type", "application/json")
        self.send_header("Content-Length", str(len(body)))
        self.end_headers()
        self.wfile.write(body)

    def do_POST(self):
        self.respond()


if __name__ == "__main__":
    allowed = sys.argv[1]
    if allowed == 'hosted':
        allowed = 'https://stress-recovery.vercel.app'
    ORIGINS.intersection_update({allowed})
    with ThreadingHTTPServer(("127.0.0.1", 4789), Direct) as server:
        session = server.session = Session()
        server.timeout = .25
        try:
            while not session.expired():
                server.handle_request()
        finally:
            session.stop.set()
            if session.worker:
                session.worker.join()
