"""s14, the ending: a birch wood in the mist, the sun just up behind it. forest.py <out.png> [--pass=beauty|far|mid|near|mask] [--w= --spp=]
Real scale, Blender's axes (z up), the viewer at 1.5 m looking along +y. Layers by distance, so the page can part them: far (the wood, the
ground and the sky), mid (8-16 m) and near (up to 8 m), both on alpha; mask = what the sun shines through (for the rays, see rays.py).
The mist is not simulated: every surface fades with its distance into the colour the mist has in that direction."""
import sys, os; sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from common import *
import numpy as np
out = sys.argv[1]; PASS = arg('pass', 'beauty'); W = arg('w', 1100); SPP = arg('spp', 32); s = reset(); R = np.random.default_rng(arg('seed', 12))
FOV = 30.0; X, B, T = 0.62, -0.30, 0.30; EYE = Vector((0, 0, 1.5)); PITCH = 5.0                    # the frame as tangents; looking up a little: the horizon at two thirds
SUN = Vector((math.sin(math.radians(6.5)) * math.cos(math.radians(9.0)), math.cos(math.radians(6.5)) * math.cos(math.radians(9.0)), math.sin(math.radians(9.0)))).normalized()
SIGMA = arg('sigma', 23.0)

def misty(m, shader):
    """fade a surface into the mist: 1 - exp(-distance / SIGMA), in the mist's colour toward this direction"""
    f = lambda op, *a: (m.n('ShaderNodeMath', {'operation': op}, **{'_%d' % i: v for i, v in enumerate(a)}), 0)
    cam = m.n('ShaderNodeCameraData'); k = f('SUBTRACT', 1.0, f('EXPONENT', f('MULTIPLY', (cam, 'View Distance'), -1 / SIGMA)))
    em = m.n('ShaderNodeEmission', Color=mist(m), Strength=1.0); mx = m.n('ShaderNodeMixShader', _0=k); m.t.links.new(shader.outputs[0], mx.inputs[1]); m.t.links.new(em.outputs[0], mx.inputs[2]); return m.surface(mx)
def mist(m, direction=None):
    f = lambda op, *a: (m.n('ShaderNodeMath', {'operation': op}, **{'_%d' % i: v for i, v in enumerate(a)}), 0)
    if direction is None: g = m.n('ShaderNodeNewGeometry'); direction = m.n('ShaderNodeVectorMath', {'operation': 'SCALE'}, _0=(g, 'Incoming'), Scale=-1.0)
    dt = m.n('ShaderNodeVectorMath', {'operation': 'DOT_PRODUCT'}); m.t.links.new(direction.outputs[0], dt.inputs[0]); dt.inputs[1].default_value = SUN
    z = m.n('ShaderNodeSeparateXYZ', Vector=(direction, 0)); a = f('ARCCOSINE', f('MINIMUM', (dt, 'Value'), 0.99999))
    wide, tight = f('EXPONENT', f('MULTIPLY', f('POWER', a, 1.1), -5.4)), f('EXPONENT', f('MULTIPLY', f('POWER', a, 2.0), -190.0))
    up = m.ramp(f('MULTIPLY_ADD', (z, 'Z'), 1.6, 0.30), [(0.0, (0.060, 0.098, 0.185)), (0.34, (0.110, 0.180, 0.330)), (0.62, (0.050, 0.100, 0.245)), (1.0, (0.018, 0.045, 0.140))])
    def add(c, k, col, st):
        mu = m.n('ShaderNodeMix', {'data_type': 'RGBA', 'blend_type': 'ADD'}); m.t.links.new(k[0].outputs[k[1]], mu.inputs[0]); m.t.links.new(c[0].outputs[c[1]], mu.inputs[6]); mu.inputs[7].default_value = (*(x * st for x in col), 1); return (mu, 2)
    return add(add((up, 0), wide, (1.0, 0.45, 0.13), 1.15), tight, (1.0, 0.76, 0.44), 5.0)

