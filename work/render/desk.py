"""s03, the desk: seen from the writer's chair, at night, one lamp on. desk.py <out.png> [--light=lamp|shade|uv] [--w= --spp= --beauty=1]
Desk space (docs/js/desk.js): the live sheet's own frame: origin = its centre on the desk, x right, y up the page, z up from the desk.
Lights: lamp (the evening) | shade (the same without the lamp: shown where live things cast shadows) | uv (the blacklight; the writing
on the desk appears), taken from the coda's eye."""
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
rough = m.n('ShaderNodeMapRange', Value=(a, 0), _1=0.3, _2=0.7, _3=0.52, _4=0.60); hgt = m.n('ShaderNodeMath', {'operation': 'MULTIPLY_ADD'}, _0=(sc, 0), _1=0.6, _2=(b, 0))
inp = dict(Base__Color=(m.ramp((a, 0), [(0.25, srgb('#1a2959')), (0.78, srgb('#1f3166'))]), 0), Roughness=(rough, 0), Normal=(m.n('ShaderNodeBump', Strength=0.16, Distance=0.0003, Height=(hgt, 0)), 0))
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
ball((-0.435, -0.140), 0.038, 3); ball((-0.345, -0.215), 0.033, 8, 0.8); ball((0.500, -0.190), 0.040, 21)
# an enamel mug, half full, and the ring it left
nx, ny = -0.455, 0.075; blue = mat('enamel', '#2444a8', 0.16, coat=1.0, bump=0.05, scale=60.0, dist=0.0008); cream = mat('cream', '#e9e4d6', 0.2, coat=1.0, glow=('#6f7fd0', 0.16)); coffee = mat('coffee', '#1a0d06', 0.03, coat=1.0)
turned('mug', [(0.0, 0.001), (0.036, 0.001), (0.0385, 0.004), (0.0415, 0.080)], (nx, ny, 0), blue); turned('lip', [(0.0415, 0.080), (0.0425, 0.0815), (0.0418, 0.0828), (0.0400, 0.0820)], (nx, ny, 0), mat('rim', '#10204f', 0.2, coat=1.0)); turned('inside', [(0.0400, 0.0820), (0.0385, 0.050), (0.0382, 0.010)], (nx, ny, 0), cream); turned('coffee', [(0.0, 0.0605), (0.0385, 0.0605), (0.0389, 0.0611)], (nx, ny, 0), coffee)
cu = bpy.data.curves.new('handle', 'CURVE'); cu.dimensions = '3D'; cu.bevel_depth = 0.0042; cu.bevel_resolution = 6; sp = cu.splines.new('BEZIER'); ha = 2.5; dx, dy = math.cos(ha), math.sin(ha); pts = [(0.0405, 0.066), (0.070, 0.058), (0.066, 0.030), (0.0395, 0.022)]; sp.bezier_points.add(3)
for q_, (r_, z_) in zip(sp.bezier_points, pts): q_.co = P_(nx + dx * r_, ny + dy * r_, z_); q_.handle_left_type = q_.handle_right_type = 'AUTO'
o = bpy.data.objects.new('handle', cu); s.collection.objects.link(o); cu.materials.append(blue)
rg = Mat('ring'); tr = rg.n('ShaderNodeBsdfTransparent'); st = rg.n('ShaderNodeBsdfPrincipled', Base__Color=srgb('#0b0a10'), Roughness=0.25); mx = rg.n('ShaderNodeMixShader', _0=0.55); rg.t.links.new(tr.outputs[0], mx.inputs[1]); rg.t.links.new(st.outputs[0], mx.inputs[2])
n = 160; vs = [P_(-0.350 + r * math.cos(2 * math.pi * i / n), 0.030 + r * math.sin(2 * math.pi * i / n), 0.0002) for r in (0.0362, 0.0384) for i in range(n)]; mesh('ring', vs, [(i, (i + 1) % n, n + (i + 1) % n, n + i) for i in range(n) if not 40 < i < 62], rg.surface(mx))
# a book nobody finished
bk = 0.16; block('cover', (0.150, 0.215, 0.0032), (-0.545, 0.330, 0.0258), mat('cloth', '#101a3a', 0.85, bump=0.6, scale=2600.0, dist=0.0002), 0.0008, bk); block('pages', (0.144, 0.207, 0.0215), (-0.543, 0.330, 0.0132), mat('pages', '#cfc7b4', 0.9, bump=0.8, scale=1800.0, glow=('#5a6ad0', 0.12)), 0.001, bk); block('back', (0.150, 0.215, 0.0030), (-0.545, 0.330, 0.0015), mat('cloth2', '#101a3a', 0.85), 0.0008, bk)
def text(body, size, at, mt, rot=0.0):
    c = bpy.data.curves.new('t', 'FONT'); c.body = body; c.size = size; c.align_x = 'CENTER'; c.align_y = 'CENTER'; c.extrude = 0.00002
    if SANS: c.font = bpy.data.fonts.load(SANS)
    c.materials.append(mt); o = bpy.data.objects.new('t', c); s.collection.objects.link(o); o.location = P_(*at); o.rotation_euler = (0, 0, rot); return o
