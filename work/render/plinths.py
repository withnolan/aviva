"""s12, the line-up: three plinths of honed black stone. On them AVIVA (one sheet: it stands because it is curved), Notebook Pro (80, wire-bound, standing open) and
Ream Pro Max (500, in its sleeve). plinths.py <out dir> [--pass=main,coil,sheet,still] [--w=3200 --spp=150 --font=<Hanken Grotesk .ttf>].
  main   lineup.png        everything but the single sheet, which is live; on alpha, its shadows on the floor included
  coil   lineup-coil.png   the wire where it passes in front of the leaves (they are live too and turn under it)
  sheet  lineup-sheet.png  what the single sheet's shadow leaves of the light (grey, half white: none)
  still  lineup-still.png  the whole family, for the version without 3D
The frame is docs/js/portrait.js's own: the tops at y = 0, the notebook's plinth at x = 0, the fronts facing +z."""
import sys, os; sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from common import *
import numpy as np
from PIL import Image, ImageDraw, ImageFont
OUT = sys.argv[1]; W = arg('w', 3200); SPP = arg('spp', 150); FONT = arg('font', ''); PASS = arg('pass', 'main').split(','); s = reset(); rnd = np.random.default_rng(4)
TMP = arg('tmp', '/tmp/aviva-render'); os.makedirs(TMP, exist_ok=True); os.makedirs(OUT, exist_ok=True)
# portrait.js: the eye, its pitch, the frame as tangents; the plinths; where each model stands; the leaves
EYE, PITCH, FX, BOT, TOP = (0, 0.4113, 2.4786), -7.5, 0.34, -0.158, 0.112
H, D = 0.17, 0.30; PL = ((-0.47, 0.30), (0.0, 0.46), (0.47, 0.30))
SW, SH = 0.210, 0.297; SHEET = dict(x=-0.47, z=0.012, ry=13, bend=-5.2); BOOK = dict(x=0.0, z=-0.052, n=80, m=30, r0=0.003, coil=0.008, foot=0.002); REAM = dict(x=0.474, z=-0.004, ry=-31, t=0.050, sleeve=0.186)
def leaf(i, m=BOOK['m']):
    """a leaf at rest: its angle at the spine and how much it bends to its free edge (degrees; 0: to the right, 90: at the viewer)"""
    r = 22 * math.exp(-(i - m if i >= m else m - 1 - i) / 3.4); a = 20 + 0.30 * (79 - i) if i >= m else 20 + 0.30 * i
    return (a + 1.25 * r, -0.9 * r) if i >= m else (180 - a - 1.25 * r, 0.9 * r)
f = lambda m, op, *a: (m.n('ShaderNodeMath', {'operation': op}, **{'_%d' % i: v for i, v in enumerate(a)}), 0)
turn = lambda x, z, a: (x * math.cos(a) + z * math.sin(a), -x * math.sin(a) + z * math.cos(a))
F = lambda px: ImageFont.truetype(FONT, px) if FONT else ImageFont.load_default(px)
def image(name, im, color=True):
    p = f'{TMP}/lineup-{name}.png'; im.save(p); t = bpy.data.images.load(p)
    if not color: t.colorspace_settings.name = 'Non-Color'
    return t

