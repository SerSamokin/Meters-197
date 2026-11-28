#!/usr/bin/env python3
"""Иконка приложения: дверь 197, акцент на номере. Чистый Python (zlib+struct)."""
import zlib, struct, pathlib

OUT = pathlib.Path(__file__).parent / 'dist'
OUT.mkdir(exist_ok=True)

SS = 3              # суперсэмплинг
W = H = 512
w, h = W * SS, H * SS

buf = bytearray(w * h * 3)

def put(x, y, c):
    if 0 <= x < w and 0 <= y < h:
        i = (y * w + x) * 3
        buf[i] = c[0]; buf[i + 1] = c[1]; buf[i + 2] = c[2]

def rect(x0, y0, x1, y1, c):
    x0, y0, x1, y1 = max(0, int(x0)), max(0, int(y0)), min(w, int(x1)), min(h, int(y1))
    for y in range(y0, y1):
        i = (y * w + x0) * 3
        buf[i:i + (x1 - x0) * 3] = bytes(c) * (x1 - x0)

def rrect(x0, y0, x1, y1, r, c, fill=True, thick=1):
    r = int(r)
    for y in range(int(y0), int(y1)):
        for x in range(int(x0), int(x1)):
            dx = max(x0 + r - x, 0, x - (x1 - r - 1))
            dy = max(y0 + r - y, 0, y - (y1 - r - 1))
            if dx * dx + dy * dy > r * r:
                continue
            if fill:
                put(x, y, c)
            else:
                dx2 = max(x0 + r - x, 0, x - (x1 - r - 1))
                dy2 = max(y0 + r - y, 0, y - (y1 - r - 1))
                inside = (dx2 * dx2 + dy2 * dy2) <= r * r
                inner_x0, inner_y0, inner_x1, inner_y1 = x0 + thick, y0 + thick, x1 - thick, y1 - thick
                ixx = max(inner_x0 + r - x, 0, x - (inner_x1 - r - 1))
                iyy = max(inner_y0 + r - y, 0, y - (inner_y1 - r - 1))
                if inside and (ixx * ixx + iyy * iyy) <= r * r:
                    continue
                put(x, y, c)

def disc(cx, cy, r, c):
    for y in range(int(cy - r), int(cy + r) + 1):
        for x in range(int(cx - r), int(cx + r) + 1):
            if (x - cx) ** 2 + (y - cy) ** 2 <= r * r:
                put(x, y, c)

def ring(cx, cy, r_out, r_in, c):
    for y in range(int(cy - r_out), int(cy + r_out) + 1):
        for x in range(int(cx - r_out), int(cx + r_out) + 1):
            d2 = (x - cx) ** 2 + (y - cy) ** 2
            if r_in * r_in <= d2 <= r_out * r_out:
                put(x, y, c)

def line(x0, y0, x1, y1, thick, c):
    steps = int(max(abs(x1 - x0), abs(y1 - y0))) * 2 + 1
    for i in range(steps + 1):
        t = i / steps
        x = x0 + (x1 - x0) * t
        y = y0 + (y1 - y0) * t
        if thick <= 1:
            put(int(x), int(y), c)
        else:
            disc(x, y, thick / 2, c)

# ---- фон: дермантин, градиент ----
for y in range(h):
    t = y / (h - 1)
    c = (int(0x63 + (0x28 - 0x63) * t), int(0x3d + (0x14 - 0x3d) * t), int(0x22 + (0x0b - 0x22) * t))
    rect(0, y, w, y + 1, c)

# ---- ромбы капитоне ----
step = 118 * SS
dark = (0x24, 0x13, 0x09)
hi = (0x8a, 0x5a, 0x36)
for k in range(-h, w + h, step):
    line(k, 0, k + h, h, 4 * SS, dark)
    line(k, 0, k - h, h, 4 * SS, dark)
    line(k, 0, k + h, h, 1 * SS, hi)
    line(k, 0, k - h, h, 1 * SS, hi)