# ------------------------------------------------------------------ materials
def bark():
    m = Mat('birch'); co = m.n('ShaderNodeTexCoord'); a = m.n('ShaderNodeTexNoise', Vector=(m.n('ShaderNodeMapping', Vector=(co, 'Object'), Scale=(5, 5, 46)), 0), Scale=1.0, Detail=5.0, Roughness=0.65); b = m.n('ShaderNodeTexNoise', Vector=(m.n('ShaderNodeMapping', Vector=(co, 'Object'), Scale=(2.2, 2.2, 3.4)), 0), Scale=1.0, Detail=7.0, Roughness=0.7)
    fac = m.n('ShaderNodeMath', {'operation': 'MINIMUM'}, _0=(m.ramp((a, 0), [(0.34, (0, 0, 0)), (0.40, (1, 1, 1))]), 0), _1=(m.ramp((b, 0), [(0.33, (0, 0, 0)), (0.42, (1, 1, 1))]), 0))
    col = m.ramp((fac, 0), [(0.0, (0.028, 0.026, 0.026)), (1.0, (0.60, 0.585, 0.56))]); return misty(m, m.n('ShaderNodeBsdfDiffuse', Color=(col, 0), Roughness=0.8, Normal=(m.n('ShaderNodeBump', Strength=0.5, Distance=0.02, Height=(fac, 0)), 0)))
def leafy(name, c1, c2):
    m = Mat(name); oi = m.n('ShaderNodeTexCoord'); n = m.n('ShaderNodeTexNoise', Vector=(oi, 'Object'), Scale=3.0); col = m.ramp((n, 0), [(0.3, c1), (0.7, c2)]); d = m.n('ShaderNodeBsdfDiffuse', Color=(col, 0)); t = m.n('ShaderNodeBsdfTranslucent', Color=(col, 0)); mx = m.n('ShaderNodeMixShader', _0=0.62); m.t.links.new(d.outputs[0], mx.inputs[1]); m.t.links.new(t.outputs[0], mx.inputs[2]); return misty(m, mx)
BARK, LEAF, GRASS = bark(), leafy('leaf', (0.30, 0.34, 0.05), (0.62, 0.46, 0.07)), leafy('grass', (0.045, 0.075, 0.022), (0.16, 0.17, 0.04)); m = Mat('twig'); TWIG = misty(m, m.n('ShaderNodeBsdfDiffuse', Color=(0.05, 0.04, 0.04)))
def quick(name, v, f, mt, smooth=False):
    """a mesh from numpy arrays: v (n, 3), f (m, k)"""
    me = bpy.data.meshes.new(name); n, k = f.shape; me.vertices.add(len(v)); me.vertices.foreach_set('co', v.astype(np.float32).ravel()); me.loops.add(n * k); me.loops.foreach_set('vertex_index', f.astype(np.int32).ravel()); me.polygons.add(n); me.polygons.foreach_set('loop_start', np.arange(0, n * k, k, dtype=np.int32)); me.update(calc_edges=True)
    if smooth: me.polygons.foreach_set('use_smooth', np.ones(n, bool))
    me.materials.append(mt); o = bpy.data.objects.new(name, me); s.collection.objects.link(o); return o

# ------------------------------------------------------------------ the wood
ground = lambda x, y: 0.10 * np.sin(x * 0.35 + 1) * np.cos(y * 0.22) + 0.05 * np.sin(x * 1.1 + y * 0.7) + 0.035 * np.sin(y * 1.9 - x * 0.6)
LAYER = {'near': [], 'mid': [], 'far': []}; layer = lambda d: 'near' if d < 8 else 'mid' if d < 16 else 'far'
spots = []; tries = 0
while len(spots) < arg('trees', 250) and tries < 30000:
    tries += 1; y = 2.6 + 62 * R.random() ** 1.15; x = R.uniform(-1, 1) * (1.6 + 0.80 * y); d = math.hypot(x, y); az = math.degrees(math.atan2(x, y))
    if any(math.hypot(x - a, y - b) < (0.9 if y < 12 else 1.0) for a, b, _ in spots): continue
    if y < 18 and -7.5 < az < 12: continue                       # a way through, toward the sun; the sheet hangs in it
    if y < 8 and abs(az) < 15: continue
    spots.append((x, y, d))