# the stone: black, honed, a fine salt of paler grains; dull where it was touched
m = Mat('stone'); co = m.n('ShaderNodeTexCoord'); ob = m.n('ShaderNodeObjectInfo'); at = (m.n('ShaderNodeVectorMath', {'operation': 'ADD'}, _0=(co, 'Object'), _1=(m.n('ShaderNodeVectorMath', {'operation': 'SCALE'}, _0=(ob, 'Location'), Scale=2.7), 0)), 0)
grain = (m.n('ShaderNodeTexNoise', Vector=at, Scale=1150.0, Detail=3.0, Roughness=0.7), 0); cloud = (m.n('ShaderNodeTexNoise', Vector=at, Scale=16.0, Detail=5.0, Roughness=0.62), 0)
salt = (m.ramp(grain, [(0.40, srgb('#141518')), (0.60, srgb('#212226')), (0.74, srgb('#4b4c51'))]), 0); tone = (m.ramp(cloud, [(0.30, (0.80,) * 3), (0.70, (1.18,) * 3)]), 0)
col = m.n('ShaderNodeMix', {'data_type': 'RGBA', 'blend_type': 'MULTIPLY'}); col.inputs[0].default_value = 1.0; m.t.links.new(salt[0].outputs[0], col.inputs[6]); m.t.links.new(tone[0].outputs[0], col.inputs[7])
rough = (m.ramp(cloud, [(0.30, (0.30,) * 3), (0.72, (0.46,) * 3)]), 0)
stone = m.surface(m.n('ShaderNodeBsdfPrincipled', Base__Color=(col, 2), Roughness=rough, Normal=(m.n('ShaderNodeBump', Strength=0.10, Distance=0.0002, Height=grain), 0)))
def plate_mat(img):
    b = Mat('plate'); c = b.n('ShaderNodeTexCoord'); g = b.n('ShaderNodeTexNoise', Vector=(b.n('ShaderNodeMapping', Vector=(c, 'Object'), Scale=(4.0, 900.0, 900.0)), 0), Scale=1.0, Detail=3.0)
    t = b.n('ShaderNodeTexImage', {'image': img}, Vector=(b.n('ShaderNodeUVMap'), 0)); base = srgb('#d9ac62')
    n = b.n('ShaderNodeBump', Strength=1.0, Distance=0.0005, Height=f(b, 'SUBTRACT', 1.0, (t, 0)), Normal=(b.n('ShaderNodeBump', Strength=0.16, Distance=0.0002, Height=(g, 0)), 0))
    return b.surface(b.n('ShaderNodeBsdfPrincipled', Base__Color=(b.ramp((t, 0), [(0.0, base), (1.0, srgb('#2b1f10'))]), 0), Metallic=1.0, Roughness=0.32, Normal=(n, 0)))
gold = brass('gold', 0.27)
for i, name in enumerate(('AVIVA', 'NOTEBOOK PRO', 'REAM PRO MAX')):
    x, w = PL[i]; box('block%d' % i, (w, D, H), V(x, -H / 2, 0), stone, 0.0022, segs=4)
    im = Image.new('L', (2200, 340), 0); d = ImageDraw.Draw(im); d.text((1100, 168), ' '.join(name.replace(' ', '  ')), 255, F(136), anchor='mm')
    for sx in (70, 2130): d.ellipse((sx - 19, 151, sx + 19, 189), fill=150)
    pw, ph, z, y = 0.194, 0.030, D / 2, -0.040; box('plate%d' % i, (pw, 0.0024, ph), V(x, y, z + 0.0010), gold, 0.0008)
    mesh('face%d' % i, [V(x + a * (pw / 2 - 0.001), y + b * (ph / 2 - 0.001), z + 0.00235) for a, b in ((-1, -1), (1, -1), (1, 1), (-1, 1))], [(0, 1, 2, 3)], plate_mat(image('plate%d' % i, im, False)), uvs=[(0, 0), (1, 0), (1, 1), (0, 1)])

# Notebook Pro: 80 leaves on a wire, between two boards; it stands because it is open. Leaf: s runs from the spine out, h up
blue = Mat('board'); cb = blue.n('ShaderNodeTexCoord'); wv = blue.n('ShaderNodeTexNoise', Vector=(cb, 'Object'), Scale=1400.0, Detail=2.0); blue = blue.surface(blue.n('ShaderNodeBsdfPrincipled', Base__Color=srgb('#221d78'), Roughness=0.62, Normal=(blue.n('ShaderNodeBump', Strength=0.3, Distance=0.0002, Height=(wv, 0)), 0)))
page = paper('page', (0.90, 0.895, 0.88), trans=0.26); pm = Mat.__new__(Mat); pm.mat = page; pm.t = page.node_tree; pm.out = next(n for n in pm.t.nodes if n.type == 'OUTPUT_MATERIAL')
uv = pm.n('ShaderNodeSeparateXYZ', _0=(pm.n('ShaderNodeUVMap'), 0)); LOOPS, PITCHY = 34, SH / 35
hx = f(pm, 'LESS_THAN', f(pm, 'ABSOLUTE', f(pm, 'SUBTRACT', (uv, 0), (BOOK['coil'] - BOOK['r0']) / SW)), 0.0021 / SW); hy = f(pm, 'LESS_THAN', f(pm, 'ABSOLUTE', f(pm, 'SUBTRACT', f(pm, 'FRACT', f(pm, 'ADD', f(pm, 'MULTIPLY', (uv, 1), 35.0), 0.5)), 0.5)), 0.24)
last = pm.out.inputs[0].links[0].from_node; hole = pm.n('ShaderNodeMixShader', _0=f(pm, 'MULTIPLY', hx, hy)); pm.t.links.new(last.outputs[0], hole.inputs[1]); pm.t.links.new(pm.n('ShaderNodeBsdfDiffuse', Color=(0.10, 0.095, 0.09)).outputs[0], hole.inputs[2]); pm.surface(hole)
def bent(a, b, r0, w):
    """the plan of a leaf that leaves the spine at angle a and turns by b on its way out: s 0..1 -> x, z"""
    P = [(r0 * math.cos(math.radians(a)), r0 * math.sin(math.radians(a)))]; N = 48
    for k in range(N): t = math.radians(a + b * (k + 0.5) / N); P.append((P[-1][0] + math.cos(t) * w / N, P[-1][1] + math.sin(t) * w / N))
    return lambda s: P[min(N, max(0, round(s * N)))]
