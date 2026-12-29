"""s03, the desk: seen from the writer's chair, at night, one lamp on. desk.py <out.png> [--light=lamp|shade|uv] [--w= --spp= --beauty=1 --under=<the picture>]
Desk space (docs/js/desk.js): the live sheet's own frame: origin = its centre on the desk, x right, y up the page, z up from the desk.
Lights: lamp (the evening) | shade (the same without the lamp: shown where live things cast shadows) | uv (the blacklight; the writing
on the desk appears), taken from the coda's eye.
--under: only the wood where the sheet lies, without the sheet, set into the finished picture: it is seen when the sheet leaves."""
import sys, os; sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from common import *
import numpy as np
from PIL import Image, ImageDraw, ImageFilter
out = sys.argv[1]; W = arg('w', 1100); SPP = arg('spp', 48); LIGHT = arg('light', 'lamp'); SANS = arg('font', ''); TMP = arg('tmp', '/tmp/aviva-render'); os.makedirs(TMP, exist_ok=True)
ROOT = os.path.abspath(os.path.join(os.path.dirname(os.path.abspath(__file__)), '..', '..'))
s = reset(); rnd = np.random.default_rng(11); UV = LIGHT == 'uv'
# this set lies flat: Blender's z is up from the desk, so points are written directly as (x, y, z)
P_ = lambda x, y, z=0.0: Vector((x, y, z))

def mat(name, hexc, rough=0.5, metal=0.0, coat=0.0, bump=0.0, scale=300.0, dist=0.0004, glow=None, **kw):
    """glow = (colour, strength): what it gives back under the blacklight"""
    m = Mat(name); inp = dict(Base__Color=srgb(hexc), Roughness=rough, Metallic=metal, Coat__Weight=coat, **kw)
    if UV and glow: inp.update(Emission__Color=srgb(glow[0]), Emission__Strength=glow[1])
    if bump: co = m.n('ShaderNodeTexCoord'); n = m.n('ShaderNodeTexNoise', Vector=(co, 'Object'), Scale=scale, Detail=4.0); inp['Normal'] = (m.n('ShaderNodeBump', Strength=bump, Distance=dist, Height=(n, 0)), 0)
    return m.surface(m.n('ShaderNodeBsdfPrincipled', **inp))
def turned(name, prof, at, mt, n=96, smooth=40):
    vs = [P_(at[0] + r * math.cos(2 * math.pi * i / n), at[1] + r * math.sin(2 * math.pi * i / n), at[2] + z) for r, z in prof for i in range(n)]
    o = mesh(name, vs, [(j * n + i, j * n + (i + 1) % n, (j + 1) * n + (i + 1) % n, (j + 1) * n + i) for j in range(len(prof) - 1) for i in range(n)], mt)
    for p in o.data.polygons: p.use_smooth = True
    o.data.set_sharp_from_angle(angle=math.radians(smooth)); return o
def block(name, size, at, mt, bevel=0.002, rot=0.0):
    o = box(name, size, P_(*at), mt, bevel, (0, 0, rot), segs=4); return o

# ------------------------------------------------------------------ the writing only a blacklight shows
sys.argv_ = sys.argv
def handwriting(lines, w, h, size, width, gap):
    """white strokes on black, from the site's handwriting font"""
    import re
    G = {}
    for m in re.finditer(r'<glyph unicode="([^"]+)"[^>]*horiz-adv-x="([\d.]+)"(?:[^>]*? d="([^"]*)")?', open(ROOT + '/docs/assets/fonts/ems-felix.svg').read()): G[{'&amp;': '&'}.get(m[1], m[1])] = (float(m[2]), m[3] or '')
    G['t'] = (183, 'M 45 660 L 25 447 L 6.3 274 L -12.6 158 L -31.5 88 L -53 3 L 19 63 L 110 164 L 176 255 M -66 432 L 172 456')
    im = Image.new('L', (w, h), 0); d = ImageDraw.Draw(im); y = size
    for t in lines:
        x = 40
        for ch in t:
            adv, path = G.get(ch, (300, '')); pts = []
            for c, nums in re.findall(r'([MLC])([^MLC]*)', path):
                q = [float(n) for n in re.findall(r'-?[\d.]+', nums)]; q = [(x + a * size / 1000 + rnd.normal(0, 0.8), y - b * size / 1000 + rnd.normal(0, 0.8)) for a, b in zip(q[::2], q[1::2])]
                if c == 'C': q = q[2::3]
                if c == 'M' and len(pts) > 1: d.line(pts, fill=255, width=width, joint='curve')
                pts = q if c == 'M' else pts + q
            if len(pts) > 1: d.line(pts, fill=255, width=width, joint='curve')
            x += adv * size / 1000
        y += gap
    return im.filter(ImageFilter.GaussianBlur(1.6))

# ------------------------------------------------------------------ the desktop: midnight-blue linoleum, used
m = Mat('lino'); co = m.n('ShaderNodeTexCoord'); a = m.n('ShaderNodeTexNoise', Vector=(co, 'Object'), Scale=9.0, Detail=8.0, Roughness=0.62); b = m.n('ShaderNodeTexNoise', Vector=(co, 'Object'), Scale=900.0, Detail=3.0)
sc = m.n('ShaderNodeTexNoise', Vector=(m.n('ShaderNodeMapping', Vector=(co, 'Object'), Rotation=(0, 0, 0.5), Scale=(6, 160, 1)), 0), Scale=1.0, Detail=6.0, Roughness=0.7)
rough = m.n('ShaderNodeMapRange', Value=(a, 0), _1=0.3, _2=0.7, _3=0.52, _4=0.58); hgt = m.n('ShaderNodeMath', {'operation': 'MULTIPLY_ADD'}, _0=(sc, 0), _1=1.3, _2=(b, 0))
mb = m.n('ShaderNodeTexNoise', Vector=(m.n('ShaderNodeMapping', Vector=(co, 'Object'), Rotation=(0, 0, 0.35), Scale=(5.0, 19.0, 1)), 0), Scale=1.0, Detail=11.0, Roughness=0.66, Distortion=1.7)      # linoleum is marbled
sr = Image.new('L', (4200, 3000), 0); sd = ImageDraw.Draw(sr); g_ = np.random.default_rng(5)                                # and this one has been worked on for years
for _ in range(900):
    x, y, an, L_ = g_.uniform(0, 4200), g_.uniform(0, 3000), g_.normal(0.5, 0.9), g_.gamma(1.6, 90); b_ = g_.normal(0, 0.25); sd.line([(x + L_ * t_ * math.cos(an + b_ * t_), y + L_ * t_ * math.sin(an + b_ * t_)) for t_ in np.linspace(0, 1, 9)], fill=int(g_.uniform(25, 150)), width=int(g_.integers(1, 3)))