for x, y, d in spots:
    r0 = R.uniform(0.065, 0.135); H = R.uniform(11, 17); lean = R.normal(0, 0.022, 2); bend = R.normal(0, 0.10, 2); ph = R.uniform(0, 6.28, 2); N, K = 44, 14; t = np.linspace(0, 1, N)[:, None]; z = t * H
    cx = x + lean[0] * z + bend[0] * np.sin(t * 4 + ph[0]) - bend[0] * np.sin(ph[0]); cy = y + lean[1] * z + bend[1] * np.sin(t * 4 + ph[1]) - bend[1] * np.sin(ph[1]); r = r0 * (1 - 0.72 * t) + 0.05 * np.exp(-z / 0.14); a = np.linspace(0, 2 * np.pi, K, endpoint=False)[None, :]; g0 = float(ground(np.float64(x), np.float64(y))) - 0.06
    v = np.stack([cx + r * np.cos(a), cy + r * np.sin(a), np.broadcast_to(z + g0, (N, K))], -1).reshape(-1, 3); i, j = np.meshgrid(np.arange(N - 1), np.arange(K), indexing='ij'); i, j = i.ravel(), j.ravel(); f = np.stack([i * K + j, i * K + (j + 1) % K, (i + 1) * K + (j + 1) % K, (i + 1) * K + j], 1)
    L = layer(d); LAYER[L].append(quick('trunk', v, f, BARK, True))
    # twigs and leaves, only where the frame can see them
    low = max(2.3, 1.5 + d * 0.10); n = int(R.integers(9, 16)) if low < H * 0.9 else 0; lv, tv = [], []
    for _ in range(n):
        if L == 'near' and abs(x / y) < 0.55: break                 # nothing hangs in front of the sheet
        h = R.uniform(low, min(H, low + 6.5)); u = h / H; b0 = np.array([x + lean[0] * h, y + lean[1] * h, h + g0]); az = R.uniform(0, 6.28); ln = R.uniform(0.9, 2.3) * (1.15 - 0.5 * u); q = np.linspace(0, 1, 9)[:, None]
        p = b0 + np.concatenate([np.cos(az) * ln * q, np.sin(az) * ln * q, (0.55 * q - 1.05 * q ** 2.2) * ln], 1) + R.normal(0, 0.025, (9, 3)) * q; wd = 0.010 * (1 - 0.8 * q); sd = np.array([-np.sin(az), np.cos(az), 0]); tv.append(np.concatenate([p - sd * wd, p + sd * wd, p - np.array([0, 0, 1]) * wd, p + np.array([0, 0, 1]) * wd], 0))
        m_ = int(R.integers(60, 120)); w = R.random((m_, 1)) ** 0.7; c = b0 + np.concatenate([np.cos(az) * ln * w, np.sin(az) * ln * w, (0.55 * w - 1.05 * w ** 2.2) * ln], 1) + R.normal(0, 1, (m_, 3)) * np.array([0.13, 0.13, 0.20]) - np.array([0, 0, 0.12]); e1 = R.normal(size=(m_, 3)); e1 /= np.linalg.norm(e1, axis=1)[:, None]; e2 = np.cross(e1, R.normal(size=(m_, 3))); e2 /= np.linalg.norm(e2, axis=1)[:, None]; sz = R.uniform(0.020, 0.036, (m_, 1)); lv.append(np.stack([c - e1 * sz, c - e2 * sz * 0.72, c + e1 * sz, c + e2 * sz * 0.72], 1).reshape(-1, 3))
    if lv: v = np.concatenate(lv); LAYER[L].append(quick('leaves', v, np.arange(len(v)).reshape(-1, 4), LEAF))
    if tv:
        v = np.concatenate(tv); fs = [[k * 36 + o + i, k * 36 + o + i + 1, k * 36 + o + 9 + i + 1, k * 36 + o + 9 + i] for k in range(len(tv)) for o in (0, 18) for i in range(8)]; LAYER[L].append(quick('twigs', v, np.array(fs), TWIG))