def sheet_at(name, a, b, r0, w, y0, h, mat):
    p = bent(a, b, r0, w); return grid(lambda u, v: V(BOOK['x'] + p(u)[0], y0 + v * h, BOOK['z'] + p(u)[1]), 48, 2, name, mat)
leaves = [sheet_at('leaf', *leaf(i), BOOK['r0'], SW, BOOK['foot'], SH, page) for i in range(BOOK['n'])]
for a in (17.2, 162.8): o = sheet_at('cover', a, 0, 0.0022, 0.2135, 0.0, SH + 2 * BOOK['foot'], blue); so = o.modifiers.new('t', 'SOLIDIFY'); so.thickness = 0.0016; so.offset = 0
cu = bpy.data.curves.new('wire', 'CURVE'); cu.dimensions = '3D'; cu.bevel_depth = 0.00058; cu.bevel_resolution = 5; cu.materials.append(gold)
for k in range(LOOPS):
    for dy in (-0.00115, 0.00115):
        sp = cu.splines.new('POLY'); N = 40; sp.points.add(N - 1); sp.use_cyclic_u = True; y = BOOK['foot'] + (k + 1) * PITCHY + dy
        for q in range(N): a = 2 * math.pi * q / N; sp.points[q].co = (*V(BOOK['x'] + BOOK['coil'] * math.cos(a), y, BOOK['z'] + BOOK['coil'] * math.sin(a)), 1)
coil = bpy.data.objects.new('wire', cu); s.collection.objects.link(coil)

# Ream Pro Max: 500 sheets on end, turned to show how many that is, in a blue sleeve, open at the top
e = Mat('edges'); ce = e.n('ShaderNodeTexCoord'); lines = e.n('ShaderNodeTexNoise', Vector=(e.n('ShaderNodeMapping', Vector=(ce, 'Object'), Scale=(14.0, 5200.0, 14.0)), 0), Scale=1.0, Detail=2.0, Roughness=0.7)
edge = e.surface(e.n('ShaderNodeBsdfDiffuse', Color=(e.ramp((lines, 0), [(0.30, (0.40, 0.385, 0.36)), (0.52, (0.80, 0.79, 0.77)), (0.75, (0.90, 0.895, 0.88))]), 0), Normal=(e.n('ShaderNodeBump', Strength=0.8, Distance=0.0003, Height=(lines, 0)), 0)))
ra = math.radians(REAM['ry']); T = REAM['t']; at_ream = lambda x, y, z: (lambda q: V(REAM['x'] + q[0], y, REAM['z'] + q[1]))(turn(x, z, ra))
for k in range(50):                                                                                              # ten sheets at a time, never quite level
    dx, dy = rnd.normal(0, 0.00016, 2); box('ten', (SW, T / 50 * 0.985, SH - 0.0004), at_ream(dx, SH / 2 + abs(dy), -T / 2 + (k + 0.5) * T / 50), edge, rot=(0, 0, ra))
