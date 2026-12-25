"""s10, the ring: two blue corners, a stool in each, paper cranes in the stands. ring.py <dir> --light=house|a|b [--w= --spp= --font=], then ring.py <dir> --mix.
Site axes and metres (V() turns them), the eye 0.60 m above the canvas looking 10 deg down (docs/js/ring.js has the same numbers).
Each light is a render of its own, kept linear; --mix adds them up (GAIN), writes ring.png and, small, each light's share of it (ring-mix.png: r house, g a, b b),
so the page can turn either corner's light up and down. The two sheets are the page's: here they only throw their shadows."""
import sys, os; sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from common import *
import numpy as np
D = sys.argv[1]; os.makedirs(D, exist_ok=True); W = arg('w', 1000); SPP = arg('spp', 32); LIGHT = arg('light', 'house'); FONT = arg('font', '')
FX, FY = 0.62, 0.29; H = round(W * FY / FX); EYE, TILT = 0.60, 10.0
CORNER = (0.44, 0.10, -1.65); LEAN, TURN = 9.0, 14.0             # where sheet B stands (A mirrored): foot x, y, z; leaning back, turned to the middle (deg)
RX, ZB, ZF = 0.56, -1.80, 0.35; ROPES = (0.13, 0.245, 0.36)       # the ring: ropes at x = +-RX and z = ZB; the front is behind the eye
BOARD = (0.60, 0.165, 0.625, -1.95); CARD = (0.36, 0.155, 0.418, -1.90)      # width, height, centre y, z: the scoreboard's window, the card with the prompt

if '--mix' in sys.argv:
    GAIN = {'house': arg('gh', 1.0), 'a': arg('gs', 1.9), 'b': arg('gs', 1.9)}; P = {}
    for k in GAIN:
        im = bpy.data.images.load(f'{D}/ring-{k}.exr'); w, h = im.size; a = np.empty(w * h * 4, np.float32); im.pixels.foreach_get(a); P[k] = a.reshape(h, w, 4)[..., :3] * GAIN[k]
    from scipy.ndimage import gaussian_filter
    full = sum(P.values()); hot = np.clip(full - 1.5, 0, 12); full = full + sum(k * np.dstack([gaussian_filter(hot[..., c], w * r) for c in range(3)]) for k, r in ((0.22, 0.0022), (0.22, 0.008), (0.20, 0.030)))      # the bulbs glow
    s = bpy.context.scene; s.view_settings.view_transform = 'AgX'; s.view_settings.look = 'AgX - Medium High Contrast'; s.view_settings.exposure = arg('ev', 0.0)
    im = bpy.data.images.new('full', w, h, float_buffer=True); im.colorspace_settings.name = 'Linear Rec.709'; im.pixels.foreach_set(np.dstack([full, np.ones((h, w))]).astype(np.float32).ravel())
    s.render.image_settings.file_format = 'PNG'; s.render.image_settings.color_mode = 'RGB'; s.render.image_settings.color_depth = '16'; im.save_render(f'{D}/ring.png', scene=s)
    from PIL import Image
    lum = lambda x: (x * (0.3, 0.6, 0.1)).sum(-1); t = lum(full) + 1e-5; mix = np.dstack([lum(P[k]) / t for k in ('house', 'a', 'b')])[::-1]
    Image.fromarray((np.sqrt(np.clip(mix, 0, 1)) * 255 + 0.5).astype(np.uint8)).resize((700, round(700 * h / w)), Image.LANCZOS).save(f'{D}/ring-mix.png'); print('mixed', w, h); sys.exit()

s = reset(); rnd = np.random.default_rng(11); INK, DEEP, CREAM = srgb('#2a2599'), srgb('#14114f'), (0.70, 0.655, 0.55)

