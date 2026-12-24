"""s02, the micrometer: a digital micrometer in a cradle on black granite, ten sheets beside it. bench.py <out.png> [--pass= --light= --w= --spp=]
Bench space (docs/js/bench.js): origin = the bottom edge of the sheet standing in the jaws, x right, y up, z to the viewer.
Passes: beauty | set (everything but the micrometer, which still casts and reflects) | mic (the micrometer alone, on alpha, no moving parts)
| head (the spindle, thimble and ratchet alone, closed on the sheet). Light: key (the studio) | lamp (what the visitor's cursor adds)."""
import sys, os; sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from common import *
import numpy as np
out = sys.argv[1]; W = arg('w', 1100); SPP = arg('spp', 48); PASS = arg('pass', 'beauty'); LIGHT = arg('light', 'key'); SANS = arg('font', '')
s = reset(); rnd = np.random.default_rng(4)
AX, MZ, TOP = 0.022, 0.085, -0.042                 # the measuring axis; the micrometer's plane; the granite's top
OPEN = arg('open', 0.1)                              # mm between the faces
M = lambda x, y, z=0.0: V(x / 1000, AX + y / 1000, MZ + z / 1000)     # micrometer millimetres, the contact point at 0

# ------------------------------------------------------------------ materials
def metal(name, hexc, rough=0.22, turned=0.0, brushed=0.0):
    m = Mat(name); inp = dict(Base__Color=srgb(hexc), Metallic=1.0, Roughness=rough)
    if turned or brushed:
        co = m.n('ShaderNodeTexCoord'); mp = m.n('ShaderNodeMapping', Vector=(co, 'Object'), Scale=(9000, 60, 60) if turned else (60, 9000, 9000)); n = m.n('ShaderNodeTexNoise', Vector=(mp, 0), Scale=1.0, Detail=2.0)
        inp['Normal'] = (m.n('ShaderNodeBump', Strength=turned or brushed, Distance=0.00002, Height=(n, 0)), 0)
    return m.surface(m.n('ShaderNodeBsdfPrincipled', **inp))
def plain(name, hexc, rough=0.5, coat=0.0, bump=0.0, scale=900.0, dist=0.0002, emit=0.0, **kw):
    m = Mat(name); inp = dict(Base__Color=srgb(hexc), Roughness=rough, Coat__Weight=coat, Coat__Roughness=0.08, **kw)
    if emit: inp.update(Emission__Color=srgb(hexc), Emission__Strength=emit)
    if bump: co = m.n('ShaderNodeTexCoord'); n = m.n('ShaderNodeTexNoise', Vector=(co, 'Object'), Scale=scale, Detail=3.0); inp['Normal'] = (m.n('ShaderNodeBump', Strength=bump, Distance=dist, Height=(n, 0)), 0)
    return m.surface(m.n('ShaderNodeBsdfPrincipled', **inp))
chrome = metal('chrome', '#d6d8dc', 0.16, turned=0.25); satin = metal('satin', '#c3c6cc', 0.30, turned=0.5); carbide = metal('carbide', '#7e8188', 0.12); brass = metal('brass', '#c8a062', 0.22, turned=0.4)
enamel = plain('enamel', '#24398c', 0.34, coat=0.8, bump=0.35, scale=700.0, dist=0.0003); case = plain('case', '#17191f', 0.46, bump=0.25, scale=5000.0, dist=0.00005)
white = plain('white', '#eef0f2', 0.6, emit=0.12); black = plain('black', '#0a0b0d', 0.35); anod = plain('anod', '#121419', 0.34, bump=0.2, scale=6000.0, dist=0.00004, Metallic=0.6)

# ------------------------------------------------------------------ shapes
def sharp(o, deg=35):
    for p in o.data.polygons: p.use_smooth = True
    o.data.set_sharp_from_angle(angle=math.radians(deg)); return o