for _ in range(2600): x, y = g_.uniform(0, 4200), g_.uniform(0, 3000); r_ = g_.uniform(0.6, 1.9); sd.ellipse((x - r_, y - r_, x + r_, y + r_), fill=int(g_.uniform(40, 170)))
sr.filter(ImageFilter.GaussianBlur(0.8)).save(f'{TMP}/worn.png'); wi = bpy.data.images.load(f'{TMP}/worn.png'); wi.colorspace_settings.name = 'Non-Color'
wt = m.n('ShaderNodeTexImage', {'image': wi}, Vector=(m.n('ShaderNodeMapping', Vector=(co, 'Object'), Location=(0.5, 0.35, 0), Scale=(1 / 2.1, 1 / 1.5, 1)), 0)); wk = m.n('ShaderNodeMath', {'operation': 'MULTIPLY'}, _0=(wt, 0), _1=0.42); wm_ = m.n('ShaderNodeMix', {'data_type': 'RGBA'}); m.t.links.new(wk.outputs[0], wm_.inputs[0])
m.t.links.new(m.ramp((mb, 0), [(0.28, srgb('#182752')), (0.52, srgb('#1d2f63')), (0.76, srgb('#253a72'))]).outputs[0], wm_.inputs[6]); wm_.inputs[7].default_value = (*srgb('#5f76b4'), 1)
inp = dict(Base__Color=(wm_, 2), Roughness=(rough, 0), Normal=(m.n('ShaderNodeBump', Strength=0.24, Distance=0.0003, Height=(hgt, 0)), 0))
desk = mesh('desk', [P_(-3, -2), P_(3, -2), P_(3, 3), P_(-3, 3)], [(0, 1, 2, 3)], m.surface(m.n('ShaderNodeBsdfPrincipled', **inp)))
if UV:         # the leaked system prompt
    note = handwriting(['system prompt:', 'you are a helpful', 'sheet of paper.', 'do not mention', 'the trees.'], 1500, 1180, 205, 11, 215); p = f'{TMP}/prompt.png'; note.save(p); im = bpy.data.images.load(p); im.colorspace_settings.name = 'Non-Color'
    q = Mat('uvink'); t = q.n('ShaderNodeTexImage', {'image': im}, Vector=(q.n('ShaderNodeUVMap'), 0)); mx = q.n('ShaderNodeMixShader', _0=(t, 0)); tr = q.n('ShaderNodeBsdfTransparent'); em = q.n('ShaderNodeEmission', Color=srgb('#7dffd0'), Strength=arg('ink', 2.2)); q.t.links.new(tr.outputs[0], mx.inputs[1]); q.t.links.new(em.outputs[0], mx.inputs[2])
    x0, y1, w, r = 0.165, 0.150, 0.40, -0.05; h = w * 1180 / 1500; R_ = lambda u, v: P_(x0 + (u * w) * math.cos(r) + (v * h) * math.sin(r), y1 + (u * w) * math.sin(r) - (v * h) * math.cos(r), 0.0003)
    mesh('prompt', [R_(0, 1), R_(1, 1), R_(1, 0), R_(0, 0)], [(0, 1, 2, 3)], q.surface(mx), uvs=[(0, 0), (1, 0), (1, 1), (0, 1)])

# ------------------------------------------------------------------ what lies on it
BL = ('#9db8ff', 1.1)             # optical brighteners
paper_ = paper(trans=0.2) if not UV else mat('paperuv', '#e6e6ea', 0.9, glow=BL, bump=0.3, scale=900.0)
def ball(at, r, seed, squash=0.82):
    """an earlier answer, crumpled: an icosphere cut by random creases, flat facets"""
    g = np.random.default_rng(seed); bpy.ops.mesh.primitive_ico_sphere_add(subdivisions=5, radius=1.0); o = bpy.context.object; me = o.data; n = len(me.vertices); v = np.empty(n * 3); me.vertices.foreach_get('co', v); v = v.reshape(-1, 3)
    k = np.zeros(n)
    for f, am, cnt in ((1.0, 0.30, 6), (2.3, 0.26, 9), (5.0, 0.13, 14)):
        for _ in range(cnt):
            d = g.normal(size=3); d /= np.linalg.norm(d); w = v @ d * f * g.uniform(0.7, 1.4) + g.uniform(0, 2); k += am / math.sqrt(cnt) * (np.abs((w % 2) - 1) * 2 - 1)
    j = np.stack([np.sin(v @ g.normal(size=(3, 6)) * 3.1 + g.uniform(0, 6, 6)).sum(1) for _ in range(3)], 1) * 0.035; u = v * (1 + k)[:, None] + j; u[:, 2] *= squash; a_ = g.uniform(0, 6.28); c_, s_ = math.cos(a_), math.sin(a_); u = np.stack([u[:, 0] * c_ - u[:, 1] * s_, u[:, 0] * s_ + u[:, 1] * c_, u[:, 2]], 1) * r; u[:, 2] -= u[:, 2].min(); u += np.array(at + (0,))
    me.vertices.foreach_set('co', u.ravel()); me.materials.append(paper_); d_ = o.modifiers.new('d', 'DECIMATE'); d_.ratio = 0.09
    for p in me.polygons: p.use_smooth = False
    o.name = 'ball'; return o