foil = mat('foil', '#dcb970', 0.45, metal=0.35); up = lambda d_: (-0.545 - d_ * math.sin(bk), 0.330 + d_ * math.cos(bk), 0.0276)
text('Intelligence', 0.0225, up(0.045), foil, bk); text('some assembly required', 0.0082, up(0.022), foil, bk)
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
ex, ey, er = 0.178, -0.190, 0.45; block('eraser', (0.046, 0.019, 0.0120), (ex, ey, 0.0061), mat('rubber', '#f1eee7', 0.8, bump=0.3, scale=900.0, glow=('#8fa6ff', 0.35)), 0.0034, er); block('sleeve', (0.0275, 0.0202, 0.0132), (ex + 0.0088 * math.cos(er), ey + 0.0088 * math.sin(er), 0.0066), mat('sleeve', '#2b3fae', 0.45), 0.0015, er)
# the lamp's foot and arm, going out of the picture; the blacklight along the back
black = mat('lampfoot', '#0d1430', 0.3, coat=0.7); lx, ly = -0.700, 0.200; turned('foot', [(0, 0.020), (0.020, 0.020), (0.072, 0.012), (0.080, 0.008), (0.081, 0.0)], (lx, ly, 0), black); turned('knuckle', [(0.010, 0.018), (0.010, 0.040), (0.007, 0.043), (0.007, 0.060)], (lx, ly, 0), foil)
def rod(a_, b_, r_, mt):
    ax = (b_ - a_); L = ax.length; ax.normalize(); t_ = Vector((0, 0, 1)) if abs(ax.z) < 0.9 else Vector((1, 0, 0)); u_ = ax.cross(t_).normalized(); w_ = ax.cross(u_); n = 32; vs = [p + (u_ * math.cos(2 * math.pi * i / n) + w_ * math.sin(2 * math.pi * i / n)) * r_ for p in (a_, b_) for i in range(n)]; return mesh('rod', vs, [(i, (i + 1) % n, n + (i + 1) % n, n + i) for i in range(n)] + [tuple(range(n))[::-1], tuple(range(n, 2 * n))], mt, True)
rod(P_(lx, ly, 0.05), P_(lx + 0.10, ly + 0.22, 0.50), 0.0045, black)
block('uvcase', (0.90, 0.050, 0.030), (0.06, 0.508, 0.016), mat('uvcase', '#0a0d16', 0.4, coat=0.3), 0.004); tb = Mat('tube'); rod(P_(-0.36, 0.475, 0.026), P_(0.48, 0.475, 0.026), 0.0075, tb.surface(tb.n('ShaderNodeEmission', Color=(0.26, 0.08, 1.0), Strength=26.0)) if UV else mat('tubeoff', '#2a2350', 0.12, coat=1.0))