def lathe(name, prof, mat, n=160, knurl=0.0, ridges=70, pitch=0.0, k0=-1e9, k1=1e9, sub=0):
    """a turned part along the measuring axis: prof = [(x mm, radius mm)]; knurl: a diamond pattern (mm deep) between k0 and k1"""
    P = [prof[0]]
    for a, b in zip(prof, prof[1:]):
        k = max(1, int(abs(b[0] - a[0]) / sub)) if sub else 1; P += [(a[0] + (b[0] - a[0]) * i / k, a[1] + (b[1] - a[1]) * i / k) for i in range(1, k + 1)]
    tri = lambda t: abs((t % 1.0) * 2 - 1); vs = []
    for x, r in P:
        for i in range(n):
            th = 2 * math.pi * i / n; d = 0.0
            if knurl and k0 < x < k1: a = i / n * ridges; d = knurl * (min(tri(a + x * pitch), tri(a - x * pitch)) - 0.5)
            vs.append(M(x, (r + d) * math.sin(th), (r + d) * math.cos(th)))
    fs = [(j * n + i, j * n + (i + 1) % n, (j + 1) * n + (i + 1) % n, (j + 1) * n + i) for j in range(len(P) - 1) for i in range(n)] + [tuple(range(n))[::-1], tuple(range((len(P) - 1) * n, len(P) * n))]
    return sharp(mesh(name, vs, fs, mat), 30 if not knurl else 60)
def bez(p0, p1, p2, p3, n=18): return [tuple((1 - t) ** 3 * p0[i] + 3 * (1 - t) ** 2 * t * p1[i] + 3 * (1 - t) * t * t * p2[i] + t ** 3 * p3[i] for i in (0, 1)) for t in np.linspace(0, 1, n + 1)[1:]]
def plate(name, pts, z0, z1, mat, bevel=1.0):
    """a flat part: its outline (mm) in the micrometer's plane, from z0 to z1, with rounded edges"""
    c = bpy.data.curves.new(name, 'CURVE'); c.dimensions = '2D'; c.fill_mode = 'BOTH'; sp = c.splines.new('POLY'); sp.points.add(len(pts) - 1); sp.use_cyclic_u = True
    for q, (x, y) in zip(sp.points, pts): q.co = (x / 1000, y / 1000, 0, 1)
    c.extrude = ((z1 - z0) / 2 - bevel) / 1000; c.bevel_depth = bevel / 1000; c.bevel_resolution = 4; c.offset = -bevel / 1000; c.materials.append(mat)
    o = bpy.data.objects.new(name, c); s.collection.objects.link(o); o.location = M(0, 0, (z0 + z1) / 2); o.rotation_euler = (math.pi / 2, 0, 0); return o
def rrect(x0, y0, x1, y1, r, n=8):
    return [(cx + r * math.cos(a), cy + r * math.sin(a)) for cx, cy, a0 in ((x1 - r, y1 - r, 0), (x0 + r, y1 - r, 90), (x0 + r, y0 + r, 180), (x1 - r, y0 + r, 270)) for a in np.radians(np.linspace(a0, a0 + 90, n + 1))]
def text(body, size, x, y, z, mat, tilt=0.0, align='CENTER', space=1.0):
    c = bpy.data.curves.new('t', 'FONT'); c.body = body; c.size = size / 1000; c.align_x = align; c.align_y = 'CENTER'; c.space_character = space; c.extrude = 0.00001
    if SANS: c.font = bpy.data.fonts.load(SANS)
    c.materials.append(mat); o = bpy.data.objects.new('t', c); s.collection.objects.link(o); o.location = M(x, y, z); o.rotation_euler = (math.pi / 2 - tilt, 0, 0); return o
def strip(name, x0, x1, a0, a1, r, mat, n=8):
    """a mark on a turned part: from x0 to x1 mm, from angle a0 to a1 (0 = facing the viewer, up is positive)"""
    vs = [M(x, r * math.sin(a), r * math.cos(a)) for a in np.linspace(a0, a1, n + 1) for x in (x0, x1)]; return mesh(name, vs, [(2 * i, 2 * i + 1, 2 * i + 3, 2 * i + 2) for i in range(n)], mat, True)

