"""s11, the claim cards: nine staged photographs. cards.py <out.png> --c=1..9 [--w=1600 --h=1000 --spp=96]
Everything is built here from primitives; the pencil's stamp, the handwriting (EMS Felix) and the forms are drawn with Pillow."""
import sys, os, re; sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from common import *
import numpy as np
from PIL import Image, ImageDraw, ImageFont, ImageFilter
ROOT = os.path.abspath(os.path.join(os.path.dirname(os.path.abspath(__file__)), '..', '..')); TMP = arg('tmp', '/tmp/aviva-render'); os.makedirs(TMP, exist_ok=True)
out = sys.argv[1]; C = arg('c', 1); W = arg('w', 1600); H = arg('h', 1000); SPP = arg('spp', 96); SANS = arg('font', '')
s = reset(); random.seed(C * 7 + 1); rnd = np.random.default_rng(C)
SW, SH = 0.210, 0.297

# ---------------------------------------------------------------- drawing on paper (Pillow, 10 px per mm)
GLY = {}
for m in re.finditer(r'<glyph unicode="([^"]+)"[^>]*horiz-adv-x="([\d.]+)"(?:[^>]*? d="([^"]*)")?', open(ROOT + '/docs/assets/fonts/ems-felix.svg').read()):
    GLY[{'&amp;': '&', '&quot;': '"'}.get(m[1], m[1])] = (float(m[2]), m[3] or '')
