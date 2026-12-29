"""Shared helpers for AVIVA's offline renders (Blender as a Python module, Cycles on the CPU).
Coordinates are the site's (three.js: x right, y up, z toward the viewer, metres); V() turns them into Blender's.
Setup: python3.13 -m venv v && v/bin/pip install bpy==5.2.6   Run: v/bin/python -I work/render/<scene>.py out.png [options]"""
import bpy, math, sys, os, re, random
import numpy as np
from mathutils import Vector, Matrix, Quaternion
ROOT = os.path.abspath(os.path.join(os.path.dirname(os.path.abspath(__file__)), '..', '..')); SW, SH = 0.210, 0.297; rnd = np.random.default_rng(1)      # a script may set its own

def V(x, y, z): return Vector((x, -z, y))
def arg(name, default):
    for a in sys.argv:
        if a.startswith('--' + name + '='):
            v = a.split('=', 1)[1]
            return type(default)(v) if not isinstance(default, bool) else v not in ('0', 'false')
    return default

def reset():
    bpy.ops.wm.read_factory_settings(use_empty=True)
    s = bpy.context.scene; s.render.engine = 'CYCLES'; s.cycles.device = 'CPU'
    s.world = bpy.data.worlds.new('w'); s.world.use_nodes = True
    return s

def world(color=(1, 1, 1), strength=1.0):
    bg = bpy.context.scene.world.node_tree.nodes['Background']; bg.inputs[0].default_value = (*color, 1); bg.inputs[1].default_value = strength

def render(path, w, h, spp=64, look='AgX - Medium High Contrast', exposure=0.0, view='AgX', bounces=8, exr=False, alpha=False):
    s = bpy.context.scene; r = s.render; c = s.cycles
    r.resolution_x, r.resolution_y, r.resolution_percentage = w, h, 100
    c.samples = spp; c.use_adaptive_sampling = True; c.adaptive_threshold = 0.02
    c.use_denoising = True; c.denoiser = 'OPENIMAGEDENOISE'
    c.max_bounces = bounces; c.diffuse_bounces = min(6, bounces); c.glossy_bounces = 4; c.transmission_bounces = 6; c.caustics_reflective = False; c.caustics_refractive = False
    c.sample_clamp_indirect = 6
    s.view_settings.view_transform = view
    try: s.view_settings.look = look
    except TypeError as e: print('look', e)
    s.view_settings.exposure = exposure
    r.image_settings.file_format = 'OPEN_EXR' if exr else 'PNG'
    r.image_settings.color_mode = 'RGBA' if alpha else 'RGB'; r.image_settings.color_depth = '16'
    r.filepath = path; r.threads_mode = 'AUTO'; r.use_persistent_data = True
    bpy.ops.render.render(write_still=True)

def camera(pos, target, fov_v, aspect, dof=None, fstop=8.0, shift_y=0.0):
    cam = bpy.data.cameras.new('cam'); o = bpy.data.objects.new('cam', cam); bpy.context.scene.collection.objects.link(o)
    o.location = pos; o.rotation_mode = 'QUATERNION'; o.rotation_quaternion = (target - pos).to_track_quat('-Z', 'Y')
    cam.sensor_fit = 'VERTICAL'; cam.angle_y = math.radians(fov_v); cam.shift_y = shift_y; cam.clip_start = 0.005; cam.clip_end = 100
    if dof is not None:
        cam.dof.use_dof = True; cam.dof.focus_distance = dof; cam.dof.aperture_fstop = fstop; cam.dof.aperture_blades = 9
    bpy.context.scene.camera = o
    return o