grid(lambda u, v: at_ream((u - 0.5) * SW, v * SH, T / 2 + 0.00012 + 0.0011 * max(0, v - 0.70) ** 2 / 0.09), 8, 20, 'front', paper('front', (0.90, 0.895, 0.88)))
K = 6000; g_ = 0.0014; w_, LN = SW + 2 * g_, REAM['sleeve']; iw, ih = int(w_ * K), int(LN * K); im = Image.new('RGB', (iw, ih), (31, 27, 110)); d = ImageDraw.Draw(im); mg = 88; white = (255, 255, 255)
d.rectangle((0, 40, iw, 52), fill=(241, 240, 236)); d.text((mg - 4, 236), 'AVIVA', white, F(100), anchor='ls'); d.text((iw - mg, 232), 'R E A M   P R O   M A X', white, F(37), anchor='rs'); d.rectangle((mg, 280, iw - mg, 283), fill=white)
d.text((mg - 24, 760), '500', white, F(470), anchor='ls'); d.text((iw - mg, 760), 'sheets', white, F(84), anchor='rs'); d.rectangle((mg, ih - 236, iw - mg, ih - 233), fill=white); d.text((mg, ih - 150), 'A4 · 210 × 297 mm · 80 g/m²', white, F(42), anchor='ls'); d.text((mg, ih - 84), 'Ingredients: paper. Once opened, use within a lifetime.', white, F(40), anchor='ls')
bl = Mat('band'); ti = bl.n('ShaderNodeTexImage', {'image': image('band', im)}, Vector=(bl.n('ShaderNodeUVMap'), 0)); cc = bl.n('ShaderNodeTexCoord'); fib = bl.n('ShaderNodeTexNoise', Vector=(cc, 'Object'), Scale=900.0, Detail=3.0)
band = bl.surface(bl.n('ShaderNodeBsdfPrincipled', Base__Color=(ti, 0), Roughness=0.42, Coat__Weight=0.25, Coat__Roughness=0.3, Normal=(bl.n('ShaderNodeBump', Strength=0.25, Distance=0.0002, Height=(fib, 0)), 0)))
hx_, hz_, r = w_ / 2, T / 2 + g_, 0.0020; arc = [(math.sin(a), math.cos(a)) for a in np.linspace(0, math.pi / 2, 7)]
ring = [(hx_ - r + r * a, hz_ - r + r * b) for a, b in arc] + [(hx_ - r + r * b, -hz_ + r - r * a) for a, b in arc] + [(-hx_ + r - r * a, -hz_ + r - r * b) for a, b in arc] + [(-hx_ + r - r * b, hz_ - r + r * a) for a, b in arc]; ring.append(ring[0]); n = len(ring)
u_of = lambda x, z: min(0.997, max(0.003, (x + hx_) / w_)) if z > hz_ - r * 1.01 else (0.003 if x < 0 else 0.997)
o = mesh('sleeve', [at_ream(x, y, z) for y in (0.0, LN) for x, z in ring], [(i, i + 1, n + i + 1, n + i) for i in range(n - 1)], band, uvs=[(u_of(x, z), v) for v in (0.001, 0.999) for x, z in ring]); so = o.modifiers.new('t', 'SOLIDIFY'); so.thickness = 0.0002

# AVIVA: one sheet, bent round a line that stands upright (glsl.js: bend), so it stands as well
def one(u, v):
    k, q = SHEET['bend'], (u - 0.5) * SW; x, z = turn(math.sin(q * k) / k, (1 - math.cos(q * k)) / k, math.radians(SHEET['ry'])); return V(SHEET['x'] + x, 0.0002 + v * SH, SHEET['z'] + z)
single = grid(one, 60, 4, 'single', paper('single', (0.90, 0.895, 0.88), trans=0.26))