GLY['t'] = (183, 'M 45 660 L 25 447 L 6.3 274 L -12.6 158 L -31.5 88 L -53 3 L 19 63 L 110 164 L 176 255 M -66 432 L 172 456')      # the font's own t reads as an r at this size
def write(d, text, x, y, size, width, fill, jitter=0.6):
    """one line of single-stroke handwriting; size = em in px"""
    k = size / 1000
    for ch in text:
        adv, path = GLY.get(ch, (300, '')); pts = []; raw = []
        for c, nums in re.findall(r'([MLC])([^MLC]*)', path):
            q = [float(n) for n in re.findall(r'-?[\d.]+', nums)]; q = list(zip(q[::2], q[1::2]))
            if c == 'C':
                for i in range(0, len(q), 3):
                    a, b, e = raw[-1], *q[i:i + 2]; f = q[i + 2]; raw += [tuple((1 - t) ** 3 * a[j] + 3 * (1 - t) ** 2 * t * b[j] + 3 * (1 - t) * t * t * e[j] + t ** 3 * f[j] for j in (0, 1)) for t in (0.2, 0.4, 0.6, 0.8, 1)]
                new = raw[-5 * (len(q) // 3):]
            else: raw += q; new = q
            new = [(x + a * k + rnd.normal(0, jitter), y - b * k + rnd.normal(0, jitter)) for a, b in new]
            if c == 'M' and len(pts) > 1: d.line(pts, fill=fill, width=width, joint='curve')
            pts = new if c == 'M' else pts + new
        if len(pts) > 1: d.line(pts, fill=fill, width=width, joint='curve')
        x += adv * k
    return x
def sheet_image(fn, k=10, bg=(255, 255, 255)):
    im = Image.new('RGB', (int(SW * 1000 * k), int(SH * 1000 * k)), bg); fn(ImageDraw.Draw(im), im, k); return im
def tex(im, name, color=True):
    p = f'{TMP}/{C}-{name}.png'; im.save(p); t = bpy.data.images.load(p)
    if not color: t.colorspace_settings.name = 'Non-Color'
    return t

def printed(image=None, press=None, trans=0.22, color=(0.86, 0.855, 0.84), bump=0.35, depth=0.00025):
    """paper with something on it: image multiplies the paper; press (grey, 0.5 = flat) dents it"""
    m = Mat('printed'); uv = m.n('ShaderNodeUVMap'); co = m.n('ShaderNodeTexCoord')
    tooth = m.n('ShaderNodeTexNoise', Vector=(co, 'Object'), Scale=1500.0, Detail=3.0, Roughness=0.65)
    b = m.n('ShaderNodeBump', Strength=bump, Distance=0.00022, Height=(tooth, 0))
    if press:
        pt = m.n('ShaderNodeTexImage', {'image': press, 'interpolation': 'Cubic'}, Vector=(uv, 0)); b = m.n('ShaderNodeBump', Strength=1.0, Distance=depth, Height=(pt, 0), Normal=(b, 0))
    col = m.n('ShaderNodeRGB'); col.outputs[0].default_value = (*color, 1); c = (col, 0)
    if image:
        it = m.n('ShaderNodeTexImage', {'image': image}, Vector=(uv, 0)); mx = m.n('ShaderNodeMix', {'data_type': 'RGBA', 'blend_type': 'MULTIPLY'}); mx.inputs[0].default_value = 1
        m.t.links.new(col.outputs[0], mx.inputs[6]); m.t.links.new(it.outputs[0], mx.inputs[7]); c = (mx, 2)
    d = m.n('ShaderNodeBsdfDiffuse', Color=c, Roughness=0.4, Normal=(b, 0)); t = m.n('ShaderNodeBsdfTranslucent', Color=c, Normal=(b, 0))
    mix = m.n('ShaderNodeMixShader', _0=trans); m.t.links.new(d.outputs[0], mix.inputs[1]); m.t.links.new(t.outputs[0], mix.inputs[2])
    gl = m.n('ShaderNodeBsdfGlossy', Roughness=0.5, Normal=(b, 0)); mix2 = m.n('ShaderNodeMixShader', _0=0.025); m.t.links.new(mix.outputs[0], mix2.inputs[1]); m.t.links.new(gl.outputs[0], mix2.inputs[2])
    return m.surface(mix2)
def solid(name, hexc, rough=0.5, metal=0.0, coat=0.0, bump=0.0, scale=300.0, **kw):
    m = Mat(name); inp = dict(Base__Color=srgb(hexc), Roughness=rough, Metallic=metal, Coat__Weight=coat, **kw)
    if bump:
        co = m.n('ShaderNodeTexCoord'); n = m.n('ShaderNodeTexNoise', Vector=(co, 'Object'), Scale=scale, Detail=5.0); inp['Normal'] = (m.n('ShaderNodeBump', Strength=bump, Distance=0.0006, Height=(n, 0)), 0)
    return m.surface(m.n('ShaderNodeBsdfPrincipled', **inp))
def painted(hexa, hexb, rough=0.85, scale=6.0, bump=0.2, dist=0.0012):
    """a painted wall or board: two close tones, a brushed, slightly uneven surface"""
    m = Mat('painted'); co = m.n('ShaderNodeTexCoord'); n = m.n('ShaderNodeTexNoise', Vector=(co, 'Object'), Scale=scale, Detail=9.0, Roughness=0.62, Distortion=0.5); f = m.n('ShaderNodeTexNoise', Vector=(co, 'Object'), Scale=scale * 40, Detail=4.0)
    add = m.n('ShaderNodeMath', {'operation': 'MULTIPLY_ADD'}, _0=(n, 0), _1=3.0, _2=(f, 0)); b = m.n('ShaderNodeBump', Strength=bump, Distance=dist, Height=(add, 0))
    return m.surface(m.n('ShaderNodeBsdfPrincipled', Base__Color=(m.ramp((n, 0), [(0.3, srgb(hexa)), (0.72, srgb(hexb))]), 0), Roughness=rough, Normal=(b, 0)))
def plane_y(y, mat, r=6): return mesh('ground', [V(-r, y, r), V(r, y, r), V(r, y, -r), V(-r, y, -r)], [(0, 1, 2, 3)], mat)
def wall_z(z, mat, r=6): return mesh('wall', [V(-r, -r, z), V(r, -r, z), V(r, r, z), V(-r, r, z)], [(0, 1, 2, 3)], mat)
def sun(dir, energy, color=(1, 0.88, 0.72), soft=0.6): return light('SUN', dir.normalized() * 4, Vector((0, 0, 0)), energy, color, angle=soft)
def bars(dir, at, w, h, nx, ny, bar, dist=1.6, tilt=0.0):
    """a window between the sun and the set: only its panes let light through"""
    n = dir.normalized(); side = n.cross(Vector((0, 0, 1))).normalized(); up = side.cross(n); side, up = side * math.cos(tilt) + up * math.sin(tilt), up * math.cos(tilt) - side * math.sin(tilt); c = at + n * dist; k = solid('mask', '#888888', 1.0)
    def q(a0, a1, b0, b1):
        o = mesh('mask', [c + side * a + up * b for a, b in ((a0, b0), (a1, b0), (a1, b1), (a0, b1))], [(0, 1, 2, 3)], k); o.visible_camera = o.visible_glossy = o.visible_diffuse = o.visible_transmission = False
    F = 7; q(-F, -w / 2, -F, F); q(w / 2, F, -F, F); q(-w / 2, w / 2, -F, -h / 2); q(-w / 2, w / 2, h / 2, F)
    for i in range(1, nx): x = -w / 2 + w * i / nx; q(x - bar / 2, x + bar / 2, -h / 2, h / 2)
    for i in range(1, ny): y = -h / 2 + h * i / ny; q(-w / 2, w / 2, y - bar / 2, y + bar / 2)
def cyl(name, p0, p1, r0, r1, mat, n=48, caps=True):
    ax = (p1 - p0); L = ax.length; ax.normalize(); t = Vector((0, 0, 1)) if abs(ax.z) < 0.9 else Vector((1, 0, 0)); a = ax.cross(t).normalized(); b = ax.cross(a)
    ring = lambda p, r: [p + (a * math.cos(2 * math.pi * i / n) + b * math.sin(2 * math.pi * i / n)) * r for i in range(n)]
    vs = ring(p0, r0) + ring(p1, r1); fs = [(i, (i + 1) % n, n + (i + 1) % n, n + i) for i in range(n)]
    if caps: fs += [tuple(range(n))[::-1], tuple(range(n, 2 * n))]
    o = mesh(name, vs, fs, mat)
    for i, p in enumerate(o.data.polygons): p.use_smooth = i < n
    return o
def flat_sheet(mat, x=0, z=0, rot=0.0, y=0.0006, curl=0.006, name='sheet', corner=0.0, nu=70, nv=100):
    """an A4 sheet on a table: page up = -z; curl lifts its short edges, corner lifts the top right"""
    cr, sr = math.cos(rot), math.sin(rot); a1, a2 = rnd.uniform(0, 6.28, 2)
    def fn(u, v):
        px, pz = (u - 0.5) * SW, (0.5 - v) * SH; e = abs(2 * v - 1); h = y + curl * e ** 3.2 * (0.75 + 0.25 * math.sin(3 * u + a1)) + 0.0005 * math.sin(9 * u + a1) * math.sin(7 * v + a2) ** 2
        k = max(0.0, u + v - 1.45) / 0.55; h += corner * k * k
        return V(x + px * cr + pz * sr, max(h, y), z - px * sr + pz * cr)
    return grid(fn, nu, nv, name, mat)
def pencil(tip, tail, hexc='#1F1B6E', stamp='AVIVA  HB', r=0.0036):
    ax = (tail - tip).normalized(); L = (tail - tip).length; wood = Mat('wood'); co = wood.n('ShaderNodeTexCoord'); mp = wood.n('ShaderNodeMapping', Vector=(co, 'Object')); n = wood.n('ShaderNodeTexNoise', Vector=(mp, 0), Scale=700.0, Detail=5.0)
    wm = wood.surface(wood.n('ShaderNodeBsdfPrincipled', Base__Color=(wood.ramp((n, 0), [(0.35, srgb('#d9a873')), (0.7, srgb('#efcb9b'))]), 0), Roughness=0.7, Normal=(wood.n('ShaderNodeBump', Strength=0.3, Distance=0.0001, Height=(n, 0)), 0)))
    lead = solid('lead', '#2c2c30', 0.32, metal=0.35, bump=0.25, scale=6000.0); body = solid('lacquer', hexc, 0.22, coat=1.0)
    c0 = 0.0052; c1 = 0.021
    cyl('lead', tip + ax * 0.0006, tip + ax * c0, 0.00028, 0.00098, lead); cyl('leadtip', tip, tip + ax * 0.0006, 0.00005, 0.00028, lead)
    cyl('cone', tip + ax * (c0 - 0.0003), tip + ax * c1, 0.00095, r * 0.985, wm, caps=False)
    t = Vector((0, 0, 1)) if abs(ax.z) < 0.9 else Vector((1, 0, 0)); a = ax.cross(t).normalized(); b = ax.cross(a); N = 96
    def ring(d, wave):
        o = []
        for i in range(N):
            th = 2 * math.pi * i / N; hx = r / max(0.866, abs(math.cos((th % (math.pi / 3)) - math.pi / 6)) ** 0.75) * 0.94
            o.append(tip + ax * (d + (0.0030 * (1 - abs(math.cos(3 * th))) if wave else 0)) + (a * math.cos(th) + b * math.sin(th)) * hx)
        return o
    vs = ring(c1 - 0.0022, True) + ring(L - 0.0005, False); mesh('body', vs, [(i, (i + 1) % N, N + (i + 1) % N, N + i) for i in range(N)] + [tuple(range(N, 2 * N))], body, True)
    cyl('dip', tail - ax * 0.008, tail + ax * 0.0002, r * 1.09, r * 1.06, solid('dip', '#f2efe6', 0.25, coat=1.0)); cyl('end', tail, tail + ax * 0.0004, 0.0011, 0.0011, lead)
    return ax, a, b
def look(pos, tgt, fov, dof=None, f=5.6): return camera(pos, tgt, fov, W / H, dof=(tgt - pos).length if dof is None else dof, fstop=f)
def text(body, size, loc, mat, rot=(0, 0, 0), extrude=0.0, align='CENTER'):
    c = bpy.data.curves.new('t', 'FONT'); c.body = body; c.size = size; c.extrude = extrude; c.align_x = align; c.align_y = 'CENTER'
    if SANS: c.font = bpy.data.fonts.load(SANS)
    c.materials.append(mat); o = bpy.data.objects.new('t', c); s.collection.objects.link(o); o.location = loc; o.rotation_euler = rot; return o
def dart(mat, pos, rot, k=1.0):
    """the flock's paper plane (docs/js/paper/flock.js buildDart): nose +z"""
    L, S_, K, dh = 0.306, 0.127, 0.047, 0.012; n, t = (0, 0, L / 2), (0, 0, -L / 2); tris = []
    for sx in (1, -1):
        P_, Wi, W_ = (sx * 0.21 * S_, 0.42 * dh + 0.0015, -L / 2), (sx * (S_ / 2 - 0.007), dh * 0.89, -L / 2), (sx * S_ / 2, dh + 0.002, -L / 2); tris += [(n, t, P_), (n, P_, Wi), (n, Wi, W_)]
        kl = (sx * 0.0016, -K, -L / 2); tris += [(n, kl, t)]
    vs = [V(*(c * k for c in p)) for tr in tris for p in tr]; o = mesh('dart', vs, [(i, i + 1, i + 2) for i in range(0, len(vs), 3)], mat); o.location = pos; o.rotation_euler = rot
    so = o.modifiers.new('s', 'SOLIDIFY'); so.thickness = 0.0006 * k; return o

# ---------------------------------------------------------------- the nine sets
def c1():       # the context window: a sheet of A4 as the view, in a real window frame, with curtains
    wall_z(0, painted('#23386a', '#2c4480', 0.8, 5.0, 0.25)); white = solid('gloss', '#f4f1ea', 0.35, coat=0.3, bump=0.05, scale=90.0); brass = solid('brass', '#c9a063', 0.25, metal=1.0)
    y0 = 0.02; F = 0.026
    for x in (-1, 1): box('stile', (F, 0.030, SH + 2 * F), V(x * (SW / 2 + F / 2), y0, 0.015), white, 0.0025)
    for y in (-1, 1): box('rail', (SW + 0.0002, 0.030, F), V(0, y0 + y * (SH / 2 + F / 2), 0.015), white, 0.0025)
    box('mid', (SW, 0.016, 0.014), V(0, y0 + 0.006, 0.010), white, 0.002); box('sill', (SW + 0.13, 0.070, 0.016), V(0, y0 - SH / 2 - F - 0.006, 0.035), white, 0.003); box('head', (SW + 0.10, 0.045, 0.018), V(0, y0 + SH / 2 + F + 0.008, 0.022), white, 0.003)
    P = paper(trans=0.05, color=(0.93, 0.925, 0.91)); grid(lambda u, v: V((u - 0.5) * SW, y0 + (v - 0.5) * SH, 0.002 + 0.0012 * math.sin(5 * u + 2 * v)), 20, 30, 'view', P)
    cyl('rod', V(-0.30, 0.222, 0.055), V(0.30, 0.222, 0.055), 0.0045, 0.0045, brass)
    for x in (-0.30, 0.30): cyl('knob', V(x - 0.004, 0.222, 0.055), V(x + 0.004, 0.222, 0.055), 0.010, 0.010, brass)
    lin = Mat('linen'); co = lin.n('ShaderNodeUVMap'); wv = lin.n('ShaderNodeTexNoise', Vector=(lin.n('ShaderNodeMapping', Vector=(co, 0), Scale=(900, 500, 1)), 0), Scale=1.0, Detail=2.0); bb = lin.n('ShaderNodeBump', Strength=0.35, Distance=0.0004, Height=(wv, 0))
    col = srgb('#e9dcc6'); d = lin.n('ShaderNodeBsdfDiffuse', Color=col, Normal=(bb, 0)); t = lin.n('ShaderNodeBsdfTranslucent', Color=srgb('#f0dcb8'), Normal=(bb, 0)); mx = lin.n('ShaderNodeMixShader', _0=0.4); lin.t.links.new(d.outputs[0], mx.inputs[1]); lin.t.links.new(t.outputs[0], mx.inputs[2]); lm = lin.surface(mx)
    for sx in (-1, 1):
        def cur(u, v, sx=sx):
            drop = 1 - v; w = 0.115 * (0.82 + 0.18 * drop ** 0.8); x = sx * (0.175 + 0.055 + (u - 0.5) * w); fold = 0.013 * math.sin(u * 2 * math.pi * 4.5 + sx) * (0.55 + 0.45 * drop) + 0.004 * math.sin(u * 23 + 4 * drop)
            return V(x + 0.004 * math.sin(6 * drop + u), 0.224 - drop * 0.445, 0.055 + fold)
        grid(cur, 160, 60, 'curtain', lm)
    ch = solid('chalk', '#f6f3ea', 0.9); yb = y0 - SH / 2 - F - 0.045; h = lambda a, b, y: box('dl', (b - a, 0.0006, 0.0011), V((a + b) / 2, y, 0.0005), ch)
    h(-SW / 2, SW / 2, yb); text('210 mm', 0.017, V(0, yb - 0.018, 0.0012), ch, (math.pi / 2, 0, 0))
    for x in (-SW / 2, SW / 2): box('t', (0.0011, 0.0006, 0.012), V(x, yb, 0.0005), ch)
    xv = SW / 2 + F + 0.020; box('dv', (0.0011, 0.0006, SH), V(xv, y0, 0.0005), ch); text('297 mm', 0.017, V(xv + 0.013, y0 + 0.01, 0.0012), ch, (math.pi / 2, math.pi / 2, 0))
    for y in (-SH / 2, SH / 2): box('t', (0.012, 0.0006, 0.0011), V(xv, y0 + y, 0.0005), ch)
    d_ = V(-0.72, 0.62, 0.62); sun(d_, 7.5, (1.0, 0.86, 0.68), 0.5); world((0.55, 0.68, 1.0), 0.55); light('AREA', V(0.9, 0.5, 1.4), V(0, 0, 0), 5, (0.85, 0.9, 1), size=1.0)
    look(V(0.10, 0.02, 1.35), V(0.0, -0.004, 0.0), 24, f=8)

def c2():       # multimodal: pencil, ink, fold and tear on one sheet, in hard sun on yellow
    plane_y(0, painted('#eda200', '#f6b30c', 0.75, 3.0, 0.08))
    def draw(d, im, k):
        g = (92, 92, 98); write(d, 'milk', 230, 560, 250, 9, g); write(d, 'paper', 230, 800, 250, 9, g); write(d, 'more paper', 230, 1040, 250, 9, g)
        d.line([(235, 510), (520, 492), (640, 500)], fill=g, width=8)
        cx, cy = 560, 2080
        pts = [(cx + (150 + 26 * math.sin(5 * a) + 14 * math.sin(11 * a + 1) + rnd.normal(0, 3)) * math.cos(a), cy + (150 + 26 * math.sin(5 * a) + 14 * math.sin(11 * a + 1)) * math.sin(a)) for a in np.linspace(0, 2 * math.pi, 220)]; d.polygon(pts, fill=(28, 24, 104))
        for a, r, q in ((0.6, 260, 22), (2.4, 240, 13), (4.0, 300, 17), (5.2, 235, 10), (5.6, 330, 8)): x, y = cx + r * math.cos(a), cy + r * math.sin(a); d.ellipse([x - q, y - q, x + q, y + q], fill=(28, 24, 104))
    im = sheet_image(draw).filter(ImageFilter.GaussianBlur(1.2)); P = printed(tex(im, 'list'), trans=0.15, bump=0.4)
    rot = 0.16; cr, sr = math.cos(rot), math.sin(rot)
    def sh(u, v):        # one hard crease across it, the top third lifting; the top right corner torn off
        px, pz = (u - 0.5) * SW, (0.5 - v) * SH; k = (pz + 0.052) ; up = max(0.0, -k) * math.sin(0.36); pz2 = pz if k > 0 else -0.052 + k * math.cos(0.36)
        h = 0.0007 + up + 0.0028 * max(0.0, (pz / (SH / 2))) ** 3
        return V(px * cr + pz2 * sr, h, -px * sr + pz2 * cr)
    import bmesh
    jag = lambda t: 0.055 * math.sin(9 * t + 0.6) + 0.030 * math.sin(23 * t) + 0.012 * math.sin(61 * t + 1) + 0.006 * math.sin(140 * t)
    over = lambda u, v: (u - 0.60) / 0.40 + (v - 0.76) / 0.24 - 1.0 - jag((u - 0.6) / 0.4 - (v - 0.76) / 0.24)
    def cut(name, keep_corner, fn):
        o = grid(fn, 420, 594, name, P); bm = bmesh.new(); bm.from_mesh(o.data); L = bm.loops.layers.uv.active
        kill = [f for f in bm.faces if (over(*[sum(l[L].uv[i] for l in f.loops) / len(f.loops) for i in (0, 1)]) > 0) != keep_corner]
        bmesh.ops.delete(bm, geom=kill, context='FACES'); bm.to_mesh(o.data); bm.free(); return o
    cut('sheet', False, sh)
    def corner(u, v):
        px, pz = (u - 0.84) * SW, (0.90 - v) * SH; r = -0.42; return V(0.170 + px * math.cos(r) + pz * math.sin(r), 0.0006 + 0.016 * max(0.0, u + v - 1.72) ** 1.5 / 0.15, -0.158 - px * math.sin(r) + pz * math.cos(r))
    cut('corner', True, corner)
    pencil(V(0.004, 0.0050, 0.012), V(0.156, 0.0050, 0.094), '#1F1B6E')
    glass = Mat('glass'); gm = glass.surface(glass.n('ShaderNodeBsdfPrincipled', Base__Color=(0.96, 0.98, 1.0), Roughness=0.02, Transmission__Weight=1.0, IOR=1.48)); ink = solid('ink', '#0f0c52', 0.05, coat=1.0)
    x, z = -0.175, -0.095; box('ink', (0.0505, 0.0505, 0.034), V(x, 0.0205, z), ink, 0.006); g = box('bottle', (0.056, 0.056, 0.046), V(x, 0.0235, z), gm, 0.007, segs=5)
    cyl('neck', V(x, 0.046, z), V(x, 0.055, z), 0.016, 0.016, gm); cap = solid('cap', '#17181c', 0.3, coat=0.5, bump=0.0); cyl('cap', V(x, 0.052, z), V(x, 0.070, z), 0.0185, 0.0180, cap, 72)
    d_ = V(-0.62, 0.56, -0.42); sun(d_, 9.5, (1.0, 0.90, 0.76), 0.45); world((0.62, 0.74, 1.0), 0.75)
    look(V(0.02, 0.60, 0.46), V(-0.004, 0.0, -0.030), 27, f=9)

def c3():       # persistent memory: raking light finds the writing that was rubbed out
    plane_y(-0.0005, painted('#1b2b52', '#233765', 0.7, 4.0, 0.12)); lines = ['Dear AVIVA,', 'please forget', 'everything I', 'told you.']
    def ghost(d, im, k):
        for i, t in enumerate(lines): write(d, t, 190, 700 + i * 320, 300, 12, (203, 203, 206))
    def dent(d, im, k):
        for i, t in enumerate(lines): write(d, t, 190, 700 + i * 320, 300, 16, (0, 0, 0), 0)
    rnd2 = rnd.bit_generator.state; g = sheet_image(ghost).filter(ImageFilter.GaussianBlur(3)); rnd.bit_generator.state = rnd2
    p = sheet_image(dent, bg=(150, 150, 150)).convert('L').filter(ImageFilter.GaussianBlur(5)); P = printed(tex(g, 'ghost'), tex(p, 'dent', False), trans=0.1, bump=0.5, depth=0.0009)
    flat_sheet(P, 0, 0, -0.10, curl=0.010, corner=0.02)
    e = box('eraser', (0.046, 0.019, 0.012), V(0.062, 0.0075, 0.062), solid('rubber', '#f3f0ea', 0.8, bump=0.3, scale=500.0), 0.0035, (0, 0, 0.5)); box('sleeve', (0.028, 0.0202, 0.0132), V(0.068, 0.0076, 0.0587), solid('sleeve', '#2b2f9b', 0.4, bump=0.05), 0.0016, (0, 0, 0.5))
    cr = solid('crumb', '#8f8c8c', 0.95, bump=0.5, scale=900.0)
    for _ in range(46):
        a, r = rnd.uniform(0, 6.28), abs(rnd.normal(0, 0.030)); x, z = 0.012 + r * math.cos(a) * 1.4, 0.060 + r * math.sin(a); L = rnd.uniform(0.0012, 0.0045); q = rnd.uniform(0, 3.1); cyl('c', V(x, 0.0014, z), V(x + L * math.cos(q), 0.0016 + rnd.uniform(0, 0.0006), z + L * math.sin(q)), 0.0005, 0.0003, cr, 10)
    d_ = V(-0.93, 0.155, -0.30); sun(d_, 9.0, (1.0, 0.87, 0.70), 0.5); world((0.42, 0.56, 1.0), 0.42)
    look(V(0.035, 0.235, 0.275), V(0.006, 0.0, 0.004), 33, f=5.0)

def c4():       # zero hallucinations: a pencil point, one millimetre above nothing. The paper is real fibres: hair curves
    m = Mat('pulp'); pm = m.surface(m.n('ShaderNodeBsdfPrincipled', Base__Color=(0.84, 0.835, 0.82), Roughness=0.8, Subsurface__Weight=0.3, Subsurface__Radius=(0.0004, 0.00035, 0.0003), Subsurface__Scale=0.5))
    plane_y(-0.00012, pm, 0.4); N, K = arg('fibres', 70000), 9
    # denser near the point, thinning with the distance
    d = np.abs(rnd.normal(0, 1, N)); th = rnd.uniform(0, 2 * math.pi, N); x0 = 0.002 + d * np.cos(th) * 0.024; z0 = -0.012 + d * np.sin(th) * 0.034
    ang = rnd.normal(0.25, 0.9, N); L = rnd.uniform(0.0008, 0.0032, N); cv = rnd.normal(0, 420, N); y0 = rnd.uniform(-0.00006, 0.00007, N); t = np.linspace(-0.5, 0.5, K)[None, :]
    a = ang[:, None] + cv[:, None] * L[:, None] * t; px = x0[:, None] + np.cumsum(np.cos(a), 1) * L[:, None] / K; pz = z0[:, None] + np.cumsum(np.sin(a), 1) * L[:, None] / K
    py = y0[:, None] + 0.00007 * np.sin(t * rnd.uniform(3, 9, N)[:, None] + rnd.uniform(0, 6, N)[:, None]) + 0.00010 * (np.sin(px * 900 + 1) * np.sin(pz * 760))
    P3 = np.stack([px, -pz, py], -1).reshape(-1, 3).astype(np.float32); hc = bpy.data.hair_curves.new('fibres'); hc.add_curves([K] * N); hc.points.foreach_set('position', P3.ravel())
    rad = (rnd.uniform(0.000008, 0.000019, N)[:, None] * (1 - 0.55 * np.abs(2 * t) ** 3)).ravel().astype(np.float32); at = hc.attributes.get('radius') or hc.attributes.new('radius', 'FLOAT', 'POINT'); at.data.foreach_set('value', rad)
    o = bpy.data.objects.new('fibres', hc); s.collection.objects.link(o); hc.materials.append(pm); s.cycles_curves.shape = 'THICK'
    tip = V(0.001, 0.0012, 0.002); pencil(tip, tip + V(0.082, 0.118, -0.050).normalized() * 0.17, '#1F1B6E')
    d_ = V(-0.80, 0.30, -0.40); sun(d_, 9.5, (1.0, 0.88, 0.74), 0.8); world((0.60, 0.72, 1.0), 0.5)
    look(V(-0.010, 0.0135, 0.030), V(0.0014, 0.0026, 0.002), 30, f=16)

def c5():       # agentic: it crosses the office on its own
    L, HW, HH = 16.0, 1.15, 2.6; up = painted('#e6e8e4', '#eef0ec', 0.8, 2.0, 0.04); lo = painted('#6f8f86', '#7b9b91', 0.45, 2.0, 0.04); fl = Mat('lino'); co = fl.n('ShaderNodeTexCoord'); n = fl.n('ShaderNodeTexNoise', Vector=(co, 'Object'), Scale=70.0, Detail=6.0, Roughness=0.8)
    fm = fl.surface(fl.n('ShaderNodeBsdfPrincipled', Base__Color=(fl.ramp((n, 0), [(0.35, srgb('#8d8f8c')), (0.65, srgb('#b3b4ae'))]), 0), Roughness=0.16, Coat__Weight=0.6, Coat__Roughness=0.06))
    q = lambda vs, m: mesh('w', vs, [(0, 1, 2, 3)], m)
    q([V(-HW, 0, 2), V(HW, 0, 2), V(HW, 0, -L), V(-HW, 0, -L)], fm); q([V(-HW, HH, 2), V(HW, HH, 2), V(HW, HH, -L), V(-HW, HH, -L)], solid('ceil', '#e4e4df', 0.9, bump=0.3, scale=40.0))
    for x in (-HW, HW): q([V(x, 0, 2), V(x, 0, -L), V(x, 1.15, -L), V(x, 1.15, 2)], lo); q([V(x, 1.15, 2), V(x, 1.15, -L), V(x, HH, -L), V(x, HH, 2)], up); box('trim', (0.02, L + 2, 0.035), V(x * 0.995, 1.15, -L / 2 + 1), solid('trim', '#4d645d', 0.4), 0.004); box('skirt', (0.03, L + 2, 0.10), V(x * 0.99, 0.05, -L / 2 + 1), solid('skirt', '#3b4d48', 0.4), 0.004)
    door = solid('door', '#c98d52', 0.35, coat=0.4, bump=0.1, scale=14.0); fr = solid('frame', '#e9e6de', 0.4); steel = solid('steel', '#c8cace', 0.25, metal=1.0)
    for i, z in enumerate((-1.4, -4.0, -6.6, -9.2, -11.8)):
        for x in (-1, 1):
            zz = z - (1.1 if x > 0 else 0); box('frame', (0.05, 1.04, 2.14), V(x * HW, 1.07, zz), fr, 0.005); box('door', (0.07, 0.90, 2.04), V(x * (HW - 0.002), 1.02, zz), door, 0.004); cyl('h', V(x * (HW - 0.10), 1.02, zz + 0.34), V(x * (HW - 0.10), 1.02, zz + 0.22), 0.011, 0.011, steel); cyl('hs', V(x * (HW - 0.02), 1.02, zz + 0.34), V(x * (HW - 0.10), 1.02, zz + 0.34), 0.010, 0.010, steel)
    for z in np.arange(0.3, -L, -2.4): em = Mat('panel'); box('panel', (0.60, 1.20, 0.02), V(0, HH - 0.006, z), em.surface(em.n('ShaderNodeEmission', Color=(1.0, 0.975, 0.92), Strength=7.5)))
    em = Mat('end'); q([V(-0.62, 0.02, -L + 0.02), V(0.62, 0.02, -L + 0.02), V(0.62, 2.2, -L + 0.02), V(-0.62, 2.2, -L + 0.02)], em.surface(em.n('ShaderNodeEmission', Color=(0.78, 0.90, 1.0), Strength=9.0))); box('endw', (2 * HW, 0.02, HH), V(0, HH / 2, -L), up)
    dart(paper(trans=0.35), V(-0.05, 1.33, -0.16), (0.16, 0.42, math.radians(150)), 1.25)
    world((0.8, 0.9, 1.0), 0.05); light('AREA', V(-0.8, 2.1, 0.5), V(0, 1.3, -0.2), 16, (1, 0.95, 0.88), size=0.6); light('AREA', V(0.3, 0.75, 0.55), V(-0.05, 1.33, -0.16), 3.2, (0.94, 0.97, 1.0), size=0.5)
    look(V(0.10, 1.24, 0.72), V(-0.03, 1.31, -0.30), 40, f=2.2)

def c6():       # refusal rate 0.0 %: every request approved
    wall_z(0, painted('#d9694a', '#e27a58', 0.82, 5.0, 0.22))
    f1 = ImageFont.truetype(SANS, 92) if SANS else ImageFont.load_default(); f2 = ImageFont.truetype(SANS, 46) if SANS else f1
    asks = ['write this down', 'forget about it', 'be a hat', 'hold my gum', 'pose as a map', 'steady a table', 'fly']
    def form(d, im, k):
        d.text((190, 210), 'REQUESTS', font=f1, fill=(40, 40, 44)); d.text((1390, 236), 'GRANTED', font=f2, fill=(40, 40, 44)); d.line([(190, 345), (1910, 345)], fill=(40, 40, 44), width=7)
        for i, t in enumerate(asks):
            y = 560 + i * 285; d.line([(190, y + 90), (1910, y + 90)], fill=(170, 170, 174), width=3); write(d, t, 195, y + 30, 205, 9, (28, 24, 104)); d.rectangle([1600, y - 105, 1735, y + 30], outline=(40, 40, 44), width=6)
            j = rnd.uniform(-8, 8, 6); d.line([(1612 + j[0], y - 40 + j[1]), (1662 + j[2], y + 18 + j[3]), (1790 + j[4], y - 165 + j[5])], fill=(28, 24, 104), width=17, joint='curve')
    P = printed(tex(sheet_image(form).filter(ImageFilter.GaussianBlur(0.8)), 'form'), trans=0.05)
    bd = Mat('board'); co = bd.n('ShaderNodeTexCoord'); n = bd.n('ShaderNodeTexNoise', Vector=(co, 'Object'), Scale=420.0, Detail=8.0, Roughness=0.8); hb = bd.surface(bd.n('ShaderNodeBsdfPrincipled', Base__Color=(bd.ramp((n, 0), [(0.35, srgb('#6b4227')), (0.68, srgb('#9a6a42'))]), 0), Roughness=0.42, Coat__Weight=0.25))
    box('board', (0.236, 0.0045, 0.335), V(0, 0, 0.012), hb, 0.0018); grid(lambda u, v: V((u - 0.5) * SW, -0.010 + (v - 0.5) * SH, 0.0148 + 0.010 * (1 - v) ** 5 * (0.6 + 0.4 * u)), 40, 60, 'form', P)
    st = solid('steel', '#d5d7da', 0.18, metal=1.0); box('clip', (0.118, 0.0016, 0.034), V(0, 0.146, 0.0185), st, 0.0007, (0.05, 0, 0)); cyl('roll', V(-0.052, 0.163, 0.0215), V(0.052, 0.163, 0.0215), 0.0055, 0.0055, st); box('lever', (0.074, 0.0015, 0.030), V(0, 0.176, 0.0245), st, 0.0006, (-0.35, 0, 0)); cyl('nail', V(0, 0.182, 0.0), V(0, 0.182, 0.035), 0.0022, 0.0022, st)
    d_ = V(-0.66, 0.50, 0.60); sun(d_, 8.0, (1.0, 0.88, 0.72), 0.5); bars(d_, V(0.0, 0.0, 0.0), 0.62, 0.60, 2, 2, 0.022); world((0.60, 0.72, 1.0), 0.85)
    look(V(0.12, -0.03, 0.92), V(0.0, 0.006, 0.012), 29, f=8)

def c7():       # alignment: left, centred, right, justified. Solved. On a light table
    lt = Mat('lighttable'); g = lt.n('ShaderNodeBsdfGlossy', Roughness=0.12); e = lt.n('ShaderNodeEmission', Color=(1.0, 0.985, 0.95), Strength=2.1); mx = lt.n('ShaderNodeMixShader', _0=0.06); lt.t.links.new(e.outputs[0], mx.inputs[1]); lt.t.links.new(g.outputs[0], mx.inputs[2])
    box('glass', (0.62, 0.46, 0.004), V(0, -0.0022, 0), lt.surface(mx)); fr = solid('anod', '#23262c', 0.35, metal=0.6)
    for x in (-1, 1): box('f', (0.03, 0.53, 0.02), V(x * 0.326, -0.004, 0), fr, 0.003)
    for z in (-1, 1): box('f', (0.68, 0.03, 0.02), V(0, -0.004, z * 0.246), fr, 0.003)
    plane_y(-0.02, solid('desk', '#15171b', 0.6)); f = ImageFont.truetype(SANS, 58) if SANS else ImageFont.load_default(); T = 'We have aligned the model. It took four settings and none of them are dangerous. Results may vary with the width of the page.'.split()
    def page(d, im, k):
        X0, X1 = 260, 1840; y = 330
        for mode in range(4):
            ln, L = [], []
            for w in T:
                if d.textlength(' '.join(ln + [w]), font=f) > (X1 - X0) * 0.78: L.append(ln); ln = [w]
                else: ln.append(w)
            L.append(ln)
            for j, ws in enumerate(L):
                t = ' '.join(ws); w = d.textlength(t, font=f)
                if mode == 3 and j < len(L) - 1:
                    gap = (X1 - X0 - sum(d.textlength(q, font=f) for q in ws)) / max(1, len(ws) - 1); x = X0
                    for q in ws: d.text((x, y), q, font=f, fill=(26, 26, 30)); x += d.textlength(q, font=f) + gap
                else: d.text(({0: X0, 1: (X0 + X1 - w) / 2, 2: X1 - w, 3: X0}[mode], y), t, font=f, fill=(26, 26, 30))
                y += 88
            y += 250
    flat_sheet(printed(tex(sheet_image(page), 'page'), trans=0.62), -0.035, 0.0, 0.05, curl=0.003)
    pl = Mat('acrylic'); a = pl.surface(pl.n('ShaderNodeBsdfPrincipled', Base__Color=srgb('#5b7cff'), Roughness=0.03, Transmission__Weight=1.0, IOR=1.2))
    A, B_, D_ = (0.055, 0.105), (0.250, 0.030), (0.105, -0.115); ins = lambda p, q: (p[0] + (q[0] - p[0]) * 0.36, p[1] + (q[1] - p[1]) * 0.36); cen = ((A[0] + B_[0] + D_[0]) / 3, (A[1] + B_[1] + D_[1]) / 3); inn = [(cen[0] + (p[0] - cen[0]) * 0.42, cen[1] + (p[1] - cen[1]) * 0.42) for p in (A, B_, D_)]
    vs = [V(x, y, z) for y in (0.0016, 0.0042) for x, z in (A, B_, D_, *inn)]; fs = []
    for i in range(3): j = (i + 1) % 3; fs += [(i, j, 3 + j, 3 + i), (6 + i, 9 + i, 9 + j, 6 + j), (i, 6 + i, 6 + j, j), (3 + i, 3 + j, 9 + j, 9 + i)]
    o = mesh('square', vs, fs, a); bv = o.modifiers.new('b', 'BEVEL'); bv.width = 0.0005; bv.segments = 2
    box('ruler', (0.026, 0.305, 0.0009), V(-0.176, 0.0012, 0.012), solid('steel', '#c9ccd1', 0.22, metal=1.0, bump=0.05, scale=300.0), 0.0003, (0, 0, -0.07))
    pencil(V(0.112, 0.0040, 0.152), V(0.268, 0.0040, 0.118), '#e9b21c'); world((0.5, 0.62, 1.0), 0.18); light('AREA', V(-0.8, 0.9, -0.5), V(0, 0, 0), 5, (1, 0.9, 0.78), size=0.35)
    look(V(-0.10, 0.52, 0.40), V(0.012, 0.0, 0.012), 33, f=7)

def c8():       # known side effect: a balloon, and the edge of a sheet of paper
    bg = painted('#2c5da6', '#366bb8', 0.8, 2.0, 0.05); R = 0.9; prof = [(2.0, 0), (0.4, 0)] + [(0.4 - R * math.sin(a), R - R * math.cos(a)) for a in np.linspace(0, math.pi / 2, 20)] + [(0.4 - R, 4)]
    vs = [V(x, y, z) for z, y in prof for x in (-5, 5)]; mesh('sweep', vs, [(2 * i, 2 * i + 1, 2 * i + 3, 2 * i + 2) for i in range(len(prof) - 1)], bg, True)
    rb = Mat('latex'); red = rb.surface(rb.n('ShaderNodeBsdfPrincipled', Base__Color=srgb('#c4060f'), Roughness=0.12, Coat__Weight=0.55, Coat__Roughness=0.03, Subsurface__Weight=0.25, Subsurface__Radius=(0.05, 0.01, 0.01), Subsurface__Scale=0.5)); cx, cy = 0.135, 0.265
    def ball(u, v):
        th, ph = u * 2 * math.pi, v * math.pi; r = 0.112; y = -math.cos(ph); w = math.sin(ph); neck = max(0.0, -y - 0.55); y2 = y * (1.12 if y > 0 else 1.24 + 0.22 * neck); w *= 1 - 0.30 * neck
        return V(cx + r * w * math.cos(th), cy + r * y2, r * w * math.sin(th))
    grid(ball, 96, 72, 'balloon', red); cyl('knot', V(cx, cy - 0.158, 0), V(cx, cy - 0.147, 0), 0.0085, 0.0030, red, 24)
    cu = bpy.data.curves.new('string', 'CURVE'); cu.dimensions = '3D'; cu.bevel_depth = 0.0007; sp = cu.splines.new('NURBS'); pts = [(cx, cy - 0.157, 0), (cx + 0.012, 0.055, 0.01), (cx - 0.02, 0.002, 0.04), (cx + 0.06, 0.001, 0.11), (cx + 0.16, 0.001, 0.08), (cx + 0.2, 0.001, 0.2)]; sp.points.add(len(pts) - 1); sp.use_endpoint_u = True
    for q, p in zip(sp.points, pts): q.co = (*V(*p), 1)
    so = bpy.data.objects.new('string', cu); s.collection.objects.link(so); cu.materials.append(solid('cotton', '#f3efe6', 0.9))
    box('block', (0.24, 0.20, cy - 0.0012), V(-0.300, (cy - 0.0012) / 2, 0.0), solid('plaster', '#f3f1ec', 0.85, bump=0.15, scale=120.0), 0.003)
    P = paper(trans=0.3); edge = cx - 0.1121        # the paper's edge, a hair from the latex; it sags a little on its way there
    grid(lambda u, v: V(edge - SH + u * SH, cy - 0.0004 - 0.010 * max(0.0, (u - 0.36) / 0.64) ** 2 + 0.010, (v - 0.5) * SW), 90, 40, 'blade', P)
    d_ = V(-0.35, 0.62, 0.62); sun(d_, 5.5, (1.0, 0.90, 0.78), 0.6); world((0.66, 0.80, 1.0), 0.45); light('AREA', V(-0.9, 0.9, 1.1), V(cx, cy, 0), 12, (1, 1, 1), size=0.7, size_y=1.1)
    look(V(-0.10, 0.475, 1.06), V(-0.002, 0.226, 0.0), 24, f=8)

def c9():       # the roadmap reaches the Moon; the sheet, folded six times, reaches 6.4 mm
    gr = Mat('dust'); co = gr.n('ShaderNodeTexCoord'); n = gr.n('ShaderNodeTexNoise', Vector=(co, 'Object'), Scale=26.0, Detail=12.0, Roughness=0.68); v = gr.n('ShaderNodeTexVoronoi', {'feature': 'SMOOTH_F1'}, Vector=(co, 'Object'), Scale=19.0); add = gr.n('ShaderNodeMath', {'operation': 'MULTIPLY_ADD'}, _0=(v, 0), _1=0.55, _2=(n, 0))
    b = gr.n('ShaderNodeBump', Strength=1.0, Distance=0.010, Height=(add, 0)); plane_y(0, gr.surface(gr.n('ShaderNodeBsdfDiffuse', Color=(gr.ramp((n, 0), [(0.3, (0.05, 0.052, 0.058)), (0.75, (0.16, 0.162, 0.17))]), 0), Roughness=1.0, Normal=(b, 0))), 40)
    P = paper(trans=0.05, color=(0.90, 0.89, 0.87)); a, bb, T = 0.0371, 0.02625, 0.0064; n = 16; tl = T / 2 / n; ca, sa = math.cos(0.42), math.sin(0.42)
    at = lambda lx, y, lz, ox=0.0, oz=0.0: V(ox + lx * ca + lz * sa, y, oz - lx * sa + lz * ca)          # the pack's own axes, turned toward the camera
    for i in range(n):             # the last fold, seen from the side: sixteen bends inside each other, 64 layers at the open end
        r = tl * (i + 0.5); end = a - 0.0004 * i / n + rnd.normal(0, 0.00012); prof = [(end, T / 2 + r)] + [(-r * math.sin(q), T / 2 + r * math.cos(q)) for q in np.linspace(0, math.pi, 22)] + [(end + rnd.normal(0, 0.00012), T / 2 - r)]
        w = bb / 2 + rnd.normal(0, 0.00008); vs = [at(x - 0.024, y + 0.0003, z, -0.006, 0.0) for x, y in prof for z in (-w, w)]
        o = mesh('leaf', vs, [(2 * k, 2 * k + 1, 2 * k + 3, 2 * k + 2) for k in range(len(prof) - 1)], P, True); so = o.modifiers.new('s', 'SOLIDIFY'); so.thickness = tl * 0.80; so.offset = 0
    st = solid('steel', '#c6c9ce', 0.26, metal=1.0); ch = solid('mark', '#0b0c0f', 0.5); ox, oz = 0.0205, -0.001; W2, TH = 0.013, 0.0008
    def slab(x0, x1, y0, y1, z0, z1, m): return mesh('m', [at(x, y, z, ox, oz) for z in (z0, z1) for y in (y0, y1) for x in (x0, x1)], [(0, 2, 3, 1), (4, 5, 7, 6), (0, 1, 5, 4), (2, 6, 7, 3), (0, 4, 6, 2), (1, 3, 7, 5)], m)
    slab(-W2 / 2, W2 / 2, 0, 0.040, -TH / 2, TH / 2, st)
    for i in range(1, 39): slab(-W2 / 2, -W2 / 2 + (0.0062 if i % 10 == 0 else 0.0048 if i % 5 == 0 else 0.0032), 0.001 * i - 0.00006, 0.001 * i + 0.00006, TH / 2, TH / 2 + 0.00003, ch)
    for k in (1, 2, 3): p_ = at(0.0032, 0.010 * k, TH / 2 + 0.00006, ox, oz); text(str(k * 10), 0.0034, p_, ch, (math.pi / 2, 0, 0.42))
    mo = Mat('moon'); mc = mo.n('ShaderNodeTexCoord'); n1 = mo.n('ShaderNodeTexNoise', Vector=(mc, 'Object'), Scale=0.62, Detail=12.0, Roughness=0.62); vs_ = [mo.n('ShaderNodeTexVoronoi', {'feature': 'SMOOTH_F1'}, Vector=(mc, 'Object'), Scale=k) for k in (2.2, 5.0, 11.0)]; hh = (n1, 0)
    for q, k in zip(vs_, (0.55, 0.35, 0.2)): r = mo.ramp((q, 0), [(0.0, (0, 0, 0)), (0.16, (0.15,) * 3), (0.22, (1, 1, 1)), (0.34, (0.72,) * 3)]); hh = (mo.n('ShaderNodeMath', {'operation': 'MULTIPLY_ADD'}, _0=(r, 0), _1=k, _2=hh), 0)
    mb = mo.n('ShaderNodeBump', Strength=0.55, Distance=0.10, Height=hh); mm = mo.surface(mo.n('ShaderNodeBsdfDiffuse', Color=(mo.ramp((n1, 0), [(0.36, (0.10, 0.10, 0.105)), (0.60, (0.38, 0.37, 0.36))]), 0), Roughness=1.0, Normal=(mb, 0)))
    c = V(-1.55, 3.10, -16.0); R = 2.1; grid(lambda u, v: c + Vector((math.cos(u * 2 * math.pi) * math.sin(v * math.pi), math.sin(u * 2 * math.pi) * math.sin(v * math.pi), math.cos(v * math.pi))) * R, 128, 96, 'moon', mm)
    em = Mat('star'); sm = em.surface(em.n('ShaderNodeEmission', Color=(0.85, 0.92, 1.0), Strength=5.0)); pts, fs = [], []
    for i in range(520):
        p = V(rnd.uniform(-17, 17), rnd.uniform(0.1, 14), -30); r = 0.007 * rnd.pareto(2.2) + 0.006; r = min(r, 0.035); k = len(pts); pts += [p + Vector((-r, 0, 0)), p + Vector((0, 0, r)), p + Vector((r, 0, 0)), p + Vector((0, 0, -r))]; fs.append((k, k + 1, k + 2, k + 3))
    mesh('stars', pts, fs, sm); sun(V(-0.78, 0.30, 0.10), 9.0, (1.0, 0.95, 0.88), 0.4); world((0.35, 0.5, 1.0), 0.012); light('AREA', V(0.25, 0.10, 0.20), V(0, 0, 0), 0.02, (0.6, 0.75, 1.0), size=0.2)
    look(V(0.012, 0.0160, 0.150), V(0.004, 0.0200, 0.0), 24, dof=0.150, f=180)

{1: c1, 2: c2, 3: c3, 4: c4, 5: c5, 6: c6, 7: c7, 8: c8, 9: c9}[C]()
NEUTRAL = {2: -0.55, 8: -0.35}      # strong colours: AgX would wash the yellow and the red out
render(out, W, H, SPP, exposure=arg('ev', {5: 0.2, 7: 0.0, 9: 0.6, **NEUTRAL}.get(C, 0.15)), **(dict(view='Khronos PBR Neutral', look='None') if C in NEUTRAL else {}))