# ---- the canvas: stretched cotton, printed in ink: a border, an A and a B in the corners, the name in the middle
from PIL import Image, ImageDraw, ImageFont
tw, th, z0, z1 = 3000, 2400, ZB - 0.06, ZB + 0.90; mm = tw / (2 * (RX + 0.06)); pr = Image.new('L', (tw, th), 0); dr = ImageDraw.Draw(pr)
px = lambda x, z: ((x + RX + 0.06) * mm, (z - z0) / (z1 - z0) * th)
b = 0.052; dr.rectangle((*px(-RX - 0.06, z0), *px(RX + 0.06, z1)), fill=255); dr.rectangle((*px(-RX + b, ZB + b), *px(RX - b, z1 + 1)), fill=0)
def word(t, x, z, size, stretch=1.0):
    f = ImageFont.truetype(FONT, 700); l, t0, r, b0 = f.getbbox(t); g = Image.new('L', (r - l, b0 - t0), 0); ImageDraw.Draw(g).text((-l, -t0), t, font=f, fill=255)
    h = size * stretch * th / (z1 - z0); w = (r - l) / (b0 - t0) * size * mm; g = g.resize((round(w), round(h)), Image.LANCZOS); cx, cz = px(x, z); pr.paste(255, (round(cx - w / 2), round(cz - h / 2)), g)
if FONT: word('A', -0.40, -1.415, 0.075, 1.5); word('B', 0.40, -1.415, 0.075, 1.5); word('AVIVA', 0, -1.60, 0.075, 1.7)
pr.save(f'{D}/print.png'); img = bpy.data.images.load(f'{D}/print.png'); img.colorspace_settings.name = 'Non-Color'
m = Mat('canvas'); co = m.n('ShaderNodeTexCoord'); weave = m.n('ShaderNodeTexNoise', Vector=(m.n('ShaderNodeMapping', Vector=(co, 'Object'), Scale=(900, 260, 1)), 0), Scale=1.0, Detail=2.0); weft = m.n('ShaderNodeTexNoise', Vector=(m.n('ShaderNodeMapping', Vector=(co, 'Object'), Scale=(260, 900, 1)), 0), Scale=1.0, Detail=2.0)
stain = m.n('ShaderNodeTexNoise', Vector=(co, 'Object'), Scale=5.5, Detail=8.0, Roughness=0.62); scuff = m.n('ShaderNodeTexNoise', Vector=(m.n('ShaderNodeMapping', Vector=(co, 'Object'), Scale=(16, 24, 1), Rotation=(0, 0, 0.7)), 0), Scale=1.0, Detail=9.0, Roughness=0.72)
tex = m.n('ShaderNodeTexImage', {'image': img, 'extension': 'CLIP'}, Vector=(co, 'UV')); worn = m.n('ShaderNodeMapRange', Value=(scuff, 0), _1=0.30, _2=0.52, _3=0.70, _4=0.98)
ink = m.n('ShaderNodeMath', {'operation': 'MULTIPLY'}, _0=(tex, 0), _1=(worn, 0)); base = m.ramp((stain, 0), [(0.28, (0.33, 0.295, 0.235)), (0.68, (0.47, 0.43, 0.355))])
mx = m.n('ShaderNodeMix', {'data_type': 'RGBA'}); m.t.links.new(ink.outputs[0], mx.inputs[0]); m.t.links.new(base.outputs[0], mx.inputs[6]); mx.inputs[7].default_value = (*INK, 1)
ht = m.n('ShaderNodeMath', {'operation': 'ADD'}, _0=(weave, 0), _1=(weft, 0)); bp = m.n('ShaderNodeBump', Strength=0.5, Distance=0.0008, Height=(ht, 0))
canvas = m.surface(m.n('ShaderNodeBsdfPrincipled', Base__Color=(mx, 2), Roughness=0.82, Sheen__Weight=0.15, Normal=(bp, 0)))
def floor(u, v):
    x = (u - 0.5) * 2 * (RX + 0.06); z = z0 + v * (z1 - z0); e = math.exp(-((abs(x) - RX) ** 2 + (z - ZB) ** 2) / 0.03)
    return V(x, 0.0016 * e * math.sin(60 * (abs(x) + (z - ZB)) + 2 * math.sin(9 * x)) + 0.0006 * math.sin(7 * x + 3 * z), z)