# ------------------------------------------------------------------ the micrometer
n0 = len(s.objects)
outline = [(-31, 6), (-28, 9.5), (-12, 9.5), (-9, 7), (-9, -9)] + bez((-9, -9), (-9, -24), (-2, -31), (9, -31)) + bez((9, -31), (20, -31), (26, -25), (26, -11)) + [(26, 7.5), (29, 10.5), (46, 10.5), (49, 7.5), (49, -14)] + bez((49, -14), (49, -38), (30, -47.5), (9, -47.5)) + bez((9, -47.5), (-14, -47.5), (-31, -38), (-31, -14))
plate('frame', outline, -4.6, 4.6, enamel, 1.1)
lathe('anvilboss', [(-31.6, 0), (-31.6, 6.2), (-31, 6.8), (-29.5, 6.8)], satin); lathe('anvil', [(-9.5, 3.9), (-7.2, 3.9), (-6.8, 3.2), (-2.0, 3.2)], chrome); lathe('anviltip', [(-2.0, 3.2), (-0.35, 3.2), (-0.05, 2.9), (-0.05, 0)], carbide)
lathe('collar', [(25.6, 0), (25.6, 5.6), (26.4, 6.0), (27.5, 6.0)], satin); lathe('ring', [(48.4, 9.4), (48.4, 10.6), (49, 11.0), (52.6, 11.0), (53.2, 10.6), (53.2, 9.2)], satin); sleeve = lathe('sleeve', [(53.0, 9.2), (96, 9.2), (96, 0)], satin)
S0 = 62.0; A0 = math.radians(28); black_ = black
strip('datum', S0 - 0.6, S0 + 27, A0 - 0.013, A0 + 0.013, 9.225, black_)
for i in range(26):
    strip('tick', S0 + i - 0.11, S0 + i + 0.11, A0, A0 + (0.36 if i % 5 == 0 else 0.24), 9.225, black_)
    if i < 25: strip('half', S0 + i + 0.39, S0 + i + 0.61, A0 - 0.20, A0, 9.225, black_)
for i in (0, 5, 10): a = A0 + 0.52; text(str(i), 3.3, S0 + i, 9.24 * math.sin(a), 9.24 * math.cos(a), black_, a)
plate('lock', rrect(31, 11.2, 43, 15.4, 2.0), -2.6, 2.6, satin, 0.7)
# the readout: a housing let into the frame, a dark window, three buttons
plate('housing', rrect(22.5, -39.0, 65.5, -12.2, 3.6), -4.4, 10.8, case, 1.2); plate('bezel', rrect(25.6, -27.2, 62.4, -14.4, 1.4), 10.2, 11.15, plain('gloss', '#050607', 0.08, coat=1.0), 0.25)
plate('lcd', rrect(27.2, -26.0, 60.8, -15.6, 0.7), 10.9, 11.25, plain('lcd', '#a9b2ab', 0.28, coat=1.0, emit=arg('lcd', 0.5)), 0.05)
for x, c in ((31.0, '#3a3e47'), (44.0, '#3a3e47'), (57.0, '#3a54c4')): plate('button', rrect(x - 4.1, -35.4, x + 4.1, -31.0, 2.1), 10.5, 12.0, plain('btn', c, 0.5), 0.5)
for x, t in ((31.0, 'OFF'), (44.0, 'ZERO'), (57.0, 'HOLD')): text(t, 1.5, x, -29.1, 10.83, white, space=1.15)
text('AVIVA', 4.4, 7.5, -34.3, 4.66, white, space=1.10)
# the cradle: a black anodised block the bow sinks into, with a brass screw
bk = box('cradle', (0.074, 0.050, 0.0215), V(0.009, TOP + 0.0215 / 2, MZ), anod, 0.0022, segs=5)
for z in (-1, 1): box('cheek', (0.034, 0.0060, 0.0085), V(0.009, TOP + 0.0215 + 0.0020, MZ + z * 0.0092), anod, 0.0014, segs=4)
def screw(x, y, z0, z1, r):
    vs, fs, n = [], [], 90
    for z, k in ((z0, 1.0), (z1 - 0.5, 1.0), (z1, 0.9)):
        for i in range(n): a = 2 * math.pi * i / n; rr = r * k * (1 + (0.035 if i % 3 == 0 else -0.02)); vs.append(M(x + rr * math.cos(a), y + rr * math.sin(a), z))
    for j in (0, 1): fs += [(j * n + i, j * n + (i + 1) % n, (j + 1) * n + (i + 1) % n, (j + 1) * n + i) for i in range(n)]
    fs.append(tuple(range(2 * n, 3 * n))); return sharp(mesh('screw', vs, fs, brass), 30)