class Mat:
    """a tiny node helper: m = Mat('name'); m.n('ShaderNodeX', input=value or (node, socket))"""
    def __init__(self, name):
        self.mat = bpy.data.materials.new(name); self.mat.use_nodes = True; self.t = self.mat.node_tree; self.t.nodes.clear()
        self.out = self.t.nodes.new('ShaderNodeOutputMaterial')
    def n(self, kind, props=None, **inp):
        node = self.t.nodes.new(kind)
        for k, v in (props or {}).items(): setattr(node, k, v)
        for k, v in inp.items(): self.set(node, k, v)
        return node
    def set(self, node, k, v):
        key = int(k[1:]) if k[0] == '_' and k[1:].isdigit() else k.replace('__', ' ')
        s = node.inputs[key]
        if isinstance(v, tuple) and len(v) == 2 and hasattr(v[0], 'outputs'): self.t.links.new(v[0].outputs[v[1]], s)
        elif hasattr(v, 'outputs'): self.t.links.new(v.outputs[0], s)
        elif isinstance(v, (tuple, list)) and len(v) == 3 and s.type == 'RGBA': s.default_value = (*v, 1)
        else: s.default_value = v
    def surface(self, node, out=0): self.t.links.new(node.outputs[out], self.out.inputs[0]); return self.mat
    def ramp(self, fac, stops):
        r = self.n('ShaderNodeValToRGB'); self.set(r, 'Fac', fac); e = r.color_ramp.elements
        while len(e) < len(stops): e.new(0.5)
        for i, (p, c) in enumerate(stops): e[i].position = p; e[i].color = (*c, 1) if len(c) == 3 else c
        return r

def srgb(h):
    h = h.lstrip('#'); c = [int(h[i:i + 2], 16) / 255 for i in (0, 2, 4)]
    return tuple(x / 12.92 if x <= 0.04045 else ((x + 0.055) / 1.055) ** 2.4 for x in c)

def paper(name='paper', color=(0.86, 0.855, 0.84), trans=0.28, scale=1.0, bump=0.35):
    """uncoated 80 g/m2: diffuse on both faces, light through the sheet, a cloudy formation and a fine tooth"""
    m = Mat(name); co = m.n('ShaderNodeTexCoord')
    cloud = m.n('ShaderNodeTexNoise', Vector=(co, 'Object'), Scale=95.0 * scale, Detail=4.0, Roughness=0.6)
    tooth = m.n('ShaderNodeTexNoise', Vector=(co, 'Object'), Scale=1500.0 * scale, Detail=3.0, Roughness=0.65)
    b = m.n('ShaderNodeBump', Strength=bump, Distance=0.00022, Height=(tooth, 0))
    tone = m.ramp((cloud, 0), [(0.3, tuple(c * 0.985 for c in color)), (0.7, color)])
    d = m.n('ShaderNodeBsdfDiffuse', Color=(tone, 0), Roughness=0.4, Normal=(b, 0))
    through = m.ramp((cloud, 0), [(0.25, (0.62, 0.57, 0.50)), (0.75, (0.86, 0.80, 0.70))])
    t = m.n('ShaderNodeBsdfTranslucent', Color=(through, 0), Normal=(b, 0))
    mix = m.n('ShaderNodeMixShader', _0=trans); m.t.links.new(d.outputs[0], mix.inputs[1]); m.t.links.new(t.outputs[0], mix.inputs[2])
    gl = m.n('ShaderNodeBsdfGlossy', Color=(1, 1, 1), Roughness=0.55, Normal=(b, 0)); fr = m.n('ShaderNodeFresnel', IOR=1.35)
    k = m.n('ShaderNodeMath', {'operation': 'MULTIPLY'}, _0=(fr, 0), _1=0.35)
    mix2 = m.n('ShaderNodeMixShader', _0=(k, 0)); m.t.links.new(mix.outputs[0], mix2.inputs[1]); m.t.links.new(gl.outputs[0], mix2.inputs[2])
    return m.surface(mix2)