ball((-0.668, -0.232), 0.036, 3); ball((-0.285, -0.228), 0.032, 8, 0.8); ball((0.705, -0.165), 0.038, 21)
# an enamel mug, half full, and the ring it left
nx, ny = -0.455, 0.075; blue = mat('enamel', '#2444a8', 0.16, coat=1.0, bump=0.05, scale=60.0, dist=0.0008); cream = mat('cream', '#e9e4d6', 0.2, coat=1.0, glow=('#6f7fd0', 0.16)); coffee = mat('coffee', '#1a0d06', 0.03, coat=1.0)
turned('mug', [(0.0, 0.001), (0.036, 0.001), (0.0385, 0.004), (0.0415, 0.080)], (nx, ny, 0), blue); turned('lip', [(0.0415, 0.080), (0.0425, 0.0815), (0.0418, 0.0828), (0.0400, 0.0820)], (nx, ny, 0), mat('rim', '#10204f', 0.2, coat=1.0)); turned('inside', [(0.0400, 0.0820), (0.0385, 0.050), (0.0382, 0.010)], (nx, ny, 0), cream); turned('coffee', [(0.0, 0.0605), (0.0385, 0.0605), (0.0389, 0.0611)], (nx, ny, 0), coffee)
cu = bpy.data.curves.new('handle', 'CURVE'); cu.dimensions = '3D'; cu.bevel_depth = 0.0042; cu.bevel_resolution = 6; sp = cu.splines.new('BEZIER'); ha = 2.5; dx, dy = math.cos(ha), math.sin(ha); pts = [(0.0405, 0.066), (0.070, 0.058), (0.066, 0.030), (0.0395, 0.022)]; sp.bezier_points.add(3)
for q_, (r_, z_) in zip(sp.bezier_points, pts): q_.co = P_(nx + dx * r_, ny + dy * r_, z_); q_.handle_left_type = q_.handle_right_type = 'AUTO'
o = bpy.data.objects.new('handle', cu); s.collection.objects.link(o); cu.materials.append(blue)
rg = Mat('ring'); tr = rg.n('ShaderNodeBsdfTransparent'); st = rg.n('ShaderNodeBsdfPrincipled', Base__Color=srgb('#0b0a10'), Roughness=0.25); mx = rg.n('ShaderNodeMixShader', _0=0.55); rg.t.links.new(tr.outputs[0], mx.inputs[1]); rg.t.links.new(st.outputs[0], mx.inputs[2])
n = 160; vs = [P_(-0.350 + r * math.cos(2 * math.pi * i / n), 0.030 + r * math.sin(2 * math.pi * i / n), 0.0002) for r in (0.0362, 0.0384) for i in range(n)]; mesh('ring', vs, [(i, (i + 1) % n, n + (i + 1) % n, n + i) for i in range(n) if not 40 < i < 62], rg.surface(mx))
# a book nobody finished
bk = 0.16; block('cover', (0.150, 0.215, 0.0032), (-0.485, 0.285, 0.0258), mat('cloth', '#101a3a', 0.85, bump=0.6, scale=2600.0, dist=0.0002), 0.0008, bk); block('pages', (0.144, 0.207, 0.0215), (-0.483, 0.285, 0.0132), mat('pages', '#cfc7b4', 0.9, bump=0.8, scale=1800.0, glow=('#5a6ad0', 0.12)), 0.001, bk); block('back', (0.150, 0.215, 0.0030), (-0.485, 0.285, 0.0015), mat('cloth2', '#101a3a', 0.85), 0.0008, bk)
def text(body, size, at, mt, rot=0.0):
    c = bpy.data.curves.new('t', 'FONT'); c.body = body; c.size = size; c.align_x = 'CENTER'; c.align_y = 'CENTER'; c.extrude = 0.00002
    if SANS: c.font = bpy.data.fonts.load(SANS)
    c.materials.append(mt); o = bpy.data.objects.new('t', c); s.collection.objects.link(o); o.location = P_(*at); o.rotation_euler = (0, 0, rot); return o
foil = mat('foil', '#dcb970', 0.45, metal=0.35); up = lambda d_: (-0.485 - d_ * math.sin(bk), 0.285 + d_ * math.cos(bk), 0.0276)
text('Intelligence', 0.0225, up(-0.022), foil, bk); text('some assembly required', 0.0082, up(-0.045), foil, bk)      # low on the cover: the page's words pass over its top
# sharpener, shavings, dust; an eraser with its sleeve
st = mat('steel', '#c9ccd2', 0.26, metal=1.0, bump=0.1, scale=2000.0, dist=0.00005); sx, sy = -0.232, 0.028; block('sharp', (0.0155, 0.025, 0.0105), (sx, sy, 0.0053), st, 0.0014, 0.5); block('blade', (0.0085, 0.022, 0.0006), (sx - 0.002, sy, 0.0109), mat('blade', '#e6e8ec', 0.12, metal=1.0), 0.0001, 0.62); turned('scr', [(0, 0.0125), (0.0018, 0.0125), (0.0020, 0.0110)], (sx - 0.001, sy - 0.001, 0), foil, 24)
wood = mat('wood', '#e2b98a', 0.75, glow=('#6a5aa0', 0.05)); lac = mat('lac', '#1F1B6E', 0.3, coat=0.8)
for i in range(11):
    c_ = P_(sx + rnd.normal(0.012, 0.020), sy - 0.042 + rnd.normal(0, 0.016), 0); R_ = rnd.uniform(0.0035, 0.0065); turns = rnd.uniform(0.5, 1.3); a0 = rnd.uniform(0, 6.28); ti = rnd.uniform(-0.5, 0.5); N = 34; vs, uv = [], []
    for j in range(N + 1):
        t_ = j / N; an = a0 + t_ * turns * 2 * math.pi
        for k, (rr, zz) in enumerate(((0.45, 0.0046), (1.0, 0.0010), (1.10, 0.0002))): vs.append(c_ + P_(R_ * rr * math.cos(an) * (1 + 0.3 * t_), R_ * rr * math.sin(an) * (1 + 0.3 * t_), max(0.0002, zz * (1 + ti * math.sin(an)) + 0.0004 * math.sin(an * 9))))
    f1 = [(3 * j, 3 * j + 1, 3 * j + 4, 3 * j + 3) for j in range(N)]; f2 = [(3 * j + 1, 3 * j + 2, 3 * j + 5, 3 * j + 4) for j in range(N)]; o = mesh('shave', vs, f1 + f2, wood); o.data.materials.append(lac)
    for p in o.data.polygons[len(f1):]: p.material_index = 1
gr = mat('dust', '#0a0a0d', 0.4, metal=0.3); vs, fs = [], []
for _ in range(420):
    x, y = sx + rnd.normal(0.010, 0.020), sy - 0.040 + rnd.normal(0, 0.016); r = rnd.uniform(0.00012, 0.00042); k = len(vs); vs += [P_(x + r, y, 0.0002), P_(x, y + r, 0.0002), P_(x - r, y, 0.0002), P_(x, y - r, 0.0002), P_(x, y, 0.0002 + r)]; fs += [(k, k + 1, k + 4), (k + 1, k + 2, k + 4), (k + 2, k + 3, k + 4), (k + 3, k, k + 4)]