# ------------------------------------------------------------------ light
LAMP = P_(-0.262, 0.171, 0.538)       # lights.js s03: the live sheet's key, in this frame
if UV:
    world((0.10, 0.06, 0.35), 0.010); light('AREA', P_(0.06, 0.45, 0.10), P_(0.05, -0.1, 0), 1.6, (0.30, 0.10, 1.0), size=0.8, size_y=0.03).visible_camera = False; light('AREA', P_(0.1, 0.2, 0.9), P_(0.05, 0, 0), 0.7, (0.24, 0.10, 1.0), size=0.5).visible_camera = False
else:
    world((0.20, 0.32, 0.85), 0.11)
    # the moon, through a window on the right: four faint panes across the far corner of the desk
    d_ = Vector((0.80, 0.42, 0.62)).normalized(); mo = light('SUN', d_ * 4, P_(0, 0, 0), arg('moon', 0.75), (0.50, 0.66, 1.0), angle=1.4); k = mat('mask', '#000000', 1.0); side = d_.cross(Vector((0, 0, 1))).normalized(); upv = side.cross(d_); c = P_(0.62, 0.26, 0) + d_ * 1.6
    def msk(a0, a1, b0, b1):
        o = mesh('mask', [c + side * a_ + upv * b_ for a_, b_ in ((a0, b0), (a1, b0), (a1, b1), (a0, b1))], [(0, 1, 2, 3)], k); o.visible_camera = o.visible_glossy = o.visible_diffuse = o.visible_transmission = False
    F = 7; ww, hh_ = 0.34, 0.30; msk(-F, -ww, -F, F); msk(ww, F, -F, F); msk(-ww, ww, -F, -hh_); msk(-ww, ww, hh_, F); msk(-0.012, 0.012, -hh_, hh_); msk(-ww, ww, -0.012, 0.012)
    if LIGHT == 'lamp': light('SPOT', LAMP, P_(0, 0, 0), arg('lamp', 30.0), (1.0, 0.70, 0.40), size=0.020, spot=128, blend=1.0)

# ------------------------------------------------------------------ the eye: the site's camera on the sheet at (50, 59) %, 40 vh% tall, tipped 35 deg (choreo.js s03); in the coda at (58, 58), 41
def eye(x, y, size, aspect=1.9):
    t = math.tan(math.radians(15)); d = 0.297 / (size / 100 * 2 * t); c = Vector(((x - 50) / 50 * t * aspect * d, (50 - y) / 50 * t * d, -d)); a_ = math.radians(35)
    v = -c; return P_(v.x, v.y * math.cos(a_) - v.z * math.sin(a_), v.y * math.sin(a_) + v.z * math.cos(a_)), d
E, d = eye(58, 58, 41) if UV else eye(50, 59, 40); f = Vector((0, math.sin(math.radians(35)), -math.cos(math.radians(35))))
X, B, T = (0.62, -0.29, 0.29); hh = T - B; H = round(W * hh / (2 * X))
sheet = mesh('sheet', [P_(-0.105, -0.1485, 0.0004), P_(0.105, -0.1485, 0.0004), P_(0.105, 0.1485, 0.0004), P_(-0.105, 0.1485, 0.0004)], [(0, 1, 2, 3)], paper_); sheet.visible_camera = False     # unseen, but its glow lies on the desk
if arg('beauty', 0): X, B, T = math.tan(math.radians(15)) * 1536 / 730, -math.tan(math.radians(15)), math.tan(math.radians(15)); hh = T - B; H = round(W * 730 / 1536); sheet.visible_camera = True
cam = camera(E, E + f, 2 * math.degrees(math.atan(hh / 2)), 2 * X / hh, dof=d, fstop=arg('f', 2.2)); cam.data.shift_y = (T + B) / 2 / hh
render(out, W, H, SPP, exposure=arg('ev', 0.0))
print('size', W, H, 'eye', tuple(round(v, 5) for v in E))