fl = Mat('floor'); floor = mesh('floor', [V(-4, -H, 4), V(4, -H, 4), V(4, -H, -4), V(-4, -H, -4)], [(0, 1, 2, 3)], fl.surface(fl.n('ShaderNodeBsdfDiffuse', Color=(0.60, 0.55, 0.48)))); floor.is_shadow_catcher = True
light('SUN', V(-0.50, 0.62, 0.60) * 3, V(0, 0, 0), arg('sun', 4.7), (1.0, 0.95, 0.87), angle=arg('soft', 2.4))
light('AREA', V(1.7, 0.9, 1.0), V(0.1, 0.05, 0), 5, (0.86, 0.91, 1.0), 1.1); light('AREA', V(-1.5, 0.7, -1.1), V(0, 0.05, 0), 15, (1.0, 0.96, 0.90), 0.5, 1.4); light('AREA', V(1.5, 0.9, -1.3), V(0, 0.05, 0), 15, (0.92, 0.95, 1.0), 0.6, 1.4)
world((0.76, 0.83, 0.95), arg('sky', 0.24))
cam = bpy.data.cameras.new('cam'); o = bpy.data.objects.new('cam', cam); s.collection.objects.link(o); s.camera = o; o.location = V(*EYE); o.rotation_euler = (math.radians(90 + PITCH), 0, 0)
cam.sensor_fit = 'HORIZONTAL'; cam.angle_x = 2 * math.atan(FX); cam.shift_y = (TOP + BOT) / 2 / (2 * FX); cam.clip_start = 0.01
size = lambda w: (w, round(w * (TOP - BOT) / (2 * FX)))
CROP = arg('crop', '')
if CROP: r_ = s.render; r_.use_border = r_.use_crop_to_border = True; r_.border_min_x, r_.border_min_y, r_.border_max_x, r_.border_max_y = map(float, CROP.split(','))
def shoot(name, w, spp, **k): render(f'{OUT}/{name}.png', *size(w), spp, view='AgX', look='AgX - Medium High Contrast', exposure=arg('ev', 0.62), **k)
def seen(obj, camera=True, light=True):
    obj.visible_camera = camera
    for k in ('diffuse', 'glossy', 'transmission', 'shadow'): setattr(obj, 'visible_' + k, light)
s.render.film_transparent = True
def grade(name):
    """white paper comes out of the film's curve grey: the top of the scale is drawn up again (0.88 -> 0.96); the floor's last shade is gone before the frame's edge"""
    p = f'{OUT}/{name}.png'; q = np.asarray(Image.open(p).convert('RGBA')).astype(float) / 255; c = q[..., :3]; t = np.clip((c - 0.55) / 0.37, 0, 1); q[..., :3] = np.clip(c + 0.085 * t * t * (3 - 2 * t), 0, 1); h, w = q.shape[:2]
    x, y = np.arange(w) / w, 1 - np.arange(h) / h; q[..., 3] *= np.clip(np.minimum(x, 1 - x) / 0.05, 0, 1)[None] * np.clip(y / 0.05, 0, 1)[:, None]; Image.fromarray((q * 255 + 0.5).astype(np.uint8), 'RGBA').save(p)
if 'main' in PASS: seen(single, False, False); shoot('lineup', W, SPP, alpha=True); grade('lineup')
if 'sheet' in PASS:
    a = []
    for on in (False, True):
        seen(single, False, on); shoot('_s%d' % on, 900, arg('spp2', 220), alpha=True); q = np.asarray(Image.open(f'{OUT}/_s{int(on)}.png').convert('RGBA')).astype(float) / 255; a.append((q[..., :3] * q[..., 3:] + 0.72 * (1 - q[..., 3:])).mean(-1))
    Image.fromarray((np.clip(a[1] / np.maximum(a[0], 0.02) * 0.5, 0, 1) * 255 + 0.5).astype(np.uint8), 'L').save(f'{OUT}/lineup-sheet.png')
if 'still' in PASS: seen(single); shoot('lineup-still', arg('sw', 1600), SPP, alpha=True); grade('lineup-still')
if 'coil' in PASS:
    seen(single, False, False); black = Mat('black'); black = black.surface(black.n('ShaderNodeEmission', Color=(0, 0, 0), Strength=0.0)); glow = Mat('glow'); glow = glow.surface(glow.n('ShaderNodeEmission', Color=(1, 1, 1), Strength=1.0))
    for ob_ in s.objects:
        if ob_.type in ('MESH', 'CURVE') and ob_ is not floor: ob_.data.materials.clear(); ob_.data.materials.append(glow if ob_ is coil else black)
        if ob_.type == 'LIGHT': ob_.hide_render = True
    floor.hide_render = True; world((0, 0, 0), 0); s.cycles.use_denoising = False
    render(f'{OUT}/lineup-coil.png', *size(W), 48, view='Raw', look='None', exposure=0.0)
    im = Image.open(f'{OUT}/lineup-coil.png').convert('L'); w, h = im.size; x0, y0, x1, y1 = 0.488, 0.44, 0.512, 0.92; im.crop((round(x0 * w), round((1 - y1) * h), round(x1 * w), round((1 - y0) * h))).save(f'{OUT}/lineup-coil.png')      # portrait.js WIRE
