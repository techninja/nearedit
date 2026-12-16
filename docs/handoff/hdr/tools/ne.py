"""Small client for this agent's own NearEdit server (http://127.0.0.1:6701)."""
import json
import time
import urllib.error
import urllib.parse
import urllib.request

BASE = "http://127.0.0.1:6701/api"
_opener = urllib.request.build_opener(urllib.request.ProxyHandler({}))


def call(method, path, body=None, raw=False, timeout=600):
    data = None if body is None else json.dumps(body).encode()
    req = urllib.request.Request(BASE + path, data=data, method=method,
                                 headers={"Content-Type": "application/json"} if data else {})
    t0 = time.time()
    try:
        with _opener.open(req, timeout=timeout) as r:
            payload = r.read()
            status = r.status
            ctype = r.headers.get("Content-Type", "")
    except urllib.error.HTTPError as e:
        payload, status, ctype = e.read(), e.code, e.headers.get("Content-Type", "")
    dt = time.time() - t0
    if raw:
        return status, payload, dt
    try:
        return status, json.loads(payload or b"null"), dt
    except ValueError:
        return status, payload[:300], dt


def q(path):
    return urllib.parse.quote(path, safe="")


def wait_job(job_id, poll=0.5, timeout=3600, on_tick=None):
    t0 = time.time()
    while True:
        _, job, _ = call("GET", f"/jobs/{job_id}")
        if on_tick:
            on_tick(job)
        if job.get("status") in ("complete", "error", "cancelled"):
            return job, time.time() - t0
        if time.time() - t0 > timeout:
            return job, time.time() - t0
        time.sleep(poll)