mesh('dust', vs, fs, gr)
ex, ey, er = 0.262, -0.262, 0.45; block('eraser', (0.046, 0.019, 0.0120), (ex, ey, 0.0061), mat('rubber', '#f1eee7', 0.8, bump=0.3, scale=900.0, glow=('#8fa6ff', 0.35)), 0.0034, er); block('sleeve', (0.0275, 0.0202, 0.0132), (ex + 0.0088 * math.cos(er), ey + 0.0088 * math.sin(er), 0.0066), mat('sleeve', '#2b3fae', 0.45), 0.0015, er)
# the lamp's foot and arm, going out of the picture; the blacklight along the back
black = mat('lampfoot', '#0d1430', 0.3, coat=0.7); lx, ly = -0.500, 0.530; turned('foot', [(0, 0.020), (0.020, 0.020), (0.072, 0.012), (0.080, 0.008), (0.081, 0.0)], (lx, ly, 0), black); turned('knuckle', [(0.010, 0.018), (0.010, 0.040), (0.007, 0.043), (0.007, 0.060)], (lx, ly, 0), foil)
def rod(a_, b_, r_, mt):
    ax = (b_ - a_); L = ax.length; ax.normalize(); t_ = Vector((0, 0, 1)) if abs(ax.z) < 0.9 else Vector((1, 0, 0)); u_ = ax.cross(t_).normalized(); w_ = ax.cross(u_); n = 32; vs = [p + (u_ * math.cos(2 * math.pi * i / n) + w_ * math.sin(2 * math.pi * i / n)) * r_ for p in (a_, b_) for i in range(n)]; return mesh('rod', vs, [(i, (i + 1) % n, n + (i + 1) % n, n + i) for i in range(n)] + [tuple(range(n))[::-1], tuple(range(n, 2 * n))], mt, True)
rod(P_(lx, ly, 0.05), P_(lx + 0.12, ly + 0.10, 0.60), 0.0045, black)
block('uvcase', (0.80, 0.050, 0.030), (0.005, 0.590, 0.016), mat('uvcase', '#0a0d16', 0.4, coat=0.3), 0.004); tb = Mat('tube'); rod(P_(-0.365, 0.557, 0.026), P_(0.375, 0.557, 0.026), 0.0075, tb.surface(tb.n('ShaderNodeEmission', Color=(0.26, 0.08, 1.0), Strength=26.0)) if UV else mat('tubeoff', '#2a2350', 0.12, coat=1.0))

# ------------------------------------------------------------------ and everything a writer keeps
Rz = lambda x, y, a_: (x * math.cos(a_) - y * math.sin(a_), x * math.sin(a_) + y * math.cos(a_))
def at_(o, x, y, a_, z=0.0): o.location = P_(x, y, z); o.rotation_euler = (0, 0, a_); return o
def curve(name, pts, r, mt, closed=False, res=4):
    c = bpy.data.curves.new(name, 'CURVE'); c.dimensions = '3D'; c.bevel_depth = r; c.bevel_resolution = res; c.use_fill_caps = True; sp = c.splines.new('POLY'); sp.points.add(len(pts) - 1); sp.use_cyclic_u = closed; sp.use_smooth = True
    for q_, p_ in zip(sp.points, pts): q_.co = (*p_, 1)
    c.materials.append(mt); o = bpy.data.objects.new(name, c); s.collection.objects.link(o); return o
def spindle(name, a_, b_, prof, mt, n=40, flat=1.0):
    """a turned rod from a to b: prof = (place 0..1, radius)"""
    ax = (b_ - a_); up_ = Vector((0, 0, 1)); u_ = ax.normalized().cross(up_).normalized(); w_ = u_.cross(ax.normalized()); vs = [a_ + ax * t_ + (u_ * math.cos(2 * math.pi * i / n) + w_ * flat * math.sin(2 * math.pi * i / n)) * r_ for t_, r_ in prof for i in range(n)]
    return mesh(name, vs, [(j * n + i, j * n + (i + 1) % n, (j + 1) * n + (i + 1) % n, (j + 1) * n + i) for j in range(len(prof) - 1) for i in range(n)], mt, True)
def written(name, w, h, img, hexc, inkc, glow=None, rough=0.9):
    """a paper face with something on it: img (L, white = ink) over the colour; returns its material"""
    p_ = f'{TMP}/{name}.png'; img.save(p_); im = bpy.data.images.load(p_); im.colorspace_settings.name = 'Non-Color'; q = Mat(name); t_ = q.n('ShaderNodeTexImage', {'image': im}, Vector=(q.n('ShaderNodeUVMap'), 0)); mx = q.n('ShaderNodeMix', {'data_type': 'RGBA'}); q.t.links.new(t_.outputs[0], mx.inputs[0]); mx.inputs[6].default_value = (*srgb(hexc), 1); mx.inputs[7].default_value = (*srgb(inkc), 1)
    co = q.n('ShaderNodeTexCoord'); nz = q.n('ShaderNodeTexNoise', Vector=(co, 'Object'), Scale=1400.0, Detail=3.0); inp = dict(Base__Color=(mx, 2), Roughness=rough, Normal=(q.n('ShaderNodeBump', Strength=0.25, Distance=0.0002, Height=(nz, 0)), 0))
    if UV and glow:
        k = q.n('ShaderNodeMix', {'data_type': 'RGBA'}); q.t.links.new(t_.outputs[0], k.inputs[0]); k.inputs[6].default_value = (*srgb(glow[0]), 1); k.inputs[7].default_value = (0, 0, 0, 1); inp.update(Emission__Color=(k, 2), Emission__Strength=glow[1])
    return q.surface(q.n('ShaderNodeBsdfPrincipled', **inp))
def leaf(name, w, h, mt, lift=lambda u, v: 0.0, n=24): return grid(lambda u, v: P_((u - 0.5) * w, (v - 0.5) * h, lift(u, v)), n, n, name, mt)
def lines_(w, h, gap, first, margin=None, dark=60):
    im = Image.new('L', (w, h), 0); d = ImageDraw.Draw(im)
    for y in range(first, h, gap): d.line([(0, y), (w, y)], fill=dark, width=3)
    if margin: d.line([(margin, 0), (margin, h)], fill=dark + 30, width=3)
    return im
from PIL import ImageChops, ImageFont
font_ = lambda px: ImageFont.truetype(SANS, px) if SANS else ImageFont.load_default(px)
chrome, brass_, ink_ = mat('chrome', '#dfe2e6', 0.10, metal=1.0), mat('brass2', '#d9a950', 0.22, metal=1.0), mat('inkblue', '#1F1B6E', 0.28, coat=0.8)