# пуговицы в узлах
for gy in range(0, h + step, step // 2):
    for gx in range(0, w + step, step // 2):
        pass

# ---- блик сверху ----
for y in range(0, h // 3):
    a = int(30 * (1 - y / (h / 3)))
    rect(0, y, w, y + 1, (0x63 + a, 0x3d + a, 0x22 + a))

# ---- внутренняя окантовка двери ----
rrect(48 * SS, 48 * SS, w - 48 * SS, h - 48 * SS, 40 * SS, (0x1e, 0x10, 0x08), fill=False, thick=20 * SS)
rrect(48 * SS, 48 * SS, w - 48 * SS, h - 48 * SS, 40 * SS, (0x9a, 0x67, 0x40), fill=False, thick=3 * SS)

# ---- глазок (сверху) ----
cx, cy, r = w // 2, 122 * SS, 40 * SS
disc(cx, cy, r + 5 * SS, (0, 0, 0))
ring(cx, cy, r, r - 10 * SS, (0xd9, 0xb0, 0x30))
ring(cx, cy, r - 10 * SS, r - 19 * SS, (0x8a, 0x6c, 0x14))
disc(cx, cy, r - 19 * SS, (0x0c, 0x08, 0x05))
disc(cx - 9 * SS, cy - 10 * SS, 7 * SS, (0x6b, 0x5a, 0x42))

# ---- БОЛЬШАЯ табличка: акцент ----
T0, T1 = 62 * SS, w - 62 * SS
Y0, Y1 = 206 * SS, 410 * SS
rrect(T0 + 10 * SS, Y0 + 14 * SS, T1 + 10 * SS, Y1 + 14 * SS, 18 * SS, (0, 0, 0))   # тень
rrect(T0, Y0, T1, Y1, 18 * SS, (0xf7, 0xf0, 0xdc))                                   # эмаль
rrect(T0, Y0, T1, Y1, 18 * SS, (0x5c, 0x54, 0x44), fill=False, thick=4 * SS)         # кант
rrect(T0 + 14 * SS, Y0 + 14 * SS, T1 - 14 * SS, Y1 - 14 * SS, 10 * SS, (0xc2, 0xb5, 0x99), fill=False, thick=2 * SS)
# блик эмали: мягкий, только сверху
for i in range(4):
    t = i / 3
    c = (int(0xf9 + (0xff - 0xf9) * t), int(0xf3 + (0xfd - 0xf3) * t), int(0xe2 + (0xf6 - 0xe2) * t))
    rect(T0 + 9 * SS, Y0 + 9 * SS + i * 5 * SS, T1 - 9 * SS, Y0 + 14 * SS + i * 5 * SS, c)

# ---- цифры 197: битмап 5x9, трафаретный стиль ----
GLYPHS = {
    '1': ["00100", "01100", "00100", "00100", "00100", "00100", "00100", "00100", "01110"],
    '9': ["01110", "10001", "10001", "10001", "01111", "00001", "00001", "10010", "01100"],
    '7': ["11111", "00001", "00010", "00010", "00100", "00100", "01000", "01000", "01000"],
}
txt = "197"
unit = 17 * SS
gap = 8 * SS
gw, gh = 5 * unit, 9 * unit
total_w = len(txt) * gw + (len(txt) - 1) * gap
sx = (w - total_w) // 2
sy = Y0 + (Y1 - Y0 - gh) // 2
ink = (0x1c, 0x15, 0x0d)
for i, ch in enumerate(txt):
    g = GLYPHS[ch]
    ox = sx + i * (gw + gap)
    for ry, row in enumerate(g):
        for rx, bit in enumerate(row):
            if bit == '1':
                rect(ox + rx * unit, sy + ry * unit, ox + (rx + 1) * unit, sy + (ry + 1) * unit, ink)

# ---- ручка ----
hx, hy, hr = w - 98 * SS, 452 * SS, 30 * SS
disc(hx + 5 * SS, hy + 6 * SS, hr + 4 * SS, (0, 0, 0))
ring(hx, hy, hr, hr - 9 * SS, (0xd9, 0xb0, 0x30))
ring(hx, hy, hr - 9 * SS, hr - 17 * SS, (0x8a, 0x6c, 0x14))
disc(hx, hy, hr - 17 * SS, (0x7a, 0x5d, 0x10))
disc(hx - 7 * SS, hy - 8 * SS, 5 * SS, (0xf2, 0xd9, 0x92))

# ---- даунсемплинг с маской скругления углов ----
big = memoryview(bytes(buf))
out = bytearray(W * H * 4)
R = 96  # радиус в координатах 512
for y in range(H):
    for x in range(W):
        # маска скругления
        dx = max(R - x, 0, x - (W - R - 1))
        dy = max(R - y, 0, y - (H - R - 1))
        if dx * dx + dy * dy > R * R:
            continue
        rs = gs = bs = 0
        for sy2 in range(SS):
            base = ((y * SS + sy2) * w + x * SS) * 3
            for sx2 in range(SS):
                rs += big[base + sx2 * 3]
                gs += big[base + sx2 * 3 + 1]
                bs += big[base + sx2 * 3 + 2]
        n = SS * SS
        i = (y * W + x) * 4
        out[i] = rs // n
        out[i + 1] = gs // n
        out[i + 2] = bs // n
        out[i + 3] = 255

def write_png(path, width, height, rgba, scale=None):
    if scale:
        # ближайший сосед (для уменьшения 512 -> 192/180)
        ow, oh = scale
        dst = bytearray(ow * oh * 4)
        for y in range(oh):
            sy2 = y * height // oh
            for x in range(ow):
                sx2 = x * width // ow
                si = (sy2 * width + sx2) * 4
                di = (y * ow + x) * 4
                dst[di:di + 4] = rgba[si:si + 4]
        width, height, rgba = ow, oh, dst

    raw = bytearray()
    stride = width * 4
    for y in range(height):
        raw.append(0)
        raw += rgba[y * stride:(y + 1) * stride]

    def chunk(tag, data):
        c = struct.pack('>I', len(data)) + tag + data
        return c + struct.pack('>I', zlib.crc32(tag + data) & 0xFFFFFFFF)

    png = b'\x89PNG\r\n\x1a\n'
    png += chunk(b'IHDR', struct.pack('>IIBBBBB', width, height, 8, 6, 0, 0, 0))
    png += chunk(b'IDAT', zlib.compress(bytes(raw), 9))
    png += chunk(b'IEND', b'')
    pathlib.Path(path).write_bytes(png)

write_png(OUT / 'icon-512.png', W, H, out)
write_png(OUT / 'icon-192.png', W, H, out, scale=(192, 192))
write_png(OUT / 'icon-180.png', W, H, out, scale=(180, 180))
print('иконки:', sorted(p.name for p in OUT.glob('icon-*.png')))
