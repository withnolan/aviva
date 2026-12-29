"""Turns the renders into the site's WebP pictures: plates.py <in dir> <out dir> [name=quality[/alpha quality[/bleed]] ...]. A picture with alpha gets its
colours bled outward (80 px, or `bleed`), so a texture lookup at an edge never picks up black; 0 for one whose shadows are in the alpha: those stay black; -1 leaves the colours as they are."""
import sys, os
from PIL import Image, ImageFilter
import numpy as np
src, dst = sys.argv[1:3]; os.makedirs(dst, exist_ok=True)
def bleed(im, steps=80):
    a = np.asarray(im).astype(np.float32) / 255; rgb, al = a[..., :3].copy(), a[..., 3]; known = al > 0.5
    rgb[~known] = 0
    for _ in range(steps):
        w = known.astype(np.float32); acc = np.zeros_like(rgb); n = np.zeros_like(w)
        for dy, dx in ((0, 1), (0, -1), (1, 0), (-1, 0), (1, 1), (1, -1), (-1, 1), (-1, -1)):
            acc += np.roll(rgb * w[..., None], (dy, dx), (0, 1)); n += np.roll(w, (dy, dx), (0, 1))
        new = ~known & (n > 0); rgb[new] = acc[new] / n[new][:, None]; known |= new
    return Image.fromarray((np.dstack([rgb, al]) * 255 + 0.5).astype(np.uint8), 'RGBA')
Q = dict(kv.split('=') for kv in sys.argv[3:])
for f in sorted(os.listdir(src)):
    if not f.endswith('.png'): continue
    im = Image.open(os.path.join(src, f)); n = f[:-4]
    if im.mode in ('I;16', 'I'): im = im.convert('RGB')
    out = os.path.join(dst, n + '.webp'); v = Q.get(n, Q.get('q', '82')).split('/'); q, aq, b = map(int, v + ['90', '80'][len(v) - 1:])
    if im.mode == 'RGBA' and np.asarray(im)[..., 3].min() < 250: (im if b < 0 else bleed(im, b)).save(out, quality=q, method=6, exact=True, alpha_quality=aq)
    else: im.convert('RGB').save(out, quality=q, method=6)
    print(n, im.size, os.path.getsize(out) // 1024, 'KB')
