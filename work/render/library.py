"""s13, the research: the paper's pages on a library desk at night, read by somebody with a red pencil. library.py <out.png> --pages=<dir> [--w=3840 --spp=140 --font=<Hanken Grotesk .ttf>]
pages: pdftoppm -r 300 -png docs/research/aviva-a4.pdf <dir>/p. Seen from 62 degrees above, from far away, so the print stays straight; docs/js/library.js shows it, with a reading
glass over it that needs every pixel of the print. The frame is a little larger than the window: it moves with the cursor."""
import sys, os; sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from common import *
import common
from PIL import Image, ImageDraw, ImageFont, ImageFilter, ImageChops
out = sys.argv[1]; W = arg('w', 3840); SPP = arg('spp', 140); FONT = arg('font', ''); PG = arg('pages', ''); TMP = arg('tmp', '/tmp/aviva-render'); os.makedirs(TMP, exist_ok=True)
s = reset(); common.rnd = rnd = np.random.default_rng(11); s.render.film_transparent = False
PITCH, DIST, FX, FY = -62, 1.5, 0.29, 0.124                                      # library.js: the eye, its frame as tangents
K = 2480 / 210; RED = (150, 16, 14); F = lambda px: ImageFont.truetype(FONT, int(px)) if FONT else ImageFont.load_default(int(px))
def load(im, name): p = f'{TMP}/library-{name}.png'; im.save(p); return bpy.data.images.load(p)

