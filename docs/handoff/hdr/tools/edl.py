"""Timeline documents for the tests (EDL v3; the server normalises missing fields)."""
import os

S = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))


def media(rel):
    return f"{S}/media/{rel}"


def clip(rel, start, duration, source_in=0.0, cid=None, **extra):
    c = {"clipId": cid or f"c{abs(hash((rel, start, source_in))) % 10**8}", "sourceFile": media(rel),
         "sourceIn": source_in, "sourceOut": source_in + duration, "timelineStart": start, "timelineEnd": start + duration}
    c.update(extra)
    return c


def title(text, start, duration, cid="t1", size=90):
    return {"clipId": cid, "sourceFile": "", "sourceIn": 0, "sourceOut": duration, "timelineStart": start,
            "timelineEnd": start + duration, "text": {"content": text, "fontSize": size}}


def doc(video_tracks, audio_tracks=(), resolution="1920x1080", fps=30):
    tracks = [{"trackId": f"v{i}", "type": "video", "name": f"Video {i + 1}", "clips": list(c)} for i, c in enumerate(video_tracks)]
    tracks += [{"trackId": f"a{i}", "type": "audio", "name": f"Audio {i + 1}", "clips": list(c)} for i, c in enumerate(audio_tracks)]
    return {"version": 3, "fps": fps, "resolution": resolution, "tracks": tracks}


def plain(rel, duration, audio=True, **kw):
    """One file alone on the timeline: the FFmpeg filter-graph path."""
    v = clip(rel, 0, duration, cid="v1")
    return doc([[v]], [[clip(rel, 0, duration, cid="a1")]] if audio else [], **kw)


def titled(rel, duration, audio=True, text="NearEdit title", **kw):
    """The same file under a title for its whole length: the canvas path."""
    v = clip(rel, 0, duration, cid="v1")
    return doc([[title(text, 0, duration)], [v]], [[clip(rel, 0, duration, cid="a1")]] if audio else [], **kw)