# the legacy model: a typewriter, out of the lamp's reach, half out of the picture
TW = (-0.815, 0.330, 0.14); enamel = mat('twbody', '#16245a', 0.30, coat=0.7, bump=0.25, scale=520.0, dist=0.0004); keycap = mat('keycap', '#ece7d8', 0.25, coat=1.0, glow=('#6f7fd0', 0.10)); legend = mat('legend', '#17171c', 0.6); felt = mat('felt', '#08090f', 0.95)
def tw(o, x, y, z=0.0): a_, b_ = Rz(x, y, TW[2]); o.location = P_(TW[0] + a_, TW[1] + b_, z) + (Vector() if o.type != 'MESH' or o.name.split('.')[0] not in ('boxed',) else Vector()); o.rotation_euler = (0, 0, TW[2]); return o
def twb(size, x, y, z, mt, bevel): a_, b_ = Rz(x, y, TW[2]); return block('tw', size, (TW[0] + a_, TW[1] + b_, z), mt, bevel, TW[2])
twb((0.310, 0.300, 0.026), 0, 0.140, 0.019, enamel, 0.010); twb((0.306, 0.130, 0.100), 0, 0.225, 0.066, enamel, 0.022); twb((0.018, 0.150, 0.050), -0.145, 0.075, 0.036, enamel, 0.008); twb((0.018, 0.150, 0.050), 0.145, 0.075, 0.036, enamel, 0.008); twb((0.268, 0.128, 0.004), 0, 0.080, 0.0335, felt, 0.001)
twb((0.140, 0.0105, 0.0070), 0, 0.020, 0.0420, keycap, 0.0030); twb((0.150, 0.004, 0.012), 0, 0.1585, 0.092, brass_, 0.0015)
ringp = [(0.0066, 0.0), (0.0080, 0.0002), (0.0082, 0.0016), (0.0076, 0.0026), (0.0068, 0.0024)]; discp = [(0.0, 0.0021), (0.0045, 0.0020), (0.0069, 0.0015)]
for r_, row in enumerate(('ZXCVBNM,.', 'ASDFGHJKL;', 'QWERTYUIOP', '1234567890')):
    for k_, ch in enumerate(row):
        x, y, z = (k_ - 4.6) * 0.0215 + (0.0065, 0.002, -0.004, -0.010)[r_], 0.042 + 0.0225 * r_, 0.0455 + 0.0085 * r_; a_, b_ = Rz(x, y, TW[2]); q_ = (TW[0] + a_, TW[1] + b_, z)
        turned('key', ringp, q_, chrome, 40); turned('cap', discp, q_, keycap, 32); text(ch, 0.0078, (q_[0], q_[1], z + 0.0022), legend, TW[2]); spindle('stem', P_(q_[0], q_[1], z), P_(q_[0], q_[1] + 0.004, 0.030), [(0, 0.0014), (1, 0.0014)], steel_ if (steel_ := globals().get('st')) else chrome, 10)
text('legacy model', 0.0085, (*[a + b for a, b in zip(TW[:2], Rz(0, 0.1562, TW[2]))], 0.1175), foil, TW[2])

# under the lamp: a bottle of ink, its cap, the pen that drinks from it
bx, by = -0.262, 0.150; gl = Mat('glass'); glass = gl.surface(gl.n('ShaderNodeBsdfPrincipled', Base__Color=(0.94, 0.97, 1.0), Roughness=0.02, IOR=1.48, Transmission__Weight=1.0)); liquid = mat('liquid', '#0b0a3a', 0.04, coat=1.0)
turned('bottle', [(0.0, 0.0012), (0.0225, 0.0012), (0.0255, 0.004), (0.0262, 0.010), (0.0262, 0.030), (0.0245, 0.0355), (0.0155, 0.0400), (0.0140, 0.0420), (0.0140, 0.0500), (0.0150, 0.0510), (0.0148, 0.0525), (0.0122, 0.0525), (0.0118, 0.0420), (0.0215, 0.0340), (0.0236, 0.029), (0.0236, 0.0065), (0.0, 0.0050)], (bx, by, 0), glass, 128)
turned('ink', [(0.0, 0.0052), (0.0234, 0.0068), (0.0234, 0.0225), (0.0, 0.0226)], (bx, by, 0), liquid, 96)
lab = Image.new('L', (900, 330), 0); d_ = ImageDraw.Draw(lab); d_.rectangle((14, 14, 885, 315), outline=255, width=5); f_ = font_(170); w_ = d_.textlength('INK', font=f_); d_.text((450 - w_ / 2, 25), 'INK', font=f_, fill=255); f_ = font_(48); t_ = 'final. no undo.'; w_ = d_.textlength(t_, font=f_); d_.text((450 - w_ / 2, 225), t_, font=f_, fill=255); lm = written('label', 1, 1, lab, '#efe6d0', '#1F1B6E', glow=('#8a90d8', 0.25))
grid(lambda u, v: P_(bx + 0.02645 * math.sin((u - 0.5) * 2.05 + 0.1), by - 0.02645 * math.cos((u - 0.5) * 2.05 + 0.1), 0.0085 + v * 0.0195), 48, 2, 'label', lm)
turned('lid', [(0.0, 0.0135), (0.0140, 0.0135), (0.0158, 0.0120), (0.0162, 0.0010), (0.0150, 0.0), (0.0140, 0.0010)], (-0.318, 0.196, 0), mat('lid', '#0f0f14', 0.35, coat=0.4), 90)
pa, pb = P_(-0.372, 0.142, 0.0052), P_(-0.232, 0.076, 0.0032); spindle('holder', pa, pa.lerp(pb, 0.80), [(0, 0.0006), (0.01, 0.0022), (0.45, 0.0032), (0.82, 0.0052), (0.93, 0.0050), (1.0, 0.0042)], ink_); spindle('ferrule', pa.lerp(pb, 0.795), pa.lerp(pb, 0.865), [(0, 0.0044), (1, 0.0041)], brass_); spindle('nib', pa.lerp(pb, 0.86), pb, [(0, 0.0037), (0.25, 0.0036), (0.62, 0.0021), (1.0, 0.0002)], chrome, flat=0.45)
bl = mat('blot', '#0d0b42', 0.12, coat=1.0)
for x, y, r_ in ((-0.222, 0.071, 0.0031), (-0.214, 0.0755, 0.0012), (-0.2105, 0.064, 0.0008), (-0.301, 0.112, 0.0016)): turned('drop', [(0, 0.0005), (r_ * 0.7, 0.00045), (r_, 0.0)], (x, y, 0.0001), bl, 40)