# ------------------------------------------------------------------ the pages, and what has been written on them
def pencilled(im, draw):
    """red pencil: strokes that skip where the paper is low"""
    m = Image.new('L', im.size, 0); draw(ImageDraw.Draw(m)); g = np.random.default_rng(3).normal(0, 1, (im.size[1] // 3, im.size[0] // 3)); g = np.asarray(Image.fromarray(g.astype(np.float32)).resize(im.size, Image.BICUBIC)); a = np.asarray(m.filter(ImageFilter.GaussianBlur(1.2))).astype(float) / 255 * np.clip(0.95 + 0.24 * g, 0.35, 1); q = np.asarray(im).astype(float); return Image.fromarray((q * (1 - a[..., None]) + np.array(RED) * a[..., None]).astype(np.uint8))
def page(n): return Image.open(f'{PG}/p-{n}.png').convert('RGB').point(lambda v: max(0, 255 - int((255 - v) * 1.4)))      # a fresh toner: the film takes some of it away again
mm = lambda *a: [v * K for v in a]
def note(d, text, x, y, size=8.4, gap=8.2):
    for i, t in enumerate(text.split('|')): write(d, t, x * K, (y + i * gap) * K, size * K, 8, 255, 1.4)
def swish(d, *pts, w=8): d.line([(x * K, y * K) for x, y in pts], fill=255, width=w, joint='curve')
def curve(a, b, bow, n=24):
    (x0, y0), (x1, y1) = a, b; return [(x0 + (x1 - x0) * t - (y1 - y0) * bow * 4 * t * (1 - t), y0 + (y1 - y0) * t + (x1 - x0) * bow * 4 * t * (1 - t)) for t in np.linspace(0, 1, n)]
def one(d):
    note(d, 'which one|is it?', 88.5, 112); swish(d, *curve((97, 101), (84, 92), 0.12)); swish(d, (87.5, 91), (84, 92), (86, 95.4)); swish(d, *curve((112, 101), (124, 92), -0.12)); swish(d, (120.4, 91.4), (124, 92), (122.4, 95.4))
    note(d, 'a bit|long', 178, 206); swish(d, *curve((176, 188), (176, 236), 0.05))
p1 = pencilled(page(1), one)
stamp = Image.new('L', (int(76 * K), int(26 * K)), 0); d = ImageDraw.Draw(stamp); w, h = stamp.size
for i, q in ((0, 9), (22, 5)): d.rectangle((i + 6, i + 6, w - i - 7, h - i - 7), outline=255, width=q)
d.text((w / 2, h * 0.42), 'WEAK  ACCEPT', 255, F(9.4 * K), anchor='mm'); d.text((w / 2, h * 0.76), 'REVIEWER 2  ·  CONFIDENCE: ABSOLUTE', 255, F(3.0 * K), anchor='mm')
g = np.asarray(Image.fromarray(np.random.default_rng(8).normal(0, 1, (60, 170)).astype(np.float32)).resize(stamp.size, Image.BICUBIC)); stamp = Image.fromarray((np.asarray(stamp) * np.clip(0.80 + 0.34 * g, 0.12, 0.92)).astype(np.uint8)).rotate(7, expand=True, resample=Image.BICUBIC)
p1.paste((44, 40, 142), (int(112 * K), int(238 * K)), stamp)
def six(d): note(d, 'my shirt', 150, 97); swish(d, *curve((163, 90), (170, 80), 0.10)); swish(d, (166.2, 81.6), (170, 80), (171, 84))
def eight(d): swish(d, (107, 113.6), (140, 114.2)); note(d, 'fair.', 141, 147.5); swish(d, *curve((104.5, 141), (104.5, 149), -0.2), w=7)
p6, p8 = pencilled(page(6), six), pencilled(page(8), eight)
p2 = page(2); r = Image.new('L', p2.size, 0); d = ImageDraw.Draw(r); cx, cy = mm(150, 52)
for q, a, b in ((41, 120, 7), (39.4, 70, 12)): d.ellipse((cx - q * K, cy - q * K, cx + q * K, cy + q * K), outline=a, width=b)
r = np.asarray(r.filter(ImageFilter.GaussianBlur(3))).astype(float) / 255; yy, xx = np.mgrid[0:p2.size[1], 0:p2.size[0]]; r *= np.clip(0.55 + 0.6 * np.sin(np.arctan2(yy - cy, xx - cx) * 1.5 + 0.6), 0, 1); q = np.asarray(p2).astype(float); p2 = Image.fromarray((q * (1 - r[..., None] * (1 - np.array((0.55, 0.36, 0.20))))).astype(np.uint8))      # the mug has been here
C = (0.86, 0.852, 0.828)
def lay(im, name, x, z, rot, y, curl=0.004, corner=0.0): return flat_sheet(printed(load(im, name), color=C, trans=0.10, bump=0.25), x, z, math.radians(rot), y, curl, name, corner, 60, 84)
lay(page(5), 'p5', -0.318, -0.062, 9, 0.0006, 0.002); lay(page(3), 'p3', 0.192, -0.085, -13, 0.0008, 0.002); lay(page(7), 'p7', 0.352, -0.060, 4, 0.0010, 0.002); lay(page(4), 'p4', 0.300, -0.075, -16, 0.0020, 0.003); lay(p2, 'p2', -0.052, -0.072, 11, 0.0022, 0.003)
lay(p6, 'p6', 0.296, 0.020, -6, 0.0050, 0.004, 0.012); lay(p1, 'p1', -0.186, 0.018, -3.5, 0.0052, 0.004, 0.006); lay(p8, 'p8', 0.068, 0.030, 4.5, 0.0085, 0.005, 0.016)
st = Image.new('L', (900, 900), 0); d = ImageDraw.Draw(st); [write(d, t, 70, 250 + i * 190, 178, 13, 255, 2.0) for i, t in enumerate(('reviewer 2 is', 'the shredder.', 'be nice.'))]
stick = Image.composite(Image.new('RGB', st.size, (40, 38, 34)), Image.new('RGB', st.size, (245, 207, 62)), st)
def sticky(u, v):
    a = math.radians(-8); px, pz = (u - 0.5) * 0.076, (0.5 - v) * 0.076; return V(-0.312 + px * math.cos(a) + pz * math.sin(a), 0.0068 + 0.012 * max(0, 0.75 - v) ** 2 * (0.7 + 0.5 * u), -0.105 - px * math.sin(a) + pz * math.cos(a))
grid(sticky, 24, 24, 'sticky', printed(load(stick, 'sticky'), color=(1, 1, 1), trans=0.12, bump=0.2))

# ------------------------------------------------------------------ the desk: bottle-green leather let into mahogany, with a gilt line
m = Mat('leather'); co = m.n('ShaderNodeTexCoord'); cell = m.n('ShaderNodeTexVoronoi', {'feature': 'SMOOTH_F1'}, Vector=(co, 'Object'), Scale=620.0); soft = m.n('ShaderNodeTexNoise', Vector=(co, 'Object'), Scale=11.0, Detail=7.0, Roughness=0.62)
hgt = m.n('ShaderNodeMath', {'operation': 'MULTIPLY_ADD'}, _0=(cell, 0), _1=1.0, _2=(m.n('ShaderNodeTexNoise', Vector=(co, 'Object'), Scale=240.0, Detail=4.0), 0))
leather = m.surface(m.n('ShaderNodeBsdfPrincipled', Base__Color=(m.ramp((soft, 0), [(0.28, srgb('#0c2a22')), (0.60, srgb('#13392e')), (0.82, srgb('#1d4a3b'))]), 0), Roughness=(m.ramp((soft, 0), [(0.3, (0.42,) * 3), (0.75, (0.58,) * 3)]), 0), Normal=(m.n('ShaderNodeBump', Strength=0.42, Distance=0.0005, Height=(hgt, 0)), 0)))
m = Mat('mahogany'); co = m.n('ShaderNodeTexCoord'); mp = m.n('ShaderNodeMapping', Vector=(co, 'Object'), Scale=(2.2, 30.0, 30.0)); n = m.n('ShaderNodeTexNoise', Vector=(mp, 0), Scale=3.0, Detail=9.0, Roughness=0.64, Distortion=1.1)
mahogany = m.surface(m.n('ShaderNodeBsdfPrincipled', Base__Color=(m.ramp((n, 0), [(0.28, srgb('#2a0f08')), (0.52, srgb('#4d1f10')), (0.75, srgb('#6d3118'))]), 0), Roughness=0.42, Coat__Weight=0.25, Coat__Roughness=0.30, Normal=(m.n('ShaderNodeBump', Strength=0.10, Distance=0.0003, Height=(n, 0)), 0)))
ZF, XF = 0.176, 0.452
box('leather', (2 * XF, 0.60, 0.002), V(0, -0.001, ZF - 0.30), leather, 0.0008); box('rail', (2.4, 0.20, 0.03), V(0, -0.0147, ZF + 0.1006), mahogany, 0.0012); [box('side', (0.4, 1.2, 0.03), V(q * (XF + 0.2006), -0.0147, -0.30), mahogany, 0.0012) for q in (-1, 1)]
gm = Mat('gilt'); co = gm.n('ShaderNodeTexCoord'); worn = gm.n('ShaderNodeTexNoise', Vector=(co, 'Object'), Scale=260.0, Detail=5.0); gp = gm.n('ShaderNodeBsdfPrincipled', Base__Color=srgb('#d9ac5c'), Metallic=1.0, Roughness=0.34); tr = gm.n('ShaderNodeBsdfTransparent'); mx = gm.n('ShaderNodeMixShader', _0=(gm.ramp((worn, 0), [(0.34, (0, 0, 0)), (0.44, (1, 1, 1))]), 0)); gm.t.links.new(tr.outputs[0], mx.inputs[1]); gm.t.links.new(gp.outputs[0], mx.inputs[2]); gilt = gm.surface(mx)
def strip(x0, z0, x1, z1): mesh('gilt', [V(x0, 0.00008, z0), V(x1, 0.00008, z0), V(x1, 0.00008, z1), V(x0, 0.00008, z1)], [(0, 1, 2, 3)], gilt)
for e, w_ in ((0.010, 0.0016), (0.0140, 0.0006)): strip(-XF + e, ZF - e, XF - e, ZF - e - w_); strip(-XF + e, ZF - e, -XF + e + w_, -0.4); strip(XF - e - w_, ZF - e, XF - e, -0.4)

# ------------------------------------------------------------------ the red pencil, the mug, a clip
import random as _r
pencil(V(-0.052, 0.0128, 0.128), V(0.112, 0.0145, 0.166), '#a8231c')
def lathe(name, prof, at, mt, n=96):
    vs = [V(at[0] + r * math.cos(2 * math.pi * i / n), at[1] + y, at[2] + r * math.sin(2 * math.pi * i / n)) for r, y in prof for i in range(n)]; return mesh(name, vs, [(j * n + i, j * n + (i + 1) % n, (j + 1) * n + (i + 1) % n, (j + 1) * n + i) for j in range(len(prof) - 1) for i in range(n)], mt, True)
at = (0.296, 0.0052, 0.124); enamel = solid('enamel', '#f0ead9', 0.16, coat=1.0, bump=0.05, scale=60.0)
lathe('mug', [(0.0, 0.0), (0.034, 0.0), (0.0375, 0.004), (0.0405, 0.084), (0.0415, 0.0862), (0.0402, 0.0872), (0.0386, 0.0855), (0.0365, 0.010), (0.0, 0.008)], at, enamel); lathe('lip', [(0.0407, 0.0838), (0.0421, 0.0862), (0.0404, 0.0878), (0.0384, 0.0858)], at, solid('lip', '#1f1b6e', 0.2, coat=1.0))
cf = Mat('coffee'); lathe('coffee', [(0.0, 0.061), (0.0372, 0.061), (0.0382, 0.0618)], at, cf.surface(cf.n('ShaderNodeBsdfPrincipled', Base__Color=srgb('#1c0d06'), Roughness=0.03, Coat__Weight=1.0)))
cu = bpy.data.curves.new('clip', 'CURVE'); cu.dimensions = '3D'; cu.bevel_depth = 0.00052; cu.bevel_resolution = 4; cu.materials.append(brass('clipm', 0.2)); sp = cu.splines.new('POLY'); path = []
arc = lambda cx, cy, r, a0, a1: [(cx + r * math.cos(t), cy + r * math.sin(t)) for t in np.linspace(a0, a1, 14)]
path = [(0.0022, 0.004)] + [(0.0022, 0.020)] + arc(-0.0008, 0.020, 0.0030, 0, math.pi) + arc(-0.0002, 0.0030, 0.0036, math.pi, 2 * math.pi) + arc(-0.0008, 0.0245, 0.0042, 0, math.pi) + [(-0.0050, 0.006)]
sp.points.add(len(path) - 1); ca = math.radians(6)
for i, (a, b) in enumerate(path): x, z = a, -(b - 0.012); sp.points[i].co = (*V(0.236 + x * math.cos(ca) - z * math.sin(ca), 0.0125 if b > 0.010 else 0.0118, -0.124 + x * math.sin(ca) + z * math.cos(ca)), 1)
s.collection.objects.link(bpy.data.objects.new('clip', cu))

light('AREA', V(-0.34, 0.66, -0.36), V(-0.02, 0, 0.02), arg('lamp', 3.4), (1.0, 0.82, 0.60), 0.15, spread=96); light('AREA', V(0.9, 0.9, 0.7), V(0, 0, 0), arg('fill', 1.1), (0.62, 0.74, 1.0), 0.8); world((0.45, 0.55, 0.75), arg('sky', 0.05))
cam = bpy.data.cameras.new('cam'); o = bpy.data.objects.new('cam', cam); s.collection.objects.link(o); s.camera = o; a = math.radians(-PITCH); o.location = V(0, DIST * math.sin(a), DIST * math.cos(a)); o.rotation_euler = (math.radians(90 + PITCH), 0, 0)
cam.sensor_fit = 'HORIZONTAL'; cam.angle_x = 2 * math.atan(FX); cam.clip_start = 0.01
if arg('crop', ''): r_ = s.render; r_.use_border = r_.use_crop_to_border = True; r_.border_min_x, r_.border_min_y, r_.border_max_x, r_.border_max_y = map(float, arg('crop', '').split(','))
render(out, W, round(W * FY / FX), SPP, view='AgX', look=arg('look', 'AgX - High Contrast'), exposure=arg('ev', -0.06))
q = np.asarray(Image.open(out).convert('RGB')).astype(float) / 255; t = np.clip((q - 0.55) / 0.37, 0, 1); Image.fromarray((np.clip(q + 0.075 * t * t * (3 - 2 * t), 0, 1) * 255 + 0.5).astype(np.uint8)).save(out)      # plinths.py grade()
