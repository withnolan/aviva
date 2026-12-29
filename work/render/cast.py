"""s09, the six reviewers: paper sculptures, their light baked on, so that the page can turn them (docs/js/paper/reviews.js).
cast.py <out dir> [--preview=1 --w=1500] a picture of all six in a row | [--only=0,1,…] [--tile=1024 --spp=192] [--tmp= --font= --hand=]
Writes per figure <i>-lit.npy, <i>-dim.npy (the light it stands in with its own lamp on, and off) and <i>.npz (points, atlas places, triangles);
--pack=1 turns those into cast.bin, cast-lit.png and cast-dim.png. Figure space, metres: the origin on the floor, x right, y up, z toward the visitor."""
import sys, os; sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from common import *
import bmesh
from mathutils.bvhtree import BVHTree
import numpy as np
from PIL import Image, ImageDraw, ImageFont, ImageFilter
OUT = sys.argv[1]; os.makedirs(OUT, exist_ok=True); TMP = arg('tmp', '/tmp/aviva-render'); os.makedirs(TMP, exist_ok=True); FONT, HAND = arg('font', ''), arg('hand', ''); N = 6; T = arg('tile', 1024)
if arg('pack', 0):      # no Blender needed: the finished pieces into three files
    import struct
    head, body = [], b''
    for i in range(N): z = np.load(f'{OUT}/{i}.npz'); v, u, t = z['v'], z['u'], z['t']; u = np.stack([(u[:, 0] + i % 3) / 3, (u[:, 1] + 1 - i // 3) / 2], 1); head += [len(v), t.size]; body += np.round(v * 20000).astype('<i2').tobytes() + np.round(u.clip(0, 1) * 65535).astype('<u2').tobytes() + t.astype('<u2').tobytes()
    open(OUT + '/cast.bin', 'wb').write(struct.pack('<12I', *head) + body); print('cast.bin', len(body) // 1024, 'KB', head)
    for k in ('lit', 'dim'):
        im = Image.new('RGB', (3 * T, 2 * T))
        for i in range(N):
            a = np.load(f'{OUT}/{i}-{k}.npy').astype(np.float32)[..., :3] * arg('ev', 1.0); a = np.where(a < 0.72, a, 0.72 + 0.28 * (1 - np.exp(-(a - 0.72) / 0.28))); a = np.where(a <= 0.0031308, 12.92 * a, 1.055 * np.maximum(a, 1e-6) ** (1 / 2.4) - 0.055)
            im.paste(Image.fromarray((a.clip(0, 1)[::-1] * 255 + 0.5).astype(np.uint8)).filter(ImageFilter.MedianFilter(3)), (i % 3 * T, i // 3 * T))
        im.resize((im.width * 3 // 4, im.height * 3 // 4), Image.LANCZOS).save(f'{OUT}/cast-{k}.png')      # baked large, kept smaller: edges stay clean, and the graphics card has less to hold
    sys.exit()
s = reset(); rnd = np.random.default_rng(9); parts = []
# ------------------------------------------------------------------ card and paper
def card(name, hexc, trans=0.0, rough=0.9, img=None, img_bg=None):
    m = Mat(name); co = m.n('ShaderNodeTexCoord'); n = m.n('ShaderNodeTexNoise', Vector=(co, 'Object'), Scale=900.0, Detail=4.0, Roughness=0.7); b = m.n('ShaderNodeBump', Strength=0.25, Distance=0.0004, Height=(n, 0))
    if img is not None: im = bpy.data.images.load(img); it = m.n('ShaderNodeTexImage', {'image': im}, Vector=(m.n('ShaderNodeUVMap', {'uv_map': 'img'}), 0)); c = (it, 0)
    else: c = srgb(hexc)
    d = m.n('ShaderNodeBsdfDiffuse', Color=c, Roughness=0.5, Normal=(b, 0)); t = m.n('ShaderNodeBsdfTranslucent', Color=c); x = m.n('ShaderNodeMixShader', _0=trans); m.t.links.new(d.outputs[0], x.inputs[1]); m.t.links.new(t.outputs[0], x.inputs[2]); return m.surface(x)
CREAM, WHITE, INK, LILAC, LEMON, DARK, PINK, GINGER, BROWN, WOOD, STEEL = card('cream', '#efe7d6'), card('white', '#f6f3ea', 0.12), card('ink', '#2f2ba6'), card('lilac', '#a6a5cf'), card('lemon', '#e3d23c'), card('dark', '#1b1a26'), card('pink', '#e79a92'), card('ginger', '#e0a260'), card('brown', '#b06a34'), card('wood', '#ecd2a4'), card('steel', '#b9bcc6')
f_ = lambda z, p=None: ImageFont.truetype(p or FONT, z) if (p or FONT) else ImageFont.load_default()
def printed(name, w, h, draw, bg='#f6f3ea', trans=0.06): im = Image.new('RGB', (w, h), bg); draw(ImageDraw.Draw(im), im); im.save(f'{TMP}/cast-{name}.png'); return card(name, '#ffffff', trans, img=f'{TMP}/cast-{name}.png')
# ------------------------------------------------------------------ shapes
def add(name, vs, fs, mat, uv=None, bevel=0.0, flat=True, angle=40):
    o = mesh(name, [V(*v) for v in vs], fs, mat); bm = bmesh.new(); bm.from_mesh(o.data); bmesh.ops.recalc_face_normals(bm, faces=bm.faces) if bevel or uv is None else None; bm.to_mesh(o.data); bm.free()
    l = o.data.uv_layers.new(name='img')
    if uv:
        for q in o.data.polygons:
            for li in q.loop_indices: l.data[li].uv = uv[o.data.loops[li].vertex_index]
    if bevel: b = o.modifiers.new('b', 'BEVEL'); b.width = bevel; b.segments = 1; b.limit_method = 'ANGLE'; b.angle_limit = math.radians(angle)
    for q in o.data.polygons: q.use_smooth = not flat
    parts.append(o); return o
def bx(x0, x1, y0, y1, z0, z1, mat, bevel=0.0008, tilt=0.0): j = lambda: rnd.normal(0, 0.00025); vs = [(x + j(), y + j(), z + j()) for z in (z0, z1) for y in (y0, y1) for x in (x0, x1)]; return add('box', vs, [(0, 2, 3, 1), (4, 5, 7, 6), (0, 1, 5, 4), (2, 6, 7, 3), (0, 4, 6, 2), (1, 3, 7, 5)], mat, bevel=bevel)
def prism(pts, x0, x1, mat, bevel=0.0008): n = len(pts); return add('prism', [(x, y, z) for x in (x0, x1) for z, y in pts], [tuple(range(n)), tuple(range(2 * n - 1, n - 1, -1))] + [(i, (i + 1) % n, n + (i + 1) % n, n + i) for i in range(n)], mat, bevel=bevel)      # a side view (z, y)
def skin(fn, nu, nv, mat, flat=False, front=True):      # a curved piece of paper; fn(u, v) -> point; its picture lies on it as (u, v)
    P = [fn(i / nu, j / nv) for j in range(nv + 1) for i in range(nu + 1)]; F = [(j * (nu + 1) + i, j * (nu + 1) + i + 1, (j + 1) * (nu + 1) + i + 1, (j + 1) * (nu + 1) + i) for j in range(nv) for i in range(nu)]
    if front: F = [f if np.cross(np.subtract(P[f[1]], P[f[0]]), np.subtract(P[f[3]], P[f[0]]))[2] >= 0 else f[::-1] for f in F]      # seen from the front
    return add('skin', P, F, mat, [(i / nu, j / nv) for j in range(nv + 1) for i in range(nu + 1)], flat=flat)
def loft(rings, n, mat, flat=True, turn=0.0):      # (y, rx, rz, cx, cz) from the floor up
    P = [(cx + rx * math.sin(a), y, cz + rz * math.cos(a)) for y, rx, rz, cx, cz in rings for a in (2 * math.pi * k / n + turn for k in range(n))]; m = len(rings)
    return add('loft', P, [(i * n + k, i * n + (k + 1) % n, (i + 1) * n + (k + 1) % n, (i + 1) * n + k) for i in range(m - 1) for k in range(n)] + [tuple(range(n))[::-1], tuple(range((m - 1) * n, m * n))], mat, flat=flat)
def tube(path, r, mat, n=8, flat=True):
    P = [np.array(p, float) for p in path]; m = len(P); vs = []; up = np.array((0.0, 1.0, 0.0))
    for i in range(m):
        t = P[min(i + 1, m - 1)] - P[max(i - 1, 0)]; t /= np.linalg.norm(t); a = np.cross(up, t); a = a / np.linalg.norm(a) if np.linalg.norm(a) > 0.05 else np.array((1.0, 0, 0)); b = np.cross(t, a); k = r(i / (m - 1)) if callable(r) else r
        vs += [tuple(P[i] + k * (math.cos(q) * a + math.sin(q) * b)) for q in (2 * math.pi * j / n for j in range(n))]
    return add('tube', vs, [(i * n + j, i * n + (j + 1) % n, (i + 1) * n + (j + 1) % n, (i + 1) * n + j) for i in range(m - 1) for j in range(n)] + [tuple(range(n))[::-1], tuple(range((m - 1) * n, m * n))], mat, flat=flat)
def ball(at, r, seed, mat=None):      # crumpled paper
    bm = bmesh.new(); bmesh.ops.create_icosphere(bm, subdivisions=3, radius=1.0); q = np.random.default_rng(seed); K = [(lambda d: d / np.linalg.norm(d))(q.normal(size=3)) for _ in range(26)]; A = q.uniform(0.80, 1.0, 26)
    vs = [];
    for v in bm.verts: d = np.array(v.co); k = min(a / max(0.15, float(d @ n)) for n, a in zip(K, A)); k = min(k, 1.06) + q.normal(0, 0.012); vs.append((at[0] + d[0] * k * r, at[1] + d[2] * k * r * 0.94, at[2] - d[1] * k * r))
    fs = [tuple(v.index for v in f.verts) for f in bm.faces]; bm.free(); return add('ball', vs, fs, mat or WHITE)
arc = lambda cx, cy, r, a0, a1, n=9: [(cx + r * math.cos(math.radians(a0 + (a1 - a0) * i / n)), cy + r * math.sin(math.radians(a0 + (a1 - a0) * i / n))) for i in range(n + 1)]

# ------------------------------------------------------------------ the cast
def printer():
    X, D = 0.106, 0.082; bx(-X, X, 0.012, 0.196, -D, D, CREAM, 0.0012)
    for x in (-0.085, 0.085):
        for z in (-0.06, 0.066): bx(x - 0.014, x + 0.014, 0.0, 0.012, z - 0.010, z + 0.010, DARK)
    for y0, y1 in ((0.020, 0.071), (0.077, 0.128)): bx(-X + 0.007, X - 0.007, y0, y1, D, D + 0.005, WHITE); bx(-0.030, 0.030, y1 - 0.0175, y1 - 0.0085, D + 0.004, D + 0.0056, INK, 0.0003); prism([(D + 0.004, y1 - 0.0085), (D + 0.013, y1 - 0.0125), (D + 0.012, y1 - 0.0138), (D + 0.004, y1 - 0.0100)], -0.030, 0.030, LILAC, 0.0)
    bx(-X + 0.007, 0.034, 0.136, 0.1885, D, D + 0.002, DARK, 0.0003)                                   # the way out, and what is on its way
    skin(lambda u, v: (-0.082 + 0.098 * u, 0.1665 + 0.0080 * math.sin(v * 1.9) - 0.030 * v * v + 0.0015 * math.sin(6 * u), D - 0.02 + 0.092 * v), 10, 14, WHITE, front=False)
    prism([(D, 0.1300), (D + 0.030, 0.1380), (D + 0.030, 0.1408), (D, 0.1345)], -X + 0.010, 0.032, LILAC)
    prism([(D - 0.002, 0.136), (D + 0.012, 0.136), (D + 0.005, 0.1885), (D - 0.002, 0.1885)], 0.041, X - 0.006, INK); a = math.atan2(0.007, 0.0525); on = lambda y: D + 0.012 - (y - 0.136) * 0.1333
    bx(0.049, 0.091, 0.164, 0.182, on(0.173) - 0.001, on(0.173) + 0.0022, LEMON, 0.0004)
    for i, m_ in enumerate((WHITE, WHITE, PINK)): bx(0.050 + i * 0.0145, 0.061 + i * 0.0145, 0.144, 0.154, on(0.149) - 0.001, on(0.149) + 0.003, m_, 0.0006)
    bx(-X - 0.004, X + 0.004, 0.1975, 0.2155, -D - 0.004, D + 0.006, INK, 0.0016); bx(-X + 0.012, X - 0.012, 0.2155, 0.2215, -D + 0.012, D - 0.010, LILAC, 0.001)
    prism([(-0.052, 0.2215), (-0.044, 0.2215), (-0.066, 0.262), (-0.073, 0.262)], -0.074, 0.074, CREAM)       # the feeder, with one sheet waiting
    skin(lambda u, v: (-0.062 + 0.124 * u, 0.222 + 0.098 * v, -0.040 - 0.030 * v - 0.020 * v * v), 8, 10, WHITE)
def biscuit():
    G, B_, n = GINGER, BROWN, 12; body = [(0.0, 0.080, 0.074, 0, -0.012), (0.020, 0.090, 0.084, 0, -0.012), (0.060, 0.084, 0.080, 0, -0.014), (0.105, 0.064, 0.064, 0, -0.010), (0.145, 0.045, 0.048, 0, -0.002), (0.172, 0.036, 0.038, 0, 0.004)]; loft(body, n, G, turn=math.pi / n)
    def on(a, y, up=0.0016):                             # a place on the coat: degrees from the front, height
        i = max(k for k in range(len(body) - 1) if body[k][0] <= y); p, q = body[i], body[i + 1]; t = (y - p[0]) / (q[0] - p[0]); rx, rz, cz = (p[k] + (q[k] - p[k]) * t for k in (1, 2, 4)); w = math.radians(a); k = math.cos(math.pi / n) / math.cos((w % (2 * math.pi / n)) - math.pi / n); return ((rx * k + up) * math.sin(w), y, cz + (rz * k + up) * math.cos(w))
    skin(lambda u, v: on(-38 + 76 * u + (10 * math.sin(v * 24)) * (u - 0.5) * 0.6, 0.030 + 0.122 * v), 10, 12, WHITE, flat=True)
    for sd in (-1, 1):
        for y in (0.052, 0.084, 0.114): skin(lambda u, v: on(sd * (48 + 62 * u), y + (0.0085 * (1 - u) ** 0.6) * (v - 0.5) * 2 + 0.010 * u, 0.0014), 8, 1, B_, flat=True)
        loft([(0.0, 0.022, 0.030, sd * 0.030, 0.062), (0.010, 0.0235, 0.032, sd * 0.030, 0.062), (0.021, 0.018, 0.024, sd * 0.030, 0.058), (0.027, 0.008, 0.012, sd * 0.030, 0.052)], 9, WHITE)
        for k in (-1, 1): bx(sd * 0.030 + k * 0.0055 - 0.0006, sd * 0.030 + k * 0.0055 + 0.0006, 0.006, 0.0165, 0.088, 0.0935, B_, 0.0)
    H = (0, 0.215, 0.014); head = [(-0.050, 0.026, 0.024), (-0.040, 0.048, 0.044), (-0.016, 0.0635, 0.054), (0.012, 0.0615, 0.050), (0.034, 0.046, 0.038), (0.046, 0.024, 0.020)]; loft([(H[1] + y, rx, rz, 0, H[2]) for y, rx, rz in head], 12, G, turn=math.pi / 12)
    for sd in (-1, 1):
        A, B, C_, D_, E = (sd * 0.056, 0.236, 0.022), (sd * 0.018, 0.258, 0.022), (sd * 0.016, 0.254, -0.006), (sd * 0.054, 0.232, -0.006), (sd * 0.053, 0.302, 0.006)
        add('ear', [A, B, C_, D_, E], [(0, 1, 4), (1, 2, 4), (2, 3, 4), (3, 0, 4), (0, 3, 2, 1)], G); add('ear', [tuple(0.72 * a + 0.28 * e + d for a, e, d in zip(P, (sd * 0.043, 0.262, 0.018), (0, 0, 0.0016))) for P in (A, B, E)], [(0, 1, 2) if sd < 0 else (0, 2, 1)], PINK, uv=[(0, 0)] * 3)
        tube([(x, y, 0.0685 - 0.10 * abs(x - sd * 0.026)) for x, y in arc(sd * 0.026, 0.2285, 0.0125, 200, 340)], 0.0016, DARK, 6)                       # asleep, or judging
        for k in range(3): tube([(sd * 0.018, 0.2035 - 0.0035 * k, 0.076), (sd * 0.045, 0.207 - 0.0065 * k, 0.074), (sd * 0.076, 0.212 - 0.011 * k, 0.064)], lambda t: 0.0008 * (1.2 - t), WHITE, 5)
    loft([(0.1865, 0.013, 0.010, 0, 0.064), (0.1935, 0.0225, 0.0150, 0, 0.0655), (0.2045, 0.0225, 0.0150, 0, 0.0655), (0.2115, 0.0125, 0.0090, 0, 0.063)], 10, WHITE)
    add('nose', [(-0.0062, 0.2135, 0.0795), (0.0062, 0.2135, 0.0795), (0, 0.2055, 0.0815), (0, 0.2125, 0.0745)], [(0, 2, 1), (0, 1, 3), (1, 2, 3), (2, 0, 3)], PINK)
    for x, y0, w in ((0, 0.243, 0.0042), (-0.0125, 0.241, 0.0036), (0.0125, 0.241, 0.0036)): skin(lambda u, v: (x + (u - 0.5) * 2 * w * (1 - 0.75 * v), y0 + 0.020 * v, 0.0635 - 0.0168 * v - 0.4 * abs(x) * 0.6 + 0.0008), 1, 4, B_, flat=True)
    tail = lambda t: (0.070 + 0.050 * math.sin(math.pi * t * 0.92) - 0.030 * t, 0.0150 + 0.002 * t, -0.055 + 0.158 * t - 0.012 * math.sin(math.pi * t)); r_ = lambda t: 0.0150 * (1 - 0.35 * t) * (1.0 if t < 0.94 else 0.6)
    tube([tail(i / 14) for i in range(15)], r_, G, 8)
    for a, b in ((0.30, 0.39), (0.50, 0.59), (0.70, 0.79)): tube([tail(a + (b - a) * i / 2) for i in range(3)], lambda t, a=a, b=b: r_(a + (b - a) * t) + 0.0010, B_, 8)
def novelist():
    def page(d, im):
        w, h = im.size; d.text((w / 2, h * 0.150), 'CHAPTER ONE', font=f_(58), fill='#2a2838', anchor='mm'); r = 105; cx, cy = w * 0.70, h * 0.80
        ring = Image.new('L', im.size); q = ImageDraw.Draw(ring); q.ellipse((cx - r, cy - r, cx + r, cy + r), outline=150, width=9); q.arc((cx - r + 6, cy - r + 4, cx + r + 6, cy + r + 4), 20, 200, fill=90, width=5); im.paste('#9a6a3a', mask=ring.filter(ImageFilter.GaussianBlur(1.6)))
    pg = printed('page', 760, 1000, page); W2, H, D = 0.098, 0.262, 0.030; a = 0.10; lean = lambda x, y, z: (x, 0.004 + y * math.cos(a) + z * math.sin(a), z * math.cos(a) - y * math.sin(a) + 0.012)
    for k in range(26):
        z0, z1 = -D + 2 * D * k / 26, -D + 2 * D * (k + 0.72) / 26; e = rnd.normal(0, 0.0011, 3); vs = [lean(x + e[0], y + (e[1] if y > 0.1 else 0) + 0.0002, z) for z in (z0, z1) for y in (0, H) for x in (-W2, W2)]; add('leaf', vs, [(0, 2, 3, 1), (4, 5, 7, 6), (0, 1, 5, 4), (2, 6, 7, 3), (0, 4, 6, 2), (1, 3, 7, 5)], WHITE)
    skin(lambda u, v: lean(-W2 + 2 * W2 * u, H * v, D + 0.0008 + 0.010 * max(0.0, u - 0.72) * max(0.0, 0.30 - v) * 14), 16, 16, pg)
    cp = ((-D - 0.004, H - 0.022), (D + 0.0045, H - 0.022), (D + 0.0045, H + 0.002), (0.008, H + 0.017), (-0.008, H + 0.017), (-D - 0.004, H + 0.002)); add('clip', [lean(x, y, z) for x in (-0.033, 0.033) for z, y in cp], [tuple(range(6)), tuple(range(11, 5, -1))] + [(i, (i + 1) % 6, 6 + (i + 1) % 6, 6 + i) for i in range(6)], INK, bevel=0.0010)
    tube([lean(x, y, 0.004) for x, y in [(-0.020, H + 0.014), (-0.013, H + 0.034)] + arc(0, H + 0.036, 0.013, 180, 0, 6) + [(0.013, H + 0.034), (0.020, H + 0.014)]], 0.0016, STEEL, 6)
    for sd in (-1, 1):                                   # its glasses make it a face
        ring = [lean(x, y, D + 0.0065) for x, y in arc(sd * 0.0405, 0.158, 0.0315, 0, 360, 26)]; tube(ring, 0.0030, INK, 7); tube([lean(sd * 0.0718, 0.163, D + 0.0060), lean(sd * (W2 + 0.0035), 0.166, D + 0.001), lean(sd * (W2 + 0.0035), 0.166, -D * 0.6)], 0.0022, INK, 6)
        tube([lean(x, y, D + 0.0042) for x, y in arc(sd * 0.0405, 0.176, 0.026, 62 if sd < 0 else 58, 122 if sd < 0 else 118, 6)], 0.0019, DARK, 6); tube([lean(sd * 0.0405 - 0.003, 0.151, D), lean(sd * 0.0405 - 0.003, 0.151, D + 0.0022)], 0.0042, DARK, 12)
    tube([lean(x, y, D + 0.0065) for x, y in arc(0, 0.160, 0.0098, 158, 22, 5)], 0.0026, INK, 6); tube([lean(-0.017, 0.092, D + 0.0024), lean(0.0, 0.0905, D + 0.0024), lean(0.017, 0.0925, D + 0.0024)], 0.0015, DARK, 6)
    p0, p1 = np.array(lean(W2 + 0.0075, 0.190, 0.012)), np.array(lean(W2 + 0.0085, 0.292, -0.020)); tube([p0, p0 + 0.78 * (p1 - p0)], 0.0046, LEMON, 6); tube([p0 + 0.78 * (p1 - p0), p1], lambda t: 0.0046 * (1 - 0.92 * t), WOOD, 6)      # a pencil behind the ear
    ball((-0.118, 0.022, 0.062), 0.024, 3); ball((0.108, 0.026, 0.078), 0.028, 4); ball((0.066, 0.016, 0.112), 0.018, 5)
def shredder():
    acc = printed('acc', 512, 130, lambda d, im: (d.rectangle((8, 8, 503, 121), outline='#2f2ba6', width=5), d.text((256, 67), 'ACCOUNTS', font=f_(66), fill='#2f2ba6', anchor='mm')))
    X, D, Y = 0.084, 0.062, 0.196; k = 0.90
    for x0, x1, y0, y1 in ((-X, -0.058, 0.014, Y), (0.058, X, 0.014, Y), (-0.058, 0.058, 0.014, 0.034), (-0.058, 0.058, 0.166, Y)): bx(x0, x1, y0, y1, D - 0.008, D, LILAC, 0.0006)      # the front, a window in it
    bx(-X, X, 0.014, Y, -D, -D + 0.006, INK); bx(-X, -X + 0.006, 0.014, Y, -D, D - 0.008, LILAC); bx(X - 0.006, X, 0.014, Y, -D, D - 0.008, LILAC); bx(-X, X, 0.008, 0.016, -D, D, LILAC); bx(-X + 0.007, X - 0.007, 0.017, Y, -D + 0.0062, -D + 0.012, DARK, 0.0)
    for sd in (-1, 1): bx(sd * 0.064 - 0.010, sd * 0.064 + 0.010, 0.0, 0.012, D - 0.030, D - 0.004, DARK, 0.002)
    q = np.random.default_rng(2)
    for i in range(30):                                  # what it has read
        x, z, h, w, ph = -0.054 + 0.108 * (i + 0.5) / 30 + q.normal(0, 0.0012), q.uniform(-0.01, D - 0.013), q.uniform(0.050, 0.118), 0.0020, q.uniform(0, 6); skin(lambda u, v: (x + (u - 0.5) * 2 * w * math.cos(1.2 * math.sin(v * 5 + ph)) + 0.0025 * math.sin(v * 7 + ph), 0.018 + h * v, z + 0.0028 * math.sin(v * 9 + ph) + (u - 0.5) * 2 * w * math.sin(1.2 * math.sin(v * 5 + ph))), 1, 9, WHITE, flat=True)
    bx(-X - 0.010, X + 0.010, Y + 0.001, Y + 0.052, -D - 0.008, D + 0.010, INK, 0.0030); bx(-0.066, 0.066, Y + 0.0505, Y + 0.0532, -0.006, 0.006, DARK, 0.0)
    zf = D + 0.0102; skin(lambda u, v: (0.012 + 0.066 * u, Y + 0.016 + 0.0168 * v, zf + 0.0006), 1, 1, acc); tube([(-0.070, Y + 0.026, zf - 0.002), (-0.070, Y + 0.026, zf + 0.0036)], 0.0085, LEMON, 14); tube([(-0.046, Y + 0.026, zf - 0.002), (-0.046, Y + 0.026, zf + 0.002)], 0.0045, PINK, 12)
    memo = printed('memo', 600, 560, lambda d, im: [d.rectangle((60, 70 + 46 * i, 60 + w, 80 + 46 * i), fill='#8d8bb0') for i, w in enumerate((250, 470, 440, 480, 380, 460, 300, 470, 210))], trans=0.15)
    skin(lambda u, v: (-0.056 + 0.112 * u, Y + 0.050 + 0.108 * v, 0.0 - 0.018 * v * v + 0.004 * math.sin(u * 3.1) * v), 8, 10, memo)
    for i in range(16):                                  # and some of it has got out
        a, x, z, L = q.uniform(0, 6.28), q.uniform(-0.085, 0.085), D + q.uniform(0.020, 0.062), q.uniform(0.022, 0.042); skin(lambda u, v: (x + (v - 0.5) * L * math.cos(a) - (u - 0.5) * 0.004 * math.sin(a), 0.0016 + 0.010 * abs(math.sin(v * 6.5 + a)), z + (v - 0.5) * L * math.sin(a) + (u - 0.5) * 0.004 * math.cos(a)), 1, 10, WHITE, flat=True, front=False)
def pencil_():
    name = printed('hb', 96, 900, lambda d, im: None, bg='#e3d23c', trans=0.0); im = Image.new('RGB', (900, 128), '#e3d23c'); ImageDraw.Draw(im).text((450, 64), 'AVIVA  HB  2.0', font=f_(84), fill='#2f2ba6', anchor='mm', stroke_width=1, stroke_fill='#2f2ba6'); im.rotate(90, expand=True).save(f'{TMP}/cast-hb2.png'); name = card('hb2', '#ffffff', img=f'{TMP}/cast-hb2.png')
    R, t = 0.037, math.pi / 6; loft([(0.0, 0.028, 0.028, 0, 0), (0.004, 0.0315, 0.0315, 0, 0), (0.026, 0.0315, 0.0315, 0, 0)], 18, PINK, False)
    loft([(0.024, 0.034, 0.034, 0, 0), (0.030, 0.0355, 0.0355, 0, 0), (0.036, 0.034, 0.034, 0, 0), (0.042, 0.0355, 0.0355, 0, 0), (0.048, 0.034, 0.034, 0, 0), (0.054, 0.0355, 0.0355, 0, 0), (0.060, 0.0345, 0.0345, 0, 0)], 24, STEEL)
    c = math.cos(math.pi / 6); hexr = lambda a, r: r * c / math.cos(((a + math.pi / 6) % (math.pi / 3)) - math.pi / 6)                                   # six flat sides, one to the front
    top = lambda a: 0.318 - 0.017 * abs(math.cos(3 * a)) ** 1.5                                                                    # the paint ends in scallops
    n = 48; ang = [2 * math.pi * k / n for k in range(n)]; P = [(hexr(a, R) * math.sin(a), 0.058, hexr(a, R) * math.cos(a)) for a in ang] + [(hexr(a, R) * math.sin(a), top(a), hexr(a, R) * math.cos(a)) for a in ang]
    sides = add('shaft', P, [(k, (k + 1) % n, n + (k + 1) % n, n + k) for k in range(n)], LEMON); tipR = lambda y: max(0.0, (0.432 - y) / (0.432 - 0.300)) * R * 0.98
    add('cone', [(min(hexr(a, R), tipR(top(a) - 0.004) * 1.01) * math.sin(a), top(a) - 0.0015, min(hexr(a, R), tipR(top(a) - 0.004) * 1.01) * math.cos(a)) for a in ang] + [(tipR(0.402) * math.sin(a), 0.402, tipR(0.402) * math.cos(a)) for a in ang], [(k, (k + 1) % n, n + (k + 1) % n, n + k) for k in range(n)], WOOD)
    loft([(0.401, tipR(0.401) * 1.01, tipR(0.401) * 1.01, 0, 0), (0.429, 0.0014, 0.0014, 0, 0)], 24, DARK, False)
    w = R * math.tan(math.pi / 6) * c * 0.80; skin(lambda u, v: (-w + 2 * w * u, 0.075 + 0.205 * v, R * c + 0.0007), 1, 1, name)
    for (cx, cz, r0, a0, tw) in ((-0.062, 0.050, 0.020, 0.5, 1), (0.058, 0.066, 0.016, 2.2, -1)):                       # shavings
        fn = lambda u, v: (lambda a, r: (cx + r * math.cos(a), 0.002 + 0.017 * u + 0.006 * v, cz + r * math.sin(a) * 0.9))(a0 + tw * 7.4 * v, r0 * (0.35 + 0.65 * v) + 0.010 * u); skin(fn, 3, 34, WOOD, front=False); skin(lambda u, v: tuple(np.array(fn(1.0 + 0.16 * u * (0.6 + 0.4 * abs(math.sin(v * 24))), v))), 1, 34, LEMON, front=False)
def bin_():
    lab = printed('lab', 400, 180, lambda d, im: (d.rectangle((10, 10, 389, 169), outline='#2f2ba6', width=6), d.text((200, 92), 'PAPER', font=f_(98), fill='#2f2ba6', anchor='mm')), bg='#e3d23c', trans=0.0)
    H, r = 0.196, lambda y: 0.062 + 0.026 * y / 0.196; ns, seg = 20, 18
    for d in (-1, 1):                                    # woven from forty strips
        for k in range(ns):
            a0 = 2 * math.pi * k / ns
            def fn(u, v, a0=a0, d=d): y = 0.008 + (H - 0.012) * v; a = a0 + d * (1.35 * v) + (u - 0.5) * 0.205; e = 0.0016 * d * math.cos((a0 + d * 1.35 * v) * ns * 0.5 * 2 - 0) if False else 0.0014 * d * (1 if (int(v * seg + 0.001) + k) % 2 else -1); return ((r(y) + e) * math.sin(a), y, (r(y) + e) * math.cos(a))
            skin(fn, 1, seg, LILAC if d > 0 else CREAM, flat=True)
    for y0, y1, m_ in ((0.0, 0.016, INK), (H - 0.012, H + 0.006, INK)): skin(lambda u, v: ((r(y0) + 0.0042) * math.sin(6.2832 * u), y0 + (y1 - y0) * v, (r(y0) + 0.0042) * math.cos(6.2832 * u)), 36, 1, m_)
    loft([(0.002, 0.058, 0.058, 0, 0), (0.004, 0.058, 0.058, 0, 0)], 24, INK); skin(lambda u, v: ((r(0.115) + 0.0085) * math.sin(-0.42 + 0.84 * u), 0.092 + 0.040 * v, (r(0.115) + 0.0085) * math.cos(-0.42 + 0.84 * u)), 10, 1, lab)
    for i, (x, y, z, q) in enumerate(((-0.036, 0.196, 0.018, 0.038), (0.036, 0.192, 0.022, 0.036), (0.004, 0.226, 0.010, 0.038), (-0.010, 0.186, 0.044, 0.030), (0.040, 0.222, -0.024, 0.032), (-0.046, 0.222, -0.024, 0.031), (0.004, 0.150, 0.0, 0.050))): ball((x, y, z), q, 20 + i, [WHITE, WHITE, CREAM, WHITE, WHITE, CREAM, WHITE][i])
    skin(lambda u, v: (0.030 + 0.011 * math.cos(7.6 * u) * (1 - 0.03 * u) + 0.030 * v, 0.180 + 0.142 * v, -0.018 + 0.011 * math.sin(7.6 * u) - 0.012 * v), 26, 3, WHITE, front=False); ball((0.108, 0.021, 0.052), 0.023, 40)
CAST = [printer, biscuit, novelist, shredder, pencil_, bin_]

# ------------------------------------------------------------------ the light on a stage: the house (blue, from the front and above) and the figure's own lamp
def stage(x=0.0, lamp=True):
    fl = card('floor', '#5b3320'); fo = mesh('floor', [V(x - 0.7, -0.0004, 1.2), V(x + 0.7, -0.0004, 1.2), V(x + 0.7, -0.0004, -0.6), V(x - 0.7, -0.0004, -0.6)], [(0, 1, 2, 3)], fl); fo.data.uv_layers.new(name='img')
    k = light('SPOT', V(x + 0.05, 1.55, 0.62), V(x, 0.12, 0.0), 58.0, (1.0, 0.90, 0.74), size=0.045, spot=26, blend=0.6); k.hide_render = not lamp
    b = light('AREA', V(x - 0.75, 0.9, 0.35), V(x, 0.15, 0), 3.0, (0.40, 0.46, 1.0), size=0.5); c = light('AREA', V(x + 0.8, 0.7, 0.2), V(x, 0.15, 0), 1.8, (0.52, 0.50, 1.0), size=0.5); d = light('AREA', V(x, 0.8, 1.6), V(x, 0.15, 0), 5.0, (0.86, 0.84, 1.0), size=0.9)
    world((0.30, 0.34, 0.85), 0.16); return k, [fo, k, b, c, d]
if arg('preview', 0):
    X = [-0.68, -0.40, -0.12, 0.15, 0.40, 0.65]; k_, env = stage(0.0)
    for e in env: bpy.data.objects.remove(e, do_unlink=True)
    for i, f in enumerate(CAST):
        parts.clear(); f()
        for o in parts: o.location = V(X[i], 0, 0)
        k = light('SPOT', V(X[i] + 0.05, 1.55, 0.62), V(X[i], 0.12, 0.0), 58.0, (1.0, 0.90, 0.74), size=0.045, spot=26, blend=0.6)
    fl = card('floor', '#5b3320'); mesh('floor', [V(-3, 0, 2), V(3, 0, 2), V(3, 0, -2), V(-3, 0, -2)], [(0, 1, 2, 3)], fl); light('AREA', V(0, 1.2, 2.2), V(0, 0.15, 0), 22.0, (0.7, 0.7, 1.0), size=2.0); world((0.30, 0.34, 0.85), 0.18)
    W = arg('w', 1500); camera(V(0, 0.42, 1.9), V(0, 0.16, 0), 16, 3.0); render(OUT + '/preview.png', W, W // 3, arg('spp', 32)); sys.exit()
# ------------------------------------------------------------------ baking
for i in [int(v) for v in arg('only', '0,1,2,3,4,5').split(',')]:
    for o in list(s.objects): bpy.data.objects.remove(o, do_unlink=True)
    parts.clear(); CAST[i](); bpy.ops.object.select_all(action='DESELECT')
    for o in parts: o.select_set(True)
    bpy.context.view_layer.objects.active = parts[0]; bpy.ops.object.convert(target='MESH'); bpy.ops.object.join(); fig = bpy.context.view_layer.objects.active; me = fig.data
    bm = bmesh.new(); bm.from_mesh(me); bmesh.ops.triangulate(bm, faces=bm.faces); bm.to_mesh(me); bm.free()
    me.uv_layers.new(name='bake'); me.uv_layers.active = me.uv_layers['bake']; me.uv_layers['bake'].active_render = True
    # what a visitor can never see, from anywhere in front, gets no room in the picture
    tree = BVHTree.FromPolygons([v.co for v in me.vertices], [tuple(p.vertices) for p in me.polygons]); eyes = [V(math.sin(math.radians(a)) * math.cos(math.radians(b)), math.sin(math.radians(b)), math.cos(math.radians(a)) * math.cos(math.radians(b))) for a in (-48, -24, 0, 24, 48) for b in (3, 20)]
    def shown(p): c = p.center; at = [c] + [c.lerp(me.vertices[k].co, 0.85) for k in p.vertices]; return any(p.normal.dot(e) > 0.02 and tree.ray_cast(q + p.normal * 2e-4 + e * 2e-4, e)[0] is None for e in eyes for q in at)
    seen = np.array([shown(p) for p in me.polygons])
    s.tool_settings.mesh_select_mode = (False, False, True); bpy.ops.object.mode_set(mode='EDIT'); bpy.ops.mesh.select_all(action='DESELECT'); bm = bmesh.from_edit_mesh(me); bm.faces.ensure_lookup_table()
    for f in bm.faces: f.select_set(bool(seen[f.index]))
    bmesh.update_edit_mesh(me); bpy.ops.uv.smart_project(angle_limit=math.radians(58), island_margin=0.0025, area_weight=0.0, correct_aspect=True, scale_to_bounds=False); bpy.ops.object.mode_set(mode='OBJECT')
    for q in me.polygons:
        if not seen[q.index]:
            for li in q.loop_indices: me.uv_layers['bake'].data[li].uv = (-5, -5)      # off the picture: they would be drawn over the others
    img = bpy.data.images.new('bake', T, T, float_buffer=True, alpha=False)
    for m in me.materials: nd = m.node_tree.nodes.new('ShaderNodeTexImage'); nd.image = img; m.node_tree.nodes.active = nd; nd.select = True
    key, env = stage(); s.cycles.samples = arg('spp', 192); s.cycles.max_bounces = 5; s.cycles.diffuse_bounces = 4; s.cycles.use_denoising = False; s.cycles.sample_clamp_indirect = 4; s.render.threads_mode = 'AUTO'
    for name, on in (('lit', True), ('dim', False)):
        key.hide_render = not on; s.cycles.samples = arg('spp', 192) if on else arg('spp', 192) // 2; bpy.ops.object.bake(type='COMBINED', margin=5, use_clear=True); a = np.empty(T * T * 4, np.float32); img.pixels.foreach_get(a); np.save(f'{OUT}/{i}-{name}.npy', a.reshape(T, T, 4).astype(np.float16))
    uv = me.uv_layers['bake'].data; key_ = {}; v, u, t = [], [], []
    for p in me.polygons:
        if not seen[p.index]: continue
        for li in p.loop_indices:
            c = me.vertices[me.loops[li].vertex_index].co; k = (round(c.x, 5), round(c.z, 5), round(-c.y, 5), round(uv[li].uv.x, 4), round(uv[li].uv.y, 4))
            if k not in key_: key_[k] = len(v); v.append(k[:3]); u.append((uv[li].uv.x, uv[li].uv.y))
            t.append(key_[k])
    np.savez(f'{OUT}/{i}.npz', v=np.array(v, np.float32), u=np.array(u, np.float32), t=np.array(t, np.uint32)); print('figure', i, 'points', len(v), 'triangles', len(t) // 3, 'of', len(me.polygons))