screw(9, -52.6, 25.0, 31.0, 5.2)
MIC = list(s.objects)[n0:]
# the moving parts, `open` mm from the closed pose
n1 = len(s.objects); q = OPEN
lathe('tip', [(q - 0.05, 0), (q - 0.05, 2.9), (q + 0.25, 3.2), (q + 2.0, 3.2)], carbide); lathe('spindle', [(q + 2.0, 3.2), (q + 30, 3.2)], chrome)
T0 = S0 + q
lathe('bevel', [(T0, 9.24), (T0 + 0.05, 9.42), (T0 + 7.0, 10.9)], satin); lathe('thimble', [(T0 + 7.0, 10.9), (T0 + 15.0, 10.9), (T0 + 15.4, 10.5), (T0 + 16.6, 10.5), (T0 + 17.0, 10.9)], satin)
lathe('grip', [(T0 + 17.0, 10.9), (T0 + 39.0, 10.9), (T0 + 39.8, 10.3), (T0 + 39.8, 6.0)], satin, n=560, knurl=0.62, ridges=70, pitch=1.02, k0=T0 + 17.4, k1=T0 + 38.6, sub=0.16)
lathe('neck', [(T0 + 39.8, 6.2), (T0 + 41.6, 6.2)], chrome); lathe('ratchet', [(T0 + 41.6, 5.8), (T0 + 42.1, 6.9), (T0 + 55.4, 6.9), (T0 + 56.0, 6.3), (T0 + 56.0, 0)], satin, n=420, knurl=0.5, ridges=44, pitch=0.0, k0=T0 + 43.0, k1=T0 + 54.6, sub=0.3)
HEAD = list(s.objects)[n1:]

