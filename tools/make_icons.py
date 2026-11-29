"""Draw the VakilVaani app icons (a gold microphone on navy) as PNGs, with no image library.

Run: python -I tools/make_icons.py   (writes public/icon-192.png, icon-512.png, icon-maskable-512.png)
The maskable icon keeps the drawing inside the central 80% safe zone so Android can crop it to any shape.
"""
import math
import struct
import zlib
from pathlib import Path

NAVY = (31, 58, 104)
GOLD = (232, 182, 72)
OUT = Path(__file__).resolve().parent.parent / "public"


def draw(size: int, scale: float) -> bytes:
    """scale: how much of the canvas the microphone drawing may use (1.0 normal, 0.72 for maskable)."""
    s = size * scale
    cx, top = size / 2, size / 2 - s * 0.36
    head_w, head_h = s * 0.26, s * 0.42  # capsule body
    arc_r, arc_t = s * 0.24, s * 0.045  # U-shaped holder
    arc_cy = top + head_h * 0.62
    stem_bot = arc_cy + arc_r + s * 0.16
    rows = []
    for y in range(size):
        row = bytearray([0])
        for x in range(size):
            px, py = x + 0.5, y + 0.5
            on = False
            # capsule: rectangle with round ends
            r = head_w / 2
            if top + r <= py <= top + head_h - r and abs(px - cx) <= r:
                on = True
            elif math.hypot(px - cx, py - (top + r)) <= r or math.hypot(px - cx, py - (top + head_h - r)) <= r:
                on = True
            # holder: lower half ring
            d = math.hypot(px - cx, py - arc_cy)
            if py >= arc_cy and abs(d - arc_r) <= arc_t:
                on = True
            # stem and base
            if arc_cy + arc_r <= py <= stem_bot and abs(px - cx) <= arc_t:
                on = True
            if abs(py - stem_bot) <= arc_t and abs(px - cx) <= s * 0.15:
                on = True
            row.extend(GOLD if on else NAVY)
        rows.append(bytes(row))
    raw = b"".join(rows)

    def chunk(kind: bytes, data: bytes) -> bytes:
        return struct.pack(">I", len(data)) + kind + data + struct.pack(">I", zlib.crc32(kind + data) & 0xFFFFFFFF)

    header = struct.pack(">IIBBBBB", size, size, 8, 2, 0, 0, 0)
    return b"\x89PNG\r\n\x1a\n" + chunk(b"IHDR", header) + chunk(b"IDAT", zlib.compress(raw, 9)) + chunk(b"IEND", b"")


if __name__ == "__main__":
    OUT.mkdir(exist_ok=True)
    (OUT / "icon-192.png").write_bytes(draw(192, 1.0))
    (OUT / "icon-512.png").write_bytes(draw(512, 1.0))
    (OUT / "icon-maskable-512.png").write_bytes(draw(512, 0.72))
    (OUT / "apple-touch-icon.png").write_bytes(draw(180, 0.9))
    print("icons written to", OUT)