o = grid(floor, 260, 200, 'canvas', canvas); uv = o.data.uv_layers[0].data
for d in uv: d.uv = (d.uv[0], 1 - d.uv[1])
far = Mat('dark'); dark = far.surface(far.n('ShaderNodeBsdfDiffuse', Color=(0.006, 0.006, 0.014))); box('apron', (2 * (RX + 0.06), z1 - z0 + 2, 0.30), V(0, -0.156, (z0 + z1) / 2 + 1), dark, 0.006)

# ---- posts, pads, ropes
def vinyl(name, col, rough=0.34):
    v = Mat(name); c = v.n('ShaderNodeTexCoord'); n = v.n('ShaderNodeTexNoise', Vector=(c, 'Object'), Scale=700.0, Detail=3.0); w = v.n('ShaderNodeTexNoise', Vector=(c, 'Object'), Scale=26.0, Detail=4.0)
    h = v.n('ShaderNodeMath', {'operation': 'MULTIPLY_ADD'}, _0=(w, 0), _1=5.0, _2=(n, 0))
    return v.surface(v.n('ShaderNodeBsdfPrincipled', Base__Color=(*col, 1), Roughness=rough, Coat__Weight=0.15, Coat__Roughness=0.3, Normal=(v.n('ShaderNodeBump', Strength=0.35, Distance=0.0010, Height=(h, 0)), 0)))
blue, cream = vinyl('pad', INK), vinyl('rope', CREAM, 0.5); br = Mat('brass'); brass = br.surface(br.n('ShaderNodeBsdfPrincipled', Base__Color=(0.78, 0.53, 0.22, 1), Metallic=1.0, Roughness=0.24)); st = Mat('steel'); steel = st.surface(st.n('ShaderNodeBsdfPrincipled', Base__Color=(0.62, 0.62, 0.64, 1), Metallic=1.0, Roughness=0.25))
def tube(name, pts, r, mat, res=6):
    cu = bpy.data.curves.new(name, 'CURVE'); cu.dimensions = '3D'; cu.bevel_depth = r; cu.bevel_resolution = res; cu.use_fill_caps = True; sp = cu.splines.new('POLY'); sp.points.add(len(pts) - 1)
    for i, p in enumerate(pts): sp.points[i].co = (*V(*p), 1)
    sp.use_smooth = True; o = bpy.data.objects.new(name, cu); bpy.context.scene.collection.objects.link(o); cu.materials.append(mat); return o
def cyl(name, r, h, at, mat, bevel=0.002, r2=None, n=64):
    bpy.ops.mesh.primitive_cone_add(vertices=n, radius1=r, radius2=r if r2 is None else r2, depth=h, location=V(*at)); o = bpy.context.object; o.name = name; o.data.materials.append(mat)
    for p in o.data.polygons: p.use_smooth = len(p.vertices) == 4
    b = o.modifiers.new('b', 'BEVEL'); b.width = bevel; b.segments = 3; b.limit_method = 'ANGLE'; return o