# ------------------------------------------------------------------ the set: granite, ten sheets, steel blocks far behind, a dark blue room
n2 = len(s.objects)
g = Mat('granite'); co = g.n('ShaderNodeTexCoord'); v = g.n('ShaderNodeTexVoronoi', Vector=(co, 'Object'), Scale=1500.0); nn = g.n('ShaderNodeTexNoise', Vector=(co, 'Object'), Scale=420.0, Detail=5.0, Roughness=0.7)
speck = g.ramp((g.n('ShaderNodeSeparateColor', Color=(v, 'Color')), 0), [(0.0, (0.004, 0.0045, 0.006)), (0.93, (0.009, 0.010, 0.014)), (0.965, (0.035, 0.040, 0.052)), (1.0, (0.13, 0.14, 0.17))]); rr = g.ramp((nn, 0), [(0.35, (0.055,) * 3), (0.7, (0.12,) * 3)])
gm = g.surface(g.n('ShaderNodeBsdfPrincipled', Base__Color=(speck, 0), Roughness=(rr, 0), IOR=1.55))
box('slab', (1.60, 1.10, 0.10), V(0.05, TOP - 0.05, -0.05), gm, 0.004)
wall = Mat('room'); co = wall.n('ShaderNodeTexCoord'); dd = wall.n('ShaderNodeVectorMath', {'operation': 'DISTANCE'}); wall.t.links.new(co.outputs['Object'], dd.inputs[0]); dd.inputs[1].default_value = V(arg('gx', 0.22), 0.30, -1.7)
glow = wall.ramp((wall.n('ShaderNodeMath', {'operation': 'DIVIDE'}, _0=(dd, 'Value'), _1=1.5), 0), [(0.0, srgb('#3a5ca8')), (0.35, srgb('#1d3169')), (0.75, srgb('#0b1430')), (1.0, srgb('#070b18'))])
bw = mesh('room', [V(-5, -1, -1.7), V(5, -1, -1.7), V(5, 3, -1.7), V(-5, 3, -1.7)], [(0, 1, 2, 3)], wall.surface(wall.n('ShaderNodeEmission', Color=(glow, 0), Strength=arg('glow', 0.8))))
P = paper(trans=0.25); cr, sr = math.cos(0.10), math.sin(0.10)
for i in range(10):
    dx, dz, dr = rnd.normal(0, 0.0005, 3); y = TOP + 0.00010 * i + 0.00005
    c, k = math.cos(0.10 + dr * 3), math.sin(0.10 + dr * 3); q4 = [(-0.105, 0.1485), (0.105, 0.1485), (0.105, -0.1485), (-0.105, -0.1485)]
    vs = [V(-0.168 + dx + a * c + b * k, y + h, -0.088 + dz - a * k + b * c) for h in (0, 0.000094) for a, b in q4]; mesh('ply', vs, [(0, 3, 2, 1), (4, 5, 6, 7), (0, 1, 5, 4), (1, 2, 6, 5), (2, 3, 7, 6), (3, 0, 4, 7)], P)
steel = metal('steel', '#cfd2d8', 0.12, brushed=0.2)
for i, h in enumerate((0.012, 0.018, 0.026, 0.036, 0.048)): box('gauge', (0.0095, 0.034, h), V(-0.125 - i * 0.026, TOP + h / 2, -0.44 - 0.010 * i), steel, 0.0006, (0, 0, -0.35))
box('case', (0.26, 0.16, 0.055), V(0.62, TOP + 0.0275, -0.62), plain('walnut', '#5a3420', 0.4, coat=0.4), 0.004, (0, 0, -0.12))
def round_(name, c, r, d, mat, n=72):
    vs = [V(c[0] + r * math.cos(2 * math.pi * i / n), c[1] + r * math.sin(2 * math.pi * i / n), c[2] + z) for z in (-d, 0) for i in range(n)]; return sharp(mesh(name, vs, [(i, (i + 1) % n, n + (i + 1) % n, n + i) for i in range(n)] + [tuple(range(n, 2 * n))], mat))
# a dial indicator on its post, out of focus on the left
dx, dy, dz = 0.37, 0.034, -0.46; round_('dial', (dx, dy, dz), 0.034, 0.020, steel); round_('face', (dx, dy, dz + 0.0006), 0.0295, 0.0005, plain('face', '#e8ebee', 0.4)); box('hand', (0.0012, 0.0008, 0.022), V(dx + 0.006, dy + 0.008, dz + 0.0016), black, 0, (0, 0.6, 0)); box('stem', (0.007, 0.007, 0.030), V(dx, dy - 0.046, dz - 0.010), steel, 0.001)
box('post', (0.014, 0.014, 0.17), V(dx + 0.075, TOP + 0.085, dz - 0.02), steel, 0.003); box('arm', (0.09, 0.010, 0.010), V(dx + 0.035, dy + 0.012, dz - 0.02), steel, 0.002); box('foot', (0.10, 0.10, 0.03), V(dx + 0.075, TOP + 0.015, dz - 0.02), case, 0.004)
SET = list(s.objects)[n2:]