g = np.linspace(-1, 1, 160); gx, gy = np.meshgrid(g * 60, np.linspace(0, 1, 260) ** 2 * 90 + 0.2); v = np.stack([gx, gy, ground(gx, gy)], -1).reshape(-1, 3); i, j = np.meshgrid(np.arange(259), np.arange(159), indexing='ij'); i, j = i.ravel(), j.ravel()
m = Mat('floor'); co = m.n('ShaderNodeTexCoord'); n = m.n('ShaderNodeTexNoise', Vector=(co, 'Object'), Scale=5.0, Detail=8.0, Roughness=0.7); FLOOR = misty(m, m.n('ShaderNodeBsdfDiffuse', Color=(m.ramp((n, 0), [(0.35, (0.022, 0.030, 0.014)), (0.62, (0.085, 0.070, 0.030))]), 0), Normal=(m.n('ShaderNodeBump', Strength=0.8, Distance=0.06, Height=(n, 0)), 0)))
LAYER['far'].append(quick('floor', v, np.stack([i * 160 + j, i * 160 + j + 1, (i + 1) * 160 + j + 1, (i + 1) * 160 + j], 1), FLOOR, True))
n = arg('grass', 90000); y = 2.2 + 24 * R.random(n) ** 1.5; x = R.uniform(-1, 1, n) * (1.0 + 0.72 * y); h = R.uniform(0.05, 0.20, n) * (0.6 + 0.8 * (np.sin(x * 1.7) * np.sin(y * 1.3 + 2) > -0.2)); a = R.uniform(0, 6.28, n); w = R.uniform(0.0022, 0.0050, n) * (1 + y / 14); le = R.normal(0, 0.45, (n, 2)) * h[:, None]; b0 = np.stack([x, y, ground(x, y) - 0.01], 1); sd = np.stack([np.cos(a), np.sin(a), 0 * a], 1) * w[:, None]
tip = b0 + np.concatenate([le, h[:, None]], 1); md = b0 + np.concatenate([le * 0.35, h[:, None] * 0.6], 1); v = np.stack([b0 - sd, b0 + sd, md + sd * 0.7, tip, md - sd * 0.7], 1).reshape(-1, 3); LAYER['far'].append(quick('grass', v, np.arange(n * 5).reshape(-1, 5), GRASS))

# ------------------------------------------------------------------ light and sky
light('SUN', SUN * 5, Vector((0, 0, 0)), arg('sun', 16.0), (1.0, 0.66, 0.36), angle=1.2)
w = s.world.node_tree; bg = w.nodes['Background']
class WM(Mat):
    def __init__(self, t): self.t = t
wm = WM(w); co = wm.n('ShaderNodeTexCoord'); g_ = wm.n('ShaderNodeVectorMath', {'operation': 'NORMALIZE'}); w.links.new(co.outputs['Generated'], g_.inputs[0]); c = mist(wm, g_); w.links.new(c[0].outputs[c[1]], bg.inputs[0]); bg.inputs[1].default_value = 1.0

show = {'beauty': ['far', 'mid', 'near'], 'far': ['far'], 'mid': ['mid'], 'near': ['near'], 'mask': ['far', 'mid', 'near']}[PASS]
for k, L in LAYER.items():
    for o in L: o.visible_camera = k in show
s.render.film_transparent = PASS in ('mid', 'near')
if PASS == 'mask':                                   # white where the sky near the sun shows between the trees
    e = Mat('black'); blk = e.surface(e.n('ShaderNodeEmission', Color=(0, 0, 0), Strength=0))
    for L in LAYER.values():
        for o in L: o.data.materials.clear(); o.data.materials.append(blk)
p = math.radians(PITCH); fw = Vector((0, math.cos(p), math.sin(p))); hh = T - B; H = round(W * hh / (2 * X))
if PASS == 'beauty': T = math.tan(math.radians(FOV / 2)); X = T * 1536 / 730; B = -T; hh = 2 * T; H = round(W * 730 / 1536)
cam = camera(EYE, EYE + fw, 2 * math.degrees(math.atan(hh / 2)), 2 * X / hh, dof=11.0, fstop=arg('f', 0.9)); cam.data.shift_y = (T + B) / 2 / hh; cam.data.clip_end = 400
render(out, W, H, SPP, exposure=arg('ev', -0.35), alpha=PASS in ('mid', 'near'), bounces=3, view='Standard' if PASS == 'mask' else 'AgX', look='None' if PASS == 'mask' else 'AgX - Medium High Contrast')
q = SUN - fw * SUN.dot(fw); up = Vector((0, -math.sin(p), math.cos(p))); print('size', W, H, 'sun at', round(0.5 + SUN.x / SUN.dot(fw) / (2 * X), 4), round((SUN.dot(up) / SUN.dot(fw) - B) / hh, 4))