def sag(a, b, n, d): return [tuple(a[i] + (b[i] - a[i]) * t - (d * 4 * t * (1 - t) if i == 1 else 0) for i in range(3)) for t in (k / n for k in range(n + 1))]
for sx in (-1, 1):
    cyl('post', 0.017, 0.50, (sx * (RX + 0.035), 0.23, ZB - 0.035), steel); bpy.ops.mesh.primitive_uv_sphere_add(segments=48, ring_count=24, radius=0.021, location=V(sx * (RX + 0.035), 0.495, ZB - 0.035)); bpy.context.object.data.materials.append(brass); bpy.ops.object.shade_smooth()
    p = box('cushion', (0.15, 0.05, 0.37), V(sx * (RX - 0.015), 0.265, ZB + 0.015), blue, 0.018, (0, 0, sx * math.radians(38)), segs=6)
    for k, y in enumerate(ROPES):
        tube('side', sag((sx * RX, y, ZB), (sx * RX, y, ZF), 40, 0.004), 0.0098, blue if k == 1 else cream)
        c = cyl('turnbuckle', 0.013, 0.05, (sx * (RX + 0.012), y, ZB - 0.012), steel); c.rotation_euler = (math.radians(90), 0, sx * math.radians(45))
    for z in (-1.42, -0.98): tube('tie', [(sx * RX, ROPES[0] - 0.008, z), (sx * RX, ROPES[2] + 0.004, z)], 0.0032, cream); [cyl('knot', 0.0122, 0.012, (sx * RX, y - 0.002, z), cream).__setattr__('rotation_euler', (math.radians(90), 0, 0)) for y in ROPES]
for k, y in enumerate(ROPES): tube('back', sag((-RX, y, ZB), (RX, y, ZB), 40, 0.006), 0.0098, blue if k == 1 else cream)
for x in (-0.17, 0.17): tube('tie', [(x, ROPES[0] - 0.012, ZB), (x, ROPES[2] - 0.002, ZB)], 0.0032, cream); [cyl('knot', 0.0122, 0.012, (x, y - 0.005, ZB), cream).__setattr__('rotation_euler', (0, math.radians(90), 0)) for y in ROPES]

