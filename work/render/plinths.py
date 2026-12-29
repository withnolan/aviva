"""s12, the family portrait: three blocks of black marble with the three models on them, each at its true thickness. plinths.py <out.png>
[--w=2600 --spp=160 --font=<Hanken Grotesk .ttf>]. One picture on alpha, the shadows on the floor included; docs/js/portrait.js shows it.
The frame is the portrait's own: the tops at y = 0, the middle block at x = 0, the fronts at z = +0.2; the eye is where choreo.js puts it."""
import sys, os; sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from common import *
import numpy as np
from PIL import Image, ImageDraw, ImageFont
out = sys.argv[1]; W = arg('w', 2600); SPP = arg('spp', 160); FONT = arg('font', ''); s = reset(); s.render.film_transparent = True; rnd = np.random.default_rng(4)
TMP = arg('tmp', '/tmp/aviva-render'); os.makedirs(TMP, exist_ok=True)
EYE, PITCH, FX, BOT, TOP = (0, 0.8552, 1.5477), -28, 0.60, -0.24, 0.14                                       # portrait.js VIEW
PL, H, GAP, SW, SH = 0.4, 0.12, 0.12, 0.210, 0.297; X = lambda i: (i - 1) * (PL + GAP)
f = lambda m, op, *a: (m.n('ShaderNodeMath', {'operation': op}, **{'_%d' % i: v for i, v in enumerate(a)}), 0)

# black marble: white veins at two scales, warped, each a thin line where a noise passes its middle; polished
m = Mat('marble'); co = m.n('ShaderNodeTexCoord'); ob = m.n('ShaderNodeObjectInfo'); at = (m.n('ShaderNodeVectorMath', {'operation': 'ADD'}, _0=(co, 'Object'), _1=(m.n('ShaderNodeVectorMath', {'operation': 'SCALE'}, _0=(ob, 'Location'), Scale=2.7), 0)), 0)
def vein(scale, dist, wide, det=4.0):
    n = (m.n('ShaderNodeTexNoise', Vector=at, Scale=scale, Detail=det, Roughness=0.62, Distortion=dist), 0); return (m.ramp(f(m, 'ABSOLUTE', f(m, 'SUBTRACT', n, 0.5)), [(0.0, (1, 1, 1)), (wide, (0.22,) * 3), (wide * 3.4, (0, 0, 0))]), 0)
patch = (m.ramp((m.n('ShaderNodeTexNoise', Vector=at, Scale=5.0, Detail=3.0), 0), [(0.42, (0, 0, 0)), (0.62, (1, 1, 1))]), 0)
v = f(m, 'ADD', f(m, 'MULTIPLY', vein(2.1, 1.5, 0.0052), (m.ramp((m.n('ShaderNodeTexNoise', Vector=at, Scale=8.0, Detail=4.0), 0), [(0.36, (0.10,) * 3), (0.60, (1, 1, 1))]), 0)), f(m, 'MULTIPLY', f(m, 'MULTIPLY', vein(7.5, 0.8, 0.0045), patch), 0.34))
col = m.ramp(v, [(0.0, srgb('#131417')), (0.35, srgb('#44464a')), (1.0, srgb('#dcd9d2'))])
marble = m.surface(m.n('ShaderNodeBsdfPrincipled', Base__Color=(col, 0), Roughness=0.16, Coat__Weight=0.6, Coat__Roughness=0.06))
def brass_mat(img=None):
    b = Mat('brass'); c = b.n('ShaderNodeTexCoord'); g = b.n('ShaderNodeTexNoise', Vector=(b.n('ShaderNodeMapping', Vector=(c, 'Object'), Scale=(4.0, 900.0, 900.0)), 0), Scale=1.0, Detail=3.0)
    base, nor = srgb('#d9ac62'), (b.n('ShaderNodeBump', Strength=0.18, Distance=0.0002, Height=(g, 0)), 0); kw = dict(Base__Color=base, Metallic=1.0, Roughness=0.27, Normal=nor)
    if img:
        t = b.n('ShaderNodeTexImage', {'image': img}, Vector=(b.n('ShaderNodeUVMap'), 0)); kw['Base__Color'] = (b.ramp((t, 0), [(0.0, base), (1.0, srgb('#2b1f10'))]), 0); kw['Roughness'] = 0.34
        kw['Normal'] = (b.n('ShaderNodeBump', Strength=1.0, Distance=0.0005, Height=f(b, 'SUBTRACT', 1.0, (t, 0)), Normal=nor), 0)
    return b.surface(b.n('ShaderNodeBsdfPrincipled', **kw))
