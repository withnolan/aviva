"""s07, one drop of ink: when the ink reaches each point of the paper (docs/js/ink.js).
Ink runs fast along fibres and slowly between them, so the arrival times are shortest paths through a random mat of fibres, started
from the splash (the drop's blot and the droplets it threw). Saved as the difference from the plain distance to the drop, in mm:
8 bits, black = LO, white = HI.   v/bin/python -I work/render/ink_front.py out.png [preview.png]"""
import sys, math, random
import numpy as np
from PIL import Image, ImageDraw, ImageFilter
from scipy.sparse import coo_matrix
from scipy.sparse.csgraph import dijkstra

W, H, WMM, HMM, Y0, LO, HI = 1024, 576, 240.0, 135.0, -60.0, -22.0, 36.0      # the frame (mm), its lower edge; the range
mm = WMM / W
random.seed(7); rng = np.random.default_rng(7)
# the droplets the splash throws: direction (deg), distance (mm), radius (mm). The same list flies in ink.js DROPLETS
DROPLETS = [(18, 13.5, 0.85), (52, 9.2, 0.55), (83, 17.0, 0.7), (118, 11.0, 0.9), (149, 20.5, 0.5), (176, 10.4, 0.6), (207, 15.2, 0.95), (238, 9.8, 0.5), (263, 13.0, 0.75), (291, 19.0, 0.6), (322, 11.6, 1.0), (347, 23.5, 0.45)]

def noise(cells, seed):
    r = np.random.default_rng(seed); a = Image.fromarray((r.random((max(2, round(cells * H / W)) + 1, cells + 1)) * 255).astype('uint8'))
    return np.asarray(a.resize((W, H), Image.BICUBIC), dtype=np.float32) / 255 - 0.5
# how easily ink runs: a slow mat, cloudy at two scales, and fibres that carry it off
im = Image.new('L', (W * 2, H * 2), 0); d = ImageDraw.Draw(im); px = 2 / mm
for k in range(11000):
    x, y, a, L = random.uniform(0, W * 2), random.uniform(0, H * 2), random.uniform(0, math.pi), random.uniform(4, 15) * px
    bend, pts = random.gauss(0, 0.5), []
    for i in range(9):
        t = i / 8 - 0.5; pts.append((x + math.cos(a + bend * t) * L * t, y + math.sin(a + bend * t) * L * t))
    d.line(pts, fill=int(255 * random.uniform(0.2, 1.0)), width=random.choice((1, 2, 2)))
fib = np.asarray(im.resize((W, H), Image.LANCZOS), dtype=np.float32) / 255
speed = np.clip(0.55 + 0.62 * noise(8, 1) + 0.34 * noise(26, 2) + 0.16 * noise(150, 3), 0.14, None) + 2.3 * fib
# the splash: a blot with short spikes, from which the stain grows in one piece; the droplets leave spots that hardly spread
yy, xx = np.mgrid[0:H, 0:W]; X = (xx + 0.5) * mm - WMM / 2; Y = HMM + Y0 - (yy + 0.5) * mm
th, r = np.arctan2(Y, X), np.hypot(X, Y)
R = 3.3 + 0.35 * np.sin(3 * th + 1) + 0.25 * np.sin(7 * th)
for a, L, w in [(18, 2.6, 7), (52, 1.6, 9), (118, 2.3, 8), (176, 1.5, 9), (207, 2.9, 7), (263, 1.9, 9), (322, 2.4, 8), (83, 1.2, 10), (291, 1.3, 10)]:
    R = R + L * np.exp(-((np.degrees(np.angle(np.exp(1j * (th - math.radians(a)))))) / w) ** 2)
start = np.where(r < R, 0.0, np.inf); spots = np.full_like(r, np.inf)
for a, dist, rad in DROPLETS:
    cx, cy = dist * math.cos(math.radians(a)), dist * math.sin(math.radians(a)); q = np.hypot(X - cx, Y - cy)
    spots = np.minimum(spots, 0.5 + dist * 0.05 + np.clip(q - rad * 1.1 - 0.5 * fib, 0, None) * 22)
# shortest paths
idx = np.arange(W * H).reshape(H, W); I, J, C = [], [], []
for dy, dx in ((0, 1), (1, 0), (1, 1), (1, -1), (1, 2), (2, 1), (1, -2), (2, -1)):
    a = (slice(0, H - dy), slice(max(0, -dx), W - max(0, dx))); b = (slice(dy, H), slice(max(0, dx), W - max(0, -dx)))
    I.append(idx[a].ravel()); J.append(idx[b].ravel()); C.append((math.hypot(dx, dy) * mm * 2 / (speed[a] + speed[b])).ravel())
s = np.flatnonzero(np.isfinite(start)); I.append(np.full(s.size, W * H)); J.append(s); C.append(start.ravel()[s] + 1e-4)
g = coo_matrix((np.concatenate(C), (np.concatenate(I), np.concatenate(J))), shape=(W * H + 1,) * 2).tocsr()
T = dijkstra(g, directed=False, indices=W * H)[:-1].reshape(H, W)
ring = (r > 40) & (r < 55); T *= r[ring].mean() / T[ring].mean()            # a front that has run 1 mm of T stands about 1 mm out
T = np.minimum(T, spots); dev = T - r; print('dev', np.percentile(dev, [0.5, 5, 50, 95, 99.5]).round(1))
Image.fromarray(np.uint8(np.clip((dev - LO) / (HI - LO), 0, 1) * 255 + 0.5)).save(sys.argv[1])
if len(sys.argv) > 2:
    P = Image.new('L', (W * 2, H * 2))
    for i, t in enumerate((1.6, 9, 24, 48)): P.paste(Image.fromarray(np.uint8(np.clip((T - t) / 0.35 + 0.5, 0, 1) * 235 + 20)), ((i % 2) * W, (i // 2) * H))
    P.save(sys.argv[2])