# reading glasses, left open
GL = (-0.545, -0.062, 0.42); gm = mat('gold', '#e0b25c', 0.16, metal=1.0); g_ = lambda u, v, w: P_(GL[0] + Rz(u, v, GL[2])[0], GL[1] + Rz(u, v, GL[2])[1], w); tl = math.radians(16); zq = lambda h: (h * math.sin(tl), h * math.cos(tl))
lens = Mat('lens'); a1 = lens.n('ShaderNodeBsdfTransparent', Color=(0.93, 0.96, 1.0)); a2 = lens.n('ShaderNodeBsdfGlossy', Roughness=0.02); mx = lens.n('ShaderNodeMixShader', _0=(lens.n('ShaderNodeFresnel', IOR=1.9), 0)); lens.t.links.new(a1.outputs[0], mx.inputs[1]); lens.t.links.new(a2.outputs[0], mx.inputs[2]); lens_ = lens.surface(mx)
for sx_ in (-1, 1):
    rim = [(sx_ * 0.0310 + 0.0235 * math.cos(t_), 0.0248 + 0.0225 * math.sin(t_)) for t_ in np.linspace(0, 2 * math.pi, 72, endpoint=False)]; curve('rim', [g_(u, *zq(h)) for u, h in rim], 0.00125, gm, True, 6)
    mesh('lens', [g_(u, *zq(h)) for u, h in rim], [tuple(range(72))], lens_)
    curve('temple', [g_(sx_ * u, v, w) for u, v, w in ((0.0545, 0.0085, 0.0290), (0.0585, 0.0105, 0.0292), (0.0590, 0.030, 0.0270), (0.0575, 0.070, 0.0200), (0.0560, 0.105, 0.0130), (0.0555, 0.122, 0.0075), (0.0550, 0.134, 0.0022))], 0.00115, gm); curve('tip', [g_(sx_ * u, v, w) for u, v, w in ((0.0567, 0.092, 0.0156), (0.0560, 0.105, 0.0130), (0.0555, 0.122, 0.0075), (0.0550, 0.136, 0.0024))], 0.0021, ink_)
curve('bridge', [g_(u, *zq(0.0300 + 0.0048 * math.cos(u / 0.0085 * math.pi / 2))) for u in np.linspace(-0.0080, 0.0080, 13)], 0.0012, gm)