def image(name, im, color=True):
    p = f'{TMP}/plinth-{name}.png'; im.save(p); t = bpy.data.images.load(p)
    if not color: t.colorspace_settings.name = 'Non-Color'
    return t
F = lambda px: ImageFont.truetype(FONT, px) if FONT else ImageFont.load_default(px)
for i, name in enumerate(('AVIVA', 'AVIVA NOTEBOOK PRO', 'AVIVA REAM PRO MAX')):
    box('block%d' % i, (PL, PL, H), V(X(i), -H / 2, 0), marble, 0.0035, segs=5)
    im = Image.new('L', (2000, 300), 0); d = ImageDraw.Draw(im); font = F(104); t = ' '.join(name.replace(' ', '  ')); d.text((1000, 146), t, 255, font, anchor='mm')
    for sx in (60, 1940): d.ellipse((sx - 17, 133, sx + 17, 167), fill=150)
    w, h, z = 0.206, 0.031, PL / 2; mat = brass_mat(image('plate%d' % i, im, False)); box('plate%d' % i, (w, 0.0024, h), V(X(i), -0.062, z + 0.0010), brass_mat(), 0.0008)
    mesh('face%d' % i, [V(X(i) - w / 2 + 0.001, -0.062 - h / 2 + 0.001, z + 0.00235), V(X(i) + w / 2 - 0.001, -0.062 - h / 2 + 0.001, z + 0.00235), V(X(i) + w / 2 - 0.001, -0.062 + h / 2 - 0.001, z + 0.00235), V(X(i) - w / 2 + 0.001, -0.062 + h / 2 - 0.001, z + 0.00235)], [(0, 1, 2, 3)], mat, uvs=[(0, 0), (1, 0), (1, 1), (0, 1)])

# paper: one sheet that will not lie quite flat; 80 with a wire down their long side; 500 in a blue sleeve, open at the front
top = paper(color=(0.90, 0.895, 0.88))
e = Mat('edges'); ce = e.n('ShaderNodeTexCoord'); lines = e.n('ShaderNodeTexNoise', Vector=(e.n('ShaderNodeMapping', Vector=(ce, 'Object'), Scale=(14.0, 14.0, 5200.0)), 0), Scale=1.0, Detail=2.0, Roughness=0.7)
edge = e.surface(e.n('ShaderNodeBsdfDiffuse', Color=(e.ramp((lines, 0), [(0.30, (0.40, 0.385, 0.36)), (0.52, (0.80, 0.79, 0.77)), (0.75, (0.90, 0.895, 0.88))]), 0), Normal=(e.n('ShaderNodeBump', Strength=0.8, Distance=0.0003, Height=(lines, 0)), 0)))
def stack(x, h, n, jit):
    y = 0.0
    for k in range(n):                                                                                       # a few sheets at a time, never quite on top of each other
        dy = h / n; dx, dz = rnd.normal(0, jit, 2) if k < n - 1 else (0, 0); o = box('stack', (SW, SH, dy * 0.985), V(x + dx, y + dy / 2, dz), edge); y += dy
    return y
def sheet(x, y, lift, fn=None):
    def p(u, v):
        a, b = u - 0.5, v - 0.5; c = max(0.0, (u + (1 - v)) - 1.52)                                          # the front right corner
        return V(x + a * SW, y + lift * (0.0042 * abs(2 * a) ** 2.4 + 0.085 * c * c + 0.0011 * (1 + math.sin(5 * u + 3 * v))) + 0.00012, -b * SH)
    return grid(p, 60, 84, 'sheet', top)
sheet(X(0), 0.0002, 1.0)
h = stack(X(1), 0.0080, 16, 0.00018); sheet(X(1), h, 0.35)
cu = bpy.data.curves.new('wire', 'CURVE'); cu.dimensions = '3D'; cu.bevel_depth = 0.00062; cu.bevel_resolution = 4; cu.materials.append(brass_mat())
for k in range(33):
    for dz in (-0.0011, 0.0011):
        z0 = -SH / 2 + 0.0095 + k * (SH - 0.019) / 32 + dz; sp = cu.splines.new('POLY'); N = 28; sp.points.add(N)
        for q in range(N + 1): a = 2 * math.pi * q / N; sp.points[q].co = (*V(X(1) - SW / 2 + 0.0010 + 0.0086 * math.cos(a), 0.0046 + 0.0086 * math.sin(a), z0), 1)