# ---- the corners: a stool, and what the seconds keep by it (paper needs an iron and a roll of tape)
for sx in (-1, 1):
    x, y, z = sx * CORNER[0], CORNER[1], CORNER[2] - 0.012
    cyl('seat', 0.066, 0.020, (x, y - 0.010, z), blue, 0.007); cyl('band', 0.0675, 0.007, (x, y - 0.0215, z), steel, 0.001); hoop = []
    for k in range(4):
        a = math.radians(45 + 90 * k); tube('leg', [(x + 0.046 * math.cos(a), y - 0.022, z + 0.046 * math.sin(a)), (x + 0.070 * math.cos(a), 0.002, z + 0.070 * math.sin(a))], 0.0042, steel); cyl('foot', 0.0068, 0.008, (x + 0.070 * math.cos(a), 0.004, z + 0.070 * math.sin(a)), dark, 0.001)
    tube('hoop', [(x + 0.0615 * math.cos(t / 48 * 2 * math.pi), 0.030, z + 0.0615 * math.sin(t / 48 * 2 * math.pi)) for t in range(49)], 0.0026, steel)
    q = grid(lambda u, v: V(0, 0, 0), 1, 1, 'stand-in', paper('p' + str(sx))); a, t = math.radians(LEAN), -sx * math.radians(TURN)
    for i, vt in enumerate(q.data.vertices):
        u, w = (i % 2 - 0.5) * 0.21, (i // 2) * 0.297; lx, ly, lz = u, w * math.cos(a), -w * math.sin(a); vt.co = V(sx * CORNER[0] + lx * math.cos(t) + lz * math.sin(t), CORNER[1] + ly, CORNER[2] - lx * math.sin(t) + lz * math.cos(t))
    q.visible_camera = False
# the iron: a sole, a body that follows it, a handle
def iron(cx, cz, yaw, k=1.0):
    n = 40; prof = [(-0.5 + i / n, 0.23 * (1 - max(0, (i / n - 0.12) / 0.88) ** 2.1) ** 0.62 * min(1, (i / n + 0.02) / 0.06) ** 0.4) for i in range(n + 1)]; L = 0.105 * k; ca, sa = math.cos(yaw), math.sin(yaw)
    def ring(h, f): return [(a * f * L, b * f * L) for a, b in prof] + [(a * f * L, -b * f * L) for a, b in reversed(prof)]
    def loft(name, lv, mat):
        vs, m_ = [], 2 * (n + 1)
        for h, f in lv: vs += [V(cx + a * ca - b * sa, h * k, cz + a * sa + b * ca) for a, b in ring(h, f)]
        fs = [(j * m_ + i, j * m_ + (i + 1) % m_, (j + 1) * m_ + (i + 1) % m_, (j + 1) * m_ + i) for j in range(len(lv) - 1) for i in range(m_)] + [tuple(range(m_ - 1, -1, -1)), tuple((len(lv) - 1) * m_ + i for i in range(m_))]
        o = mesh(name, vs, fs, mat, True); o.data.polygons[-1].use_smooth = o.data.polygons[-2].use_smooth = False; return o
    loft('sole', [(0.001, 1.0), (0.007, 1.0), (0.008, 0.98)], steel); loft('body', [(0.008, 0.94), (0.014, 0.93), (0.026, 0.80), (0.032, 0.66), (0.034, 0.55)], cream)
    P = lambda a, h: (cx + a * k * ca, h * k, cz + a * k * sa); tube('arm', [P(-0.030, 0.032), P(-0.031, 0.052), P(0.022, 0.056), P(0.026, 0.032)], 0.0030, steel); tube('grip', [P(-0.030, 0.056), P(0.0, 0.0595), P(0.020, 0.058)], 0.0072 * k, blue)
iron(-0.255, -1.50, math.radians(205), 0.95)
tp = Mat('tape'); tape = tp.surface(tp.n('ShaderNodeBsdfPrincipled', Base__Color=(0.62, 0.42, 0.16, 1), Roughness=0.25, Coat__Weight=0.5))
o = cyl('tape', 0.034, 0.022, (0.262, 0.011, -1.52), tape, 0.0015, n=96); h = cyl('hole', 0.021, 0.05, (0.262, 0.011, -1.52), cream, 0, n=96); md = o.modifiers.new('h', 'BOOLEAN'); md.object = h; md.operation = 'DIFFERENCE'; h.hide_render = True

# ---- over the ring: the scoreboard's box and the card with the prompt, on chains
def hung(name, w, h, y, z, d, mat, frame, rim):
    box(name, (w + 2 * rim, d, h + 2 * rim), V(0, y, z - d / 2), mat, 0.008)
    for a, c, e, f in ((0, h / 2 + rim / 2, w + 2 * rim, rim), (0, -h / 2 - rim / 2, w + 2 * rim, rim), (-w / 2 - rim / 2, 0, rim, h), (w / 2 + rim / 2, 0, rim, h)): box('frame', (e, 0.018, f), V(a, y + c, z + 0.004), frame, 0.0035)
gr = Mat('graphite'); graphite = gr.surface(gr.n('ShaderNodeBsdfPrincipled', Base__Color=(0.030, 0.028, 0.085, 1), Metallic=0.2, Roughness=0.38)); hung('scoreboard', BOARD[0], BOARD[1], BOARD[2], BOARD[3], 0.07, graphite, graphite, 0.022)
bl = Mat('bulb'); bulb = bl.surface(bl.n('ShaderNodeEmission', Color=(1.0, 0.70, 0.36, 1), Strength=arg('bulb', 14.0) if LIGHT == 'house' else 0.0))
for x, y in [(u, sy * (BOARD[1] / 2 + 0.011)) for u in np.linspace(-BOARD[0] / 2 - 0.011, BOARD[0] / 2 + 0.011, 23) for sy in (-1, 1)] + [(sx * (BOARD[0] / 2 + 0.011), v) for v in np.linspace(-BOARD[1] / 2 - 0.011, BOARD[1] / 2 + 0.011, 7)[1:-1] for sx in (-1, 1)]:
    bpy.ops.mesh.primitive_uv_sphere_add(segments=16, ring_count=10, radius=0.0046, location=V(x, BOARD[2] + y, BOARD[3] + 0.015)); bpy.context.object.data.materials.append(bulb)
for x in (-0.24, 0.24): tube('chain', [(x, BOARD[2] + 0.1, BOARD[3] - 0.03), (x, 1.6, BOARD[3] - 0.03)], 0.0035, steel)
card = box('card', (CARD[0], 0.0022, CARD[1]), V(0, CARD[2], CARD[3]), paper('card', (0.80, 0.77, 0.70), 0.05), 0.0006)
for x in (-0.12, 0.12): tube('wire', [(x, CARD[2] + CARD[1] / 2 - 0.007, CARD[3] + 0.0016), (x, BOARD[2] - BOARD[1] / 2 - 0.02, BOARD[3] + 0.012)], 0.0011, brass)

# ---- the stands: dark steps on three sides, and everyone in them folded from one sheet (docs/js/paper/crowd.js has the same bird)
def crane():
    F = []; T = lambda *t: F.append(t); mid = lambda a, b: tuple((p + q) / 2 for p, q in zip(a, b))
    def blade(a, b, tip, w): c = mid(a, b); p, n = (w, c[1], c[2]), (-w, c[1], c[2]); T(a, p, tip); T(p, b, tip); T(b, n, tip); T(n, a, tip)
    Tp, Fp, Bp, Sl, Sr, Bt = (0, 0.25, -0.01), (0, 0.15, 0.17), (0, 0.15, -0.18), (0.095, 0.11, -0.005), (-0.095, 0.11, -0.005), (0, 0, -0.005)
    for t in ((Fp, Tp, Sl), (Tp, Bp, Sl), (Tp, Fp, Sr), (Bp, Tp, Sr), (Fp, Sl, Bt), (Sl, Bp, Bt), (Sr, Fp, Bt), (Bp, Sr, Bt)): T(*t)
    for x in (1, -1): w = (0.45 * x, 0.63, -0.08); T((0, 0.172, 0.13), w, Tp); T(Tp, w, (0, 0.168, -0.15))
    n = (0, 0.66, 0.59); blade((0, 0.18, 0.09), (0, 0.1, 0.16), n, 0.024); blade(n, (0, 0.537, 0.495), (0, 0.43, 0.66), 0.018); blade((0, 0.09, -0.17), (0, 0.18, -0.09), (0, 0.6, -0.65), 0.024)
    vs = [V(*p) for t in F for p in t]; me = bpy.data.meshes.new('crane'); me.from_pydata([tuple(v) for v in vs], [], [(3 * i, 3 * i + 1, 3 * i + 2) for i in range(len(F))]); return me
birds = []
for name, col, share in (('white', (0.82, 0.81, 0.78), 0.80), ('blue', (0.16, 0.18, 0.62), 0.13), ('yellow', (0.86, 0.56, 0.08), 0.07)): me = crane(); me.materials.append(paper(name, col, 0.22, bump=0)); birds.append((me, share))
steps = Mat('steps'); step = steps.surface(steps.n('ShaderNodeBsdfPrincipled', Base__Color=(0.012, 0.012, 0.032, 1), Roughness=0.7)); lamp = Mat('aisle'); aisle = lamp.surface(lamp.n('ShaderNodeEmission', Color=(1.0, 0.62, 0.30, 1), Strength=arg('aisle', 26.0) if LIGHT == 'house' else 0.0))
def stand(place, half, rows, y0, rise, depth, gap):
    """place(s, d, y): s along the row, d outward from the ring"""
    for r in range(rows):
        y = y0 + rise * r; d = depth * r; hw = half + 0.16 * r; a, c = place(-hw, d, y), place(hw, d + depth + 0.02, y - 0.6)
        lo = [min(p, q) for p, q in zip(a, c)]; hi = [max(p, q) for p, q in zip(a, c)]; box('step', (hi[0] - lo[0], hi[2] - lo[2], hi[1] - lo[1]), V(*((p + q) / 2 for p, q in zip(lo, hi))), step, 0.003)
        s_ = -hw + rnd.uniform(0, 0.1)
        while s_ < hw:
            if min(abs(s_ - g) for g in gap) > 0.075 and rnd.random() > 0.04:
                o = bpy.data.objects.new('fan', birds[rnd.choice(3, p=[b[1] for b in birds])][0]); s.collection.objects.link(o); k = 0.118 * rnd.uniform(0.70, 1.25); x, yy, z = place(s_, d + depth * 0.45 + rnd.normal(0, 0.030), y + abs(rnd.normal(0, 0.006))); o.location = V(x, yy, z); o.scale = (k, k, k)
                yaw = math.atan2(0.0 - x, -1.5 - z) + rnd.choice((-1, 1)) * rnd.uniform(0.75, 1.75);      # each watches one of the corners, or a neighbour: heads and tails show o.rotation_euler = (rnd.normal(0, 0.16), rnd.normal(0, 0.16), yaw - math.pi)
            s_ += 0.080 * rnd.uniform(0.55, 1.5)
        for g in gap: bpy.ops.mesh.primitive_uv_sphere_add(segments=10, ring_count=6, radius=0.0042, location=V(*place(g, d + 0.002, y - 0.02))); bpy.context.object.data.materials.append(aisle)
stand(lambda a, d, y: (a, y, -2.12 - d), 1.2, 17, -0.20, 0.088, 0.16, (-0.80, 0.80))
for q in (-1, 1): stand(lambda a, d, y: (q * (0.92 + d), y, -1.25 + a), 1.05, 13, -0.20, 0.088, 0.16, (0.1,))
box('ground', (12, 12, 0.02), V(0, -0.33, -2), dark); mesh('hall', [V(-9, -1, -5.6), V(9, -1, -5.6), V(9, 6, -5.6), V(-9, 6, -5.6)], [(0, 1, 2, 3)], dark)

# ---- the light
def soft(loc, tgt, w, h, e, col, spread=None): o = light('AREA', V(*loc), V(*tgt), e, col, size=w, size_y=h, spread=spread); o.visible_camera = o.visible_glossy = False; return o
if LIGHT == 'house':
    world((0.10, 0.12, 0.50), 0.035); soft((0, 1.9, -1.55), (0, 0, -1.55), 0.5, 0.3, 2.8, (1.0, 0.88, 0.72), 75)                    # the lamps over the ring
    soft((0, 1.9, -4.6), (0, -0.1, -2.6), 4.2, 0.3, 30, (0.30, 0.38, 1.0), 70); [soft((q * 3.0, 1.7, -2.0), (q * 1.2, -0.1, -1.4), 3.0, 0.3, 16, (0.30, 0.38, 1.0), 70) for q in (-1, 1)]      # behind the stands
    soft((0, 1.0, -1.7), (0, 0.1, -3.0), 1.4, 0.2, 8.5, (1.0, 0.80, 0.55)); [soft((q * 0.45, 0.9, -1.3), (q * 1.8, 0.1, -1.4), 1.4, 0.2, 5.5, (1.0, 0.80, 0.55)) for q in (-1, 1)]                                                          # what the ring gives back to the front rows
else:
    world((0, 0, 0), 0.0); sx = -1 if LIGHT == 'a' else 1
    light('SPOT', V(sx * 0.20, 1.80, -0.90), V(sx * 0.42, 0.14, -1.60), 150, (1.0, 0.85, 0.64), size=0.035, spot=27, blend=0.8)
eye = V(0, EYE, 0); t = math.radians(TILT); camera(eye, eye + V(0, -math.sin(t), -math.cos(t)), 2 * math.degrees(math.atan(FY)), FX / FY, dof=1.52, fstop=arg('f', 2.0))
render(f'{D}/ring-{LIGHT}.exr', W, H, SPP, exr=True, view='Raw', look='None'); print('size', W, H)