# ------------------------------------------------------------------ light
def soft(loc, tgt, w, h, e, col, vis=True): o = light('AREA', V(*loc), V(*tgt), e, col, size=w, size_y=h); o.visible_camera = False; return o
if LIGHT == 'key':
    soft((0.16, 0.75, -0.16), (0.06, 0, 0.06), 0.60, 0.42, 6.0, (0.90, 0.95, 1.0)); soft((-0.62, 0.20, 0.10), (0.0, 0.0, 0.08), 0.10, 0.80, 3.6, (0.72, 0.84, 1.0)); soft((0.75, 0.32, 0.55), (0.05, 0, 0.08), 0.16, 0.60, 1.5, (1.0, 0.92, 0.82)); soft((-0.30, 0.42, 1.25), (0.02, 0, 0.08), 0.90, 0.55, 9.0, (0.80, 0.88, 1.0))
    world((0.25, 0.38, 0.8), 0.02)
else:
    bw.hide_render = True; soft((-0.16, 0.34, 0.42), (0.02, 0.0, 0.085), 0.09, 0.09, 3.2, (1.0, 0.84, 0.62)); soft((0.34, 0.26, 0.40), (0.06, 0.0, 0.085), 0.07, 0.20, 2.0, (1.0, 0.88, 0.70)); soft((0.02, -0.03, 0.46), (0.02, 0.0, 0.085), 0.55, 0.012, 0.8, (1.0, 0.9, 0.75)); world((0, 0, 0), 0)

if PASS == 'beauty': mesh('sheet', [V(0, 0, 0.105), V(0, 0, -0.105), V(0, 0.297, -0.105), V(0, 0.297, 0.105)], [(0, 1, 2, 3)], P)
vis = {'set': [SET], 'mic': [MIC], 'head': [HEAD]}.get(PASS)
if vis:
    for o in MIC + HEAD + SET: o.visible_camera = any(o in g_ for g_ in vis)
    s.render.film_transparent = PASS != 'set'
if PASS == 'head': sleeve.visible_camera = sleeve.is_holdout = True       # the thimble's open end shows the sleeve in it, not a hole
# ------------------------------------------------------------------ the camera of the site's close-up (docs/js/bench.js SHOT): the contact point at 44 % of the height, 0.36 m away, 10 deg down
DIST, PITCH, SY, FOV = arg('dist', 0.31), -10.0, arg('sy', 0.44), 30.0; t = math.tan(math.radians(FOV / 2)); p = math.radians(PITCH)
fw = (0, math.sin(p), -math.cos(p)); up = (0, math.cos(p), math.sin(p)); off = (0.5 - SY) * 2 * t * DIST
eye = (0.0, AX - fw[1] * DIST - up[1] * off, MZ - fw[2] * DIST - up[2] * off)
X, B, T_ = arg('x', 0.68), -0.31, 0.33; hh = T_ - B; H = round(W * hh / (2 * X))
if PASS == 'beauty' and not arg('plate', 0): X, B, T_ = t * 1536 / 730, -t, t; hh = 2 * t; H = round(W * 730 / 1536)
cam = camera(V(*eye), V(*(e + f for e, f in zip(eye, fw))), 2 * math.degrees(math.atan(hh / 2)), 2 * X / hh, dof=DIST - 0.004, fstop=arg('f', 9.0)); cam.data.shift_y = (T_ + B) / 2 / hh
CROP = {'mic': (0.36, 0.10, 0.36, 0.52), 'head': (0.49, 0.44, 0.31, 0.18)}.get(PASS)          # x, y from the bottom, w, h in the plate
if CROP: r = s.render; r.use_border = r.use_crop_to_border = True; r.border_min_x, r.border_min_y, r.border_max_x, r.border_max_y = CROP[0], CROP[1], CROP[0] + CROP[2], CROP[1] + CROP[3]
render(out, W, H, SPP, exposure=arg('ev', 0.2), alpha=PASS in ('mic', 'head'))
print('size', W, H, 'eye', tuple(round(e, 5) for e in eye))
