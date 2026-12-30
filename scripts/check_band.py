"""Exercise the actual reader's synthetic decoder without touching Bluetooth."""
import sys
import asyncio
import threading
import tempfile
import json
import http.client
from pathlib import Path
import neural_band as bridge

sys.path.insert(0, str(Path(__file__).resolve().parents[2]/"NeuralBand"))
import app
import recording

bridge.attach(app)
with tempfile.TemporaryDirectory() as folder:
    session = app.Session(True, "all", Path(folder))
    stop = threading.Event()

    def collect(event):
        session.add(event)
        if session.count["emg"] >= 1024:
            stop.set()

    asyncio.run(recording.demo(collect, stop))
    with bridge.ThreadingHTTPServer(("127.0.0.1",0),bridge.Handler) as server:
        threading.Thread(target=server.serve_forever, daemon=True).start()
        def request(origin, code, method="GET"):
            connection = http.client.HTTPConnection(*server.server_address)
            connection.request(method,"/emg", headers={"Host":bridge.HOST,"Origin":origin,"Authorization":"Bearer "+code})
            response = connection.getresponse()
            return response.status, response.read()
        origin = "http://localhost:5173"
        assert request(origin,"bad")[0] == 401
        assert request("https://untrusted.example",bridge.feed.code)[0] == 403
        assert request(origin,"","OPTIONS")[0] == 204
        status, body = request(origin,bridge.feed.code)
        snapshot = json.loads(body)
        assert status == 200 and snapshot["demo"]
        assert len(snapshot["windows"]) == 4, snapshot
        assert all(len(w["channels"])==8 and all(w["channels"]) for w in snapshot["windows"])
        server.shutdown()
    session.close("finished")
    assert not bridge.feed.snapshot()["windows"]
    print("Decoder, bridge, access checks and cleanup passed")

# The direct helper uses a single ephemeral session and expires without a browser.
import band_direct
import time
from unittest.mock import patch

async def fake_acquire(feed, stop, demo):
    assert demo
    while not stop.is_set():
        await asyncio.sleep(.01)

with patch.object(band_direct, "acquire", fake_acquire):
    for explicit in (True, False):
        direct = band_direct.Session()
        try:
            assert direct.request("/emg",origin,"a")[0] == 409
            assert direct.request("/preview",origin,"a")[1]["demo"]
            assert direct.request("/connect",origin,"b")[0] == 409
            assert direct.request("/stop",origin,"b")[0] == 409
            assert direct.request("/emg","http://localhost:4173","a")[0] == 409
            assert not direct.expired()
            if explicit:
                assert direct.request("/stop",origin,"a")[0] == 200
            else:
                direct.deadline = time.monotonic()-1
            assert direct.expired()
            assert direct.request("/emg",origin,"a")[0] == 410
            direct.worker.join(2)
            assert not direct.worker.is_alive()
            assert direct.feed.snapshot()["stream"] is None
        finally:
            direct.stop.set()
print("Direct session isolation, stop and timeout passed")

from contextlib import asynccontextmanager
from types import SimpleNamespace
import reader

@asynccontextmanager
async def virtual_radio(store, report, *, ask):
    assert ask is True
    yield object()

async def fake_live(device, store, report, consume, stop, only):
    assert only
    def ingest(event):
        consume(event)
        if live_feed.windows:
            stop.set()
    await recording.demo(ingest, stop)

async def check_adapter():
    empty = SimpleNamespace(load=lambda _: None, load_pending=lambda _: None)
    with patch.object(reader, "Store", return_value=empty), patch.object(reader, "radio", side_effect=AssertionError):
        assert "enrollment" in await band_direct.acquire(live_feed, threading.Event(), False)
        empty.load_pending=lambda _: SimpleNamespace(stage="finish", band_point=None)
        assert await band_direct.acquire(live_feed, threading.Event(), False) == reader.KEY_REQUIRED
        empty.load=lambda _: SimpleNamespace(band_public_key=None)
        assert "blocked" in await band_direct.acquire(live_feed, threading.Event(), False)
    complete = SimpleNamespace(load=lambda _: SimpleNamespace(band_public_key=object()))
    with patch.object(reader, "Store", return_value=complete), patch.object(reader, "radio", virtual_radio), patch.object(reader, "live", fake_live):
        await asyncio.wait_for(band_direct.acquire(live_feed, threading.Event(), False), 5)
        assert len(live_feed.windows)==1
live_feed = bridge.Feed()
live_feed.begin(True)
asyncio.run(check_adapter())
print("Missing enrollment and simulated EMG-only reader adapter passed")
