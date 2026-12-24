"""The rays of s14's sun: rays.py <mask.png> <out.webp> <sun x> <sun y from the bottom>. How much light gets through between the trees in every
direction round the sun, as a strip of 1024 angles (counter-clockwise from the right); docs/js/wood.js fans it out and lets it shimmer."""
import sys
import numpy as np
from PIL import Image
src, out, sx, sy = sys.argv[1], sys.argv[2], float(sys.argv[3]), float(sys.argv[4]); N = 1024
a = np.asarray(Image.open(src).convert('RGB')).astype(np.float32).max(2) / 255; H, W = a.shape; th = np.arange(N) / N * 2 * np.pi; p = np.zeros(N); w = 0
for r in np.linspace(0.02, 0.34, 90) * H:            # near the sun counts most
    x, y = (sx * W + r * np.cos(th)).round().astype(int), ((1 - sy) * H - r * np.sin(th)).round().astype(int); ok = (x >= 0) & (x < W) & (y >= 0) & (y < H); k = np.exp(-r / H / 0.12); p += k * np.where(ok, a[y.clip(0, H - 1), x.clip(0, W - 1)], 0); w += k
p /= w; blur = lambda q, n: np.real(np.fft.ifft(np.fft.fft(q) * np.exp(-0.5 * (np.fft.fftfreq(N) * 2 * np.pi * n) ** 2)))
p = blur(p, 1.6); p = np.clip((p - blur(p, 60)) / p.std() * 0.30 + 0.34, 0, 1); assert 0.15 < p.mean() < 0.6 and p.std() > 0.1, 'no rays'
Image.fromarray(np.repeat((p[None, :, None] * 255).astype(np.uint8), 2, 0).repeat(3, 2)).save(out, lossless=True); print('rays', round(float(p.mean()), 3), round(float(p.std()), 3))
