"""Loopback adapter for the local Neural Band Lab desktop reader."""
import json
import math
import os
import secrets
import sys
import threading
import time
from collections import deque
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path

HOST = "127.0.0.1:4789"
ORIGINS = {"https://stress-recovery.vercel.app"} | {
    f"http://{host}:{port}" for host in ("localhost", "127.0.0.1") for port in (5173, 4173, 5197)
}


class Feed:
    def __init__(self):
        self.lock = threading.Lock()
        self.stream = None
        self.windows = deque(maxlen=16)
        self.code = secrets.token_hex(8)

    def begin(self, demo):
        with self.lock:
            self.stream = secrets.token_hex(8)
            self.demo = demo
            self.windows.clear()
            self.rows = []
            self.last = None
            self.index = 0

    def add(self, batch):
        # One non-overlapping 125 ms window. Never span a missing packet.
        if self.last and (batch.sequence != self.last.sequence + 1 or
                          not 7000 <= batch.timestamp - self.last.timestamp <= 8600):
            self.rows.clear()
        self.last = batch
        if len(batch.values) != 16 or any(len(row) != 8 for row in batch.values):
            self.rows.clear()
            return
        if not self.rows:
            self.start = batch.received_at
        self.rows.extend(batch.values)
        if len(self.rows) < 256:
            return
        channels = []
        for column in zip(*self.rows):
            mean = sum(column) / 256
            rms = math.sqrt(sum((v-mean)**2 for v in column) / 256)
            channels.append(round(rms, 4) if rms and min(column)>0 and max(column)<65535 else None)
        self.rows.clear()
        self.index += 1
        with self.lock:
            self.windows.append(dict(id=self.index, start=self.start*1000-15/2.048,
                                     end=batch.received_at*1000, channels=channels))

    def end(self):
        with self.lock:
            self.windows.clear()
            self.stream = None

    def snapshot(self):
        with self.lock:
            return dict(now=time.monotonic()*1000, stream=self.stream,
                        demo=getattr(self, "demo", False), windows=list(self.windows))


feed = Feed()


class Handler(BaseHTTPRequestHandler):
    def log_message(self, *args):
        pass

    def respond(self, preflight=False):
        origin = self.headers.get("Origin")
        if origin not in ORIGINS or self.headers.get("Host") != HOST or self.path != "/emg":
            return self.send_error(403)
        if not preflight and self.headers.get("Authorization") != "Bearer " + feed.code:
            return self.send_error(401)
        body = b"" if preflight else json.dumps(feed.snapshot(), allow_nan=False).encode()
        self.send_response(204 if preflight else 200)
        self.send_header("Access-Control-Allow-Origin", origin)
        self.send_header("Access-Control-Allow-Methods", "GET")
        self.send_header("Access-Control-Allow-Headers", "Authorization")
        self.send_header("Access-Control-Allow-Private-Network", "true")
        self.send_header("Cache-Control", "no-store")
        self.send_header("Content-Type", "application/json")
        self.send_header("Content-Length", str(len(body)))
        self.end_headers()
        self.wfile.write(body)

    def do_OPTIONS(self):
        self.respond(True)

    def do_GET(self):
        self.respond()


def attach(app):
    class LinkedSession(app.Session):
        def add(self, event):
            if isinstance(event, app.EMGBatch):
                if not getattr(self, "linked", False):
                    feed.begin(self.demo)
                    self.linked = True
                feed.add(event)
            super().add(event)

        def close(self, status):
            if getattr(self, "linked", False):
                feed.end()
            super().close(status)

    app.Session = LinkedSession


if __name__ == "__main__":
    reader = Path(sys.argv[1]) if len(sys.argv)>1 else Path(__file__).resolve().parents[2]/"NeuralBand"
    if not (reader/"app.py").is_file():
        sys.exit("Pass your NeuralBand folder as the first argument.")
    sys.path.insert(0, str(reader.resolve()))
    os.chdir(reader)
    import app
    attach(app)
    with ThreadingHTTPServer(("127.0.0.1", 4789), Handler) as server:
        threading.Thread(target=server.serve_forever, daemon=True).start()
        print("BaseLine private connection code:", feed.code, flush=True)
        root = app.tk.Tk()
        app.App(root)
        root.title("Neural Band Lab | BaseLine code " + feed.code)
        root.mainloop()
        server.shutdown()