def brass(name, rough, col='#d8a24c', grain=None):
    """polished metal, not quite even; grain: the scale of its brushing, e.g. (3, 3, 420) round a turned part"""
    m = Mat(name); co = m.n('ShaderNodeTexCoord'); mp = m.n('ShaderNodeMapping', Vector=(co, 'Object'), Scale=grain or (9, 9, 9))
    n = m.n('ShaderNodeTexNoise', Vector=(mp, 0), Scale=1.0 if grain else 6.0, Detail=5.0); c = srgb(col)
    rr = m.ramp((n, 0), [(0.3, (rough * 0.72,) * 3), (0.75, (rough * 1.35,) * 3)]); tone = m.ramp((n, 0), [(0.25, tuple(x * 0.86 for x in c)), (0.7, c)])
    b = m.n('ShaderNodeBump', Strength=0.10 if grain else 0.03, Distance=0.0003, Height=(n, 0))
    return m.surface(m.n('ShaderNodeBsdfPrincipled', Base__Color=(tone, 0), Metallic=1.0, Roughness=(rr, 0), Normal=(b, 0)))

def mesh(name, verts, faces, mat=None, smooth=False, uvs=None):
    me = bpy.data.meshes.new(name); me.from_pydata([tuple(v) for v in verts], [], faces); me.update()
    if uvs:
        l = me.uv_layers.new(name='uv')
        for poly in me.polygons:
            for li in poly.loop_indices: l.data[li].uv = uvs[me.loops[li].vertex_index]
    o = bpy.data.objects.new(name, me); bpy.context.scene.collection.objects.link(o)
    if mat: me.materials.append(mat)
    if smooth:
        for p in me.polygons: p.use_smooth = True
    return o

def grid(fn, nu, nv, name, mat, smooth=True):
    """a parametric sheet: fn(u, v) -> Blender Vector, u, v in 0..1"""
    vs = [fn(i / nu, j / nv) for j in range(nv + 1) for i in range(nu + 1)]
    fs = [(j * (nu + 1) + i, j * (nu + 1) + i + 1, (j + 1) * (nu + 1) + i + 1, (j + 1) * (nu + 1) + i) for j in range(nv) for i in range(nu)]
    uv = [(i / nu, j / nv) for j in range(nv + 1) for i in range(nu + 1)]
    return mesh(name, vs, fs, mat, smooth, uv)

def box(name, size, loc, mat, bevel=0.0, rot=None, segs=3):
    x, y, z = (s / 2 for s in size)
    vs = [(a, b, c) for a in (-x, x) for b in (-y, y) for c in (-z, z)]
    fs = [(0, 1, 3, 2), (4, 6, 7, 5), (0, 4, 5, 1), (2, 3, 7, 6), (0, 2, 6, 4), (1, 5, 7, 3)]
    o = mesh(name, vs, fs, mat); o.location = loc
    if rot: o.rotation_euler = rot
    if bevel:
        b = o.modifiers.new('b', 'BEVEL'); b.width = bevel; b.segments = segs; b.harden_normals = False
        for p in o.data.polygons: p.use_smooth = True
    return o

def light(kind, loc, target, energy, color=(1, 1, 1), size=1.0, size_y=None, angle=None, spread=None, spot=None, blend=0.5):
    d = bpy.data.lights.new(kind, kind); d.energy = energy; d.color = color
    o = bpy.data.objects.new(kind, d); bpy.context.scene.collection.objects.link(o)
    o.location = loc; o.rotation_mode = 'QUATERNION'; o.rotation_quaternion = (target - loc).to_track_quat('-Z', 'Y')
    if kind == 'AREA':
        d.shape = 'RECTANGLE' if size_y else 'SQUARE'; d.size = size
        if size_y: d.size_y = size_y
        if spread: d.spread = math.radians(spread)
    if kind == 'SUN' and angle: d.angle = math.radians(angle)
    if kind == 'SPOT':
        d.spot_size = math.radians(spot or 40); d.spot_blend = blend; d.shadow_soft_size = size
    return o

# ------------------------------------------------------------------ paper with something on it, handwriting (the site's own hand, EMS Felix; Pillow), pencils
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