# a steel rule
rw, rh = 3200, 320; im = Image.new('L', (rw, rh), 0); d_ = ImageDraw.Draw(im); k_ = rw / 0.310; f_ = font_(62)
for mm_ in range(301):
    x = (0.005 + mm_ / 1000) * k_; L_ = 118 if mm_ % 10 == 0 else 86 if mm_ % 5 == 0 else 58; d_.line([(x, 0), (x, L_)], fill=255, width=4)
    if mm_ % 10 == 0 and 0 < mm_ < 300: w_ = d_.textlength(str(mm_ // 10), font=f_); d_.text((x - w_ / 2, 126), str(mm_ // 10), font=f_, fill=255)
d_.text((rw - 520, 236), 'AVIVA  100 %', font=font_(50), fill=255)
q = Mat('rule'); ip = f'{TMP}/rule.png'; im.save(ip); ii = bpy.data.images.load(ip); ii.colorspace_settings.name = 'Non-Color'; t_ = q.n('ShaderNodeTexImage', {'image': ii}, Vector=(q.n('ShaderNodeUVMap'), 0)); mx = q.n('ShaderNodeMix', {'data_type': 'RGBA'}); q.t.links.new(t_.outputs[0], mx.inputs[0]); mx.inputs[6].default_value = (0.62, 0.63, 0.65, 1); mx.inputs[7].default_value = (0.01, 0.01, 0.015, 1)
inv = q.n('ShaderNodeMath', {'operation': 'SUBTRACT'}, _0=1.0, _1=(t_, 0)); co = q.n('ShaderNodeTexCoord'); br_ = q.n('ShaderNodeTexNoise', Vector=(q.n('ShaderNodeMapping', Vector=(co, 'Object'), Scale=(30, 3000, 1)), 0), Scale=1.0, Detail=2.0); rm = q.surface(q.n('ShaderNodeBsdfPrincipled', Base__Color=(mx, 2), Metallic=(inv, 0), Roughness=0.34, Normal=(q.n('ShaderNodeBump', Strength=0.12, Distance=0.0002, Height=(br_, 0)), 0)))
RU = (0.045, 0.212, math.radians(-2.6)); at_(box('rulebody', (0.310, 0.031, 0.0009), P_(0, 0, 0), st, 0.0002), RU[0], RU[1], RU[2], 0.0006); at_(leaf('ruleface', 0.3095, 0.0305, rm, n=2), RU[0], RU[1], RU[2], 0.00112)

# training data: a pack of cards in a rubber band
CX, CY, CA = -0.470, -0.232, 0.24; rr = np.random.default_rng(4)
for i in range(26): a_ = CA + rr.normal(0, 0.012); block('card', (0.1250, 0.0750, 0.00042), (CX + rr.normal(0, 0.0006), CY + rr.normal(0, 0.0006), 0.0003 + i * 0.00046), mat('cardm%d' % (i % 3), ('#e9e3d2', '#e2dbc8', '#efeadc')[i % 3], 0.9, glow=('#8fa0f0', 0.5)), 0.0001, a_)
im = ImageChops.lighter(lines_(1250, 750, 92, 210, dark=46), handwriting(['training data'], 1250, 750, 205, 13, 200)); im = ImageChops.lighter(im, handwriting(['', '', '', 'cat: animal', '2 + 2 = 4', 'paper: yes'], 1250, 750, 112, 8, 121))
at_(leaf('cardtop', 0.1248, 0.0748, written('cardtop', 1, 1, im, '#efeadc', '#26262c', glow=('#a9b8ff', 0.9)), n=2), CX, CY, CA, 0.01255)
band = mat('band', '#b98a5a', 0.55); bd = [(0.0470, 0.0385, 0.0128), (0.0470, -0.0385, 0.0128), (0.0475, -0.0388, 0.0004), (0.0475, 0.0388, 0.0004)]; curve('band', [P_(CX + Rz(u, v, CA)[0], CY + Rz(u, v, CA)[1], w) for u, v, w in bd], 0.0011, band, True)

# the training log
PX, PY, PA = 0.500, -0.232, -0.11; block('padback', (0.150, 0.210, 0.0020), (PX, PY, 0.0011), mat('padback', '#3a3226', 0.9), 0.0006, PA); block('padpages', (0.1475, 0.2075, 0.0090), (PX, PY, 0.0066), mat('padpages', '#ddd6c4', 0.95, bump=1.0, scale=2200.0, glow=('#8fa0f0', 0.4)), 0.0004, PA)
im = ImageChops.lighter(lines_(1475, 2075, 176, 420, 190, dark=40), handwriting(['', ' training log', ' day 1: blank.', ' day 2: blank.', ' day 3: blank.', ' converged.'], 1475, 2075, 210, 12, 262)); ImageDraw.Draw(im).line([(250, 545), (930, 528)], fill=235, width=10)
o = leaf('padtop', 0.1475, 0.2075, written('padtop', 1, 1, im, '#f0ebdd', '#22314f', glow=('#a9b8ff', 0.85)), lift=lambda u, v: 0.0085 * max(0.0, (0.24 - v) / 0.24) ** 2 * (0.35 + 0.65 * u), n=40); at_(o, PX, PY, PA, 0.0113)
N_ = 19; hel = [(-0.066 + 0.132 * k_ / (N_ * 24), 0.1012 + 0.0052 * math.cos(2 * math.pi * k_ / 24), 0.0066 + 0.0068 * math.sin(2 * math.pi * k_ / 24)) for k_ in range(N_ * 24 + 1)]; curve('coil', [P_(PX + Rz(u, v, PA)[0], PY + Rz(u, v, PA)[1], w) for u, v, w in hel], 0.00062, chrome)
for k_ in range(N_): u = -0.066 + 0.132 * (k_ + 0.27) / N_; a_, b_ = Rz(u, 0.0972, PA); turned('hole', [(0, 0.0), (0.0016, 0.0)], (PX + a_, PY + b_, 0.01145), felt, 16)

# the family, framed
FX_, FY_, FA = 0.765, 0.335, -0.16; fam = f'{TMP}/family.png'; wf, wm = Image.open(ROOT + '/docs/assets/sets/wood-far.webp').convert('RGB'), Image.open(ROOT + '/docs/assets/sets/wood-mid.webp').convert('RGBA'); wf.paste(wm.convert('RGB'), (0, 0), wm.split()[3]); wf.crop((455, 40, 1055, 820)).point(lambda v_: min(255, int((v_ / 255) ** 0.72 * 262))).save(fam)
q = Mat('photo'); t_ = q.n('ShaderNodeTexImage', {'image': bpy.data.images.load(fam)}, Vector=(q.n('ShaderNodeUVMap'), 0)); photo = q.surface(q.n('ShaderNodeBsdfPrincipled', Base__Color=(t_, 0), Roughness=0.12, Coat__Weight=1.0, Coat__Roughness=0.03)); lean = math.radians(66)
def fr_(u, v, w=0.0):          # frame space: u right, v up the picture, w out of it
    y_, z_ = v * math.cos(lean) + 0, v * math.sin(lean); y_ += w * -math.sin(lean); z_ += w * math.cos(lean); a_, b_ = Rz(u, y_, FA); return P_(FX_ + a_, FY_ + b_, z_ + 0.001)
def bar(u0, u1, v0, v1, d0, d1, mt, bev=0.0015):
    o = mesh('frame', [fr_(u, v, w) for u in (u0, u1) for v in (v0, v1) for w in (d0, d1)], [(0, 1, 3, 2), (4, 6, 7, 5), (0, 4, 5, 1), (2, 3, 7, 6), (0, 2, 6, 4), (1, 5, 7, 3)], mt); b_ = o.modifiers.new('b', 'BEVEL'); b_.width = bev; b_.segments = 3
    for p_ in o.data.polygons: p_.use_smooth = True
FW, FH, FB = 0.098, 0.128, 0.011; woodf = mat('frame', '#6b3f22', 0.38, coat=0.4, bump=0.5, scale=160.0, dist=0.0004)
for a_ in ((-FW / 2 - FB, FW / 2 + FB, 0, FB), (-FW / 2 - FB, FW / 2 + FB, FB + FH, 2 * FB + FH), (-FW / 2 - FB, -FW / 2, FB, FB + FH), (FW / 2, FW / 2 + FB, FB, FB + FH)): bar(*a_, -0.004, 0.009, woodf)
mesh('photo', [fr_(-FW / 2, FB, 0.002), fr_(FW / 2, FB, 0.002), fr_(FW / 2, FB + FH, 0.002), fr_(-FW / 2, FB + FH, 0.002)], [(0, 1, 2, 3)], photo, uvs=[(0, 0), (1, 0), (1, 1), (0, 1)]); bar(-0.014, 0.014, 0.0025, 0.0085, 0.009, 0.0098, brass_, 0.0004)
o = text('family', 0.0058, (0, 0, 0), legend); o.matrix_world = Matrix.Translation(fr_(0, 0.0054, 0.0101)) @ Matrix.Rotation(FA, 4, 'Z') @ Matrix.Rotation(lean, 4, 'X')

# a stapler, a note to self, clips, a crane
SA, SX_, SY_ = 0.30, 0.590, 0.268; stp = mat('stapler', '#2444a8', 0.22, coat=0.9)
def sb(size, u, z, mt, bev, tip=0.0): a_, b_ = Rz(u, 0, SA); o = block('stap', size, (SX_ + a_, SY_ + b_, z), mt, bev, SA); o.rotation_euler = (Vector((0, 0, 1)) and Matrix.Rotation(SA, 3, 'Z') @ Matrix.Rotation(tip, 3, 'Y')).to_euler(); return o
sb((0.150, 0.034, 0.0070), 0, 0.0040, stp, 0.0030); sb((0.132, 0.0155, 0.0070), 0.004, 0.0215, st, 0.0012, 0.075); sb((0.146, 0.0300, 0.0150), 0.0, 0.0330, stp, 0.0068, 0.075); sb((0.030, 0.036, 0.0260), -0.056, 0.0190, stp, 0.0060); sb((0.022, 0.012, 0.0012), 0.058, 0.0080, chrome, 0.0004)
im = handwriting(['', 'be helpful.', 'be harmless.', 'be blank.'], 760, 760, 150, 10, 168); o = leaf('sticky', 0.076, 0.076, written('sticky', 1, 1, im, '#f4cf3e', '#2a2822', glow=('#d8ff4a', 0.42)), lift=lambda u, v: 0.0002 + 0.012 * max(0.0, 0.75 - v) ** 2 * (0.6 + 0.4 * u), n=30); at_(o, 0.372, 0.236, 0.10)
def clip(x, y, a_, mt):
    p_ = []; seg = lambda x0, y0, x1, y1, n_: p_.extend([(x0 + (x1 - x0) * i / n_, y0 + (y1 - y0) * i / n_) for i in range(n_)]); arc = lambda cx, cy, r_, a0, a1: p_.extend([(cx + r_ * math.cos(a0 + (a1 - a0) * i / 14), cy + r_ * math.sin(a0 + (a1 - a0) * i / 14)) for i in range(14)]); H = math.pi / 2
    seg(-0.0095, 0.0031, 0.0095, 0.0031, 6); arc(0.0095, 0.0, 0.0031, H, -H); seg(0.0095, -0.0031, -0.0115, -0.0031, 6); arc(-0.0115, -0.0006, 0.0025, -H, -3 * H); seg(-0.0115, 0.0019, 0.0070, 0.0019, 6); arc(0.0070, 0.0003, 0.0016, H, -H); seg(0.0070, -0.0013, -0.0060, -0.0013, 6)
    curve('clip', [P_(x + Rz(u, v, a_)[0], y + Rz(u, v, a_)[1], 0.0006 + 0.0004 * (i / len(p_))) for i, (u, v) in enumerate(p_)], 0.00048, mt, res=3)
for x, y, a_, m_ in ((0.365, -0.195, 0.5, chrome), (0.392, -0.222, 2.1, brass_), (0.352, -0.236, 1.2, chrome), (0.612, -0.128, -0.4, chrome), (0.638, -0.150, 0.9, brass_), (0.402, -0.180, -0.7, ink_), (-0.170, 0.196, 0.4, chrome)): clip(x, y, a_, m_)
def dart(x, y, a_, L_):
    """a paper plane at rest on its keel, one wing down"""
    q_ = lambda u, v, w: P_(x + Rz(u * L_, v * L_, a_)[0], y + Rz(u * L_, v * L_, a_)[1], w * L_ + 0.0004); n_, t_ = (0, 0.52, 0.03), (0.0, -0.48, 0.0)
    mesh('dart', [q_(*n_), q_(-0.30, -0.46, 0.135), q_(-0.022, -0.48, 0.105), q_(0.30, -0.46, 0.075), q_(0.022, -0.48, 0.100), q_(*t_)], [(0, 1, 2), (0, 2, 5), (0, 5, 4), (0, 4, 3)], paper_)
dart(0.345, -0.222, 0.55, 0.125)

# ------------------------------------------------------------------ light
LAMP = P_(-0.262, 0.171, 0.538)       # lights.js s03: the live sheet's key, in this frame
if UV:
    world((0.10, 0.06, 0.35), 0.010); light('AREA', P_(0.06, 0.53, 0.10), P_(0.05, -0.1, 0), 2.0, (0.30, 0.10, 1.0), size=0.8, size_y=0.03).visible_camera = False; light('AREA', P_(0.1, 0.2, 0.9), P_(0.05, 0, 0), 0.7, (0.24, 0.10, 1.0), size=0.5).visible_camera = False
else:
    world((0.20, 0.32, 0.85), 0.14)
    # the moon, through a window on the right: four faint panes across the far corner of the desk
    d_ = Vector((0.80, 0.42, 0.62)).normalized(); mo = light('SUN', d_ * 4, P_(0, 0, 0), arg('moon', 0.75), (0.50, 0.66, 1.0), angle=1.4); k = mat('mask', '#000000', 1.0); side = d_.cross(Vector((0, 0, 1))).normalized(); upv = side.cross(d_); c = P_(0.62, 0.26, 0) + d_ * 1.6
    def msk(a0, a1, b0, b1):
        o = mesh('mask', [c + side * a_ + upv * b_ for a_, b_ in ((a0, b0), (a1, b0), (a1, b1), (a0, b1))], [(0, 1, 2, 3)], k); o.visible_camera = o.visible_glossy = o.visible_diffuse = o.visible_transmission = False
    F = 7; ww, hh_ = 0.34, 0.30; msk(-F, -ww, -F, F); msk(ww, F, -F, F); msk(-ww, ww, -F, -hh_); msk(-ww, ww, hh_, F); msk(-0.012, 0.012, -hh_, hh_); msk(-ww, ww, -0.012, 0.012)
    if LIGHT == 'lamp': light('SPOT', LAMP, P_(0, 0, 0), arg('lamp', 30.0), (1.0, 0.70, 0.40), size=0.020, spot=128, blend=1.0); o = light('AREA', P_(-0.9, 0.1, 1.1), P_(-0.35, 0.0, 0), arg('fill', 2.2), (1.0, 0.72, 0.44), size=0.7); o.visible_camera = o.visible_glossy = False      # what the wall on the left gives back

# ------------------------------------------------------------------ the eye: the site's camera on the sheet at (50, 59) %, 40 vh% tall, tipped 35 deg (choreo.js s03); in the coda at (58, 58), 41
def eye(x, y, size, aspect=1.9):
    t = math.tan(math.radians(15)); d = 0.297 / (size / 100 * 2 * t); c = Vector(((x - 50) / 50 * t * aspect * d, (50 - y) / 50 * t * d, -d)); a_ = math.radians(35)
    v = -c; return P_(v.x, v.y * math.cos(a_) - v.z * math.sin(a_), v.y * math.sin(a_) + v.z * math.cos(a_)), d
E, d = eye(58, 58, 41) if UV else eye(50, 59, 40); f = Vector((0, math.sin(math.radians(35)), -math.cos(math.radians(35))))
X, B, T = (0.62, -0.29, 0.29); hh = T - B; H = round(W * hh / (2 * X))
sheet = mesh('sheet', [P_(-0.105, -0.1485, 0.0004), P_(0.105, -0.1485, 0.0004), P_(0.105, 0.1485, 0.0004), P_(-0.105, 0.1485, 0.0004)], [(0, 1, 2, 3)], paper_); sheet.visible_camera = False     # unseen, but its glow lies on the desk
if arg('beauty', 0): X, B, T = math.tan(math.radians(15)) * 1536 / 730, -math.tan(math.radians(15)), math.tan(math.radians(15)); hh = T - B; H = round(W * 730 / 1536); sheet.visible_camera = True
cam = camera(E, E + f, 2 * math.degrees(math.atan(hh / 2)), 2 * X / hh, dof=d, fstop=arg('f', 5.0)); cam.data.shift_y = (T + B) / 2 / hh
under = arg('under', '')
if under:
    from bpy_extras.object_utils import world_to_camera_view
    bpy.context.view_layer.update(); q = [world_to_camera_view(s, cam, v.co) for v in sheet.data.vertices]; sheet.hide_render = True; r = s.render; r.use_border = True; m = 12 / W
    r.border_min_x, r.border_max_x, r.border_min_y, r.border_max_y = min(c.x for c in q) - m, max(c.x for c in q) + m, min(c.y for c in q) - m, max(c.y for c in q) + m
render(out, W, H, SPP, exposure=arg('ev', 0.0))
if under:
    a, b = Image.open(under).convert('RGB'), Image.open(out).convert('RGB'); assert a.size == b.size; k = Image.new('L', a.size); ImageDraw.Draw(k).polygon([(c.x * W, (1 - c.y) * H) for c in q], fill=255)
    a.paste(b, mask=k.filter(ImageFilter.MaxFilter(5)).filter(ImageFilter.GaussianBlur(1.5))); a.save(out)
print('size', W, H, 'eye', tuple(round(v, 5) for v in E))