s.collection.objects.link(bpy.data.objects.new('wire', cu))
h = stack(X(2), 0.0500, 50, 0.00016); sheet(X(2), h, 0.0)
K = 6000; e_ = 0.0016; LN = 0.135; w_ = SW + 2 * e_; iw, ih = int(w_ * K), int(LN * K); im = Image.new('RGB', (iw, ih), (31, 27, 110)); d = ImageDraw.Draw(im); q = K / 4000; mg = int(60 * q)
d.rectangle((0, ih - int(34 * q), iw, ih - int(26 * q)), fill=(241, 240, 236)); d.text((mg, int(96 * q)), 'AVIVA', (255, 255, 255), F(int(58 * q)), anchor='ls'); d.text((iw - mg, int(94 * q)), 'R E A M   P R O   M A X', (255, 255, 255), F(int(23 * q)), anchor='rs')
d.rectangle((mg, int(126 * q), iw - mg, int(128 * q)), fill=(255, 255, 255)); d.text((mg - int(8 * q), int(330 * q)), '500', (255, 255, 255), F(int(196 * q)), anchor='ls'); d.text((mg + int(370 * q), int(330 * q)), 'sheets', (255, 255, 255), F(int(46 * q)), anchor='ls')
bl = Mat('band'); ti = bl.n('ShaderNodeTexImage', {'image': image('band', im)}, Vector=(bl.n('ShaderNodeUVMap'), 0)); cc = bl.n('ShaderNodeTexCoord'); fib = bl.n('ShaderNodeTexNoise', Vector=(cc, 'Object'), Scale=900.0, Detail=3.0)
band = bl.surface(bl.n('ShaderNodeBsdfPrincipled', Base__Color=(ti, 0), Roughness=0.42, Coat__Weight=0.25, Coat__Roughness=0.3, Normal=(bl.n('ShaderNodeBump', Strength=0.25, Distance=0.0002, Height=(fib, 0)), 0)))
x0, x1, T, zb, zf = X(2) - w_ / 2, X(2) + w_ / 2, 0.0500 + e_, -SH / 2 - e_, -SH / 2 - e_ + LN; r = 0.0022
prof = [(x0, 0)] + [(x0 + r - r * math.cos(a), T - r + r * math.sin(a)) for a in np.linspace(0, math.pi / 2, 7)] + [(x1 - r + r * math.sin(a), T - r + r * math.cos(a)) for a in np.linspace(0, math.pi / 2, 7)] + [(x1, 0)]      # the sleeve, bent round the ream's edges
vs = [V(x, y, z) for z in (zb, zf) for x, y in prof]; n = len(prof); uv = [(min(1, max(0, (x - x0) / w_)), 0.998 if z == zb else 0.002) for z in (zb, zf) for x, y in prof]
o = mesh('band', vs, [(i, i + 1, n + i + 1, n + i) for i in range(n - 1)], band, uvs=uv); so = o.modifiers.new('t', 'SOLIDIFY'); so.thickness = 0.0002
mesh('back', [V(x0, 0, zb), V(x1, 0, zb), V(x1, T, zb), V(x0, T, zb)], [(0, 1, 2, 3)], band, uvs=[(0, 0.99)] * 4)

fl = Mat('floor'); floor = mesh('floor', [V(-3, -H, 3), V(3, -H, 3), V(3, -H, -3), V(-3, -H, -3)], [(0, 1, 2, 3)], fl.surface(fl.n('ShaderNodeBsdfDiffuse', Color=(0.55, 0.52, 0.48)))); floor.is_shadow_catcher = True
light('SUN', V(-0.66, 0.60, 0.42) * 3, V(0, 0, 0), 4.4, (1.0, 0.94, 0.86), angle=3.0)
light('AREA', V(-1.5, 1.4, 1.3), V(0, 0, 0), 16, (1.0, 0.97, 0.93), 1.3); light('AREA', V(0.4, 1.5, -1.5), V(0, 0, 0), 26, (0.92, 0.95, 1.0), 1.9, 0.5); light('AREA', V(1.9, 0.7, 0.6), V(0.3, -0.05, 0), 7, (0.86, 0.91, 1.0), 0.9)
world((0.80, 0.84, 0.92), 0.42)
cam = bpy.data.cameras.new('cam'); o = bpy.data.objects.new('cam', cam); s.collection.objects.link(o); s.camera = o; o.location = V(*EYE); o.rotation_euler = (math.radians(90 + PITCH), 0, 0)
cam.sensor_fit = 'HORIZONTAL'; cam.angle_x = 2 * math.atan(FX); cam.shift_y = (TOP + BOT) / 2 / (2 * FX); cam.clip_start = 0.01
render(out, W, round(W * (TOP - BOT) / (2 * FX)), SPP, view='AgX', look='AgX - Medium High Contrast', exposure=arg('ev', 0.55), alpha=True)
