"""s06, the dot-matrix printer on its desk, late in the afternoon with the blinds down. printer.py <out dir> [--w=2600 --spp=96 --font= --only=sun,shade,…; --only=mix puts the finished passes together again]
Writes printer.png (the sun through the blinds; in the alpha also the shadow it all throws on the wall), printer-shade.png (the sun gone; alpha: what
stands in front of the paper) and printer-head.png (the print head alone: the page moves it). The paper, the head's travel and the words on the
display are the page's (docs/js/paper/printer.js, which has the same numbers).
Printer space (metres): the origin on the desk under the printer's middle, x right, y up, z toward the visitor. The camera is the page's: at the origin of
its own space, looking along -z, 30 degrees; M puts the printer in it."""
import sys, os; sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from common import *
import bmesh
import numpy as np
from PIL import Image, ImageDraw, ImageFont
OUT = sys.argv[1]; os.makedirs(OUT, exist_ok=True); W = arg('w', 1000); SPP = arg('spp', 32); FONT = arg('font', ''); ONLY = arg('only', 'sun,shade,front,shadow,head').split(','); TMP = arg('tmp', '/tmp/aviva-render'); os.makedirs(TMP, exist_ok=True)
s = reset(); rnd = np.random.default_rng(6); T15 = math.tan(math.radians(15))
FRAME = dict(x0=-0.66, x1=0.77, y0=-T15, y1=0.05); HEAD = Vector((0, 0.12, -0.035)); AT = (30.5, 62, 0.97)              # the picture's edges as tangents; the print line, and where the page puts it: % of the window, metres
# ------------------------------------------------------------------ spaces
R = Matrix.Rotation(math.radians(10), 3, 'X') @ Matrix.Rotation(math.radians(-8), 3, 'Y'); head = Vector(((AT[0] - 50) / 50 * T15 * 1536 / 730 * AT[2], (50 - AT[1]) / 50 * T15 * AT[2], -AT[2])); M = Matrix.Translation(head - R @ HEAD) @ R.to_4x4()
C = Matrix(((1, 0, 0, 0), (0, 0, -1, 0), (0, 1, 0, 0), (0, 0, 0, 1)))                   # V() as a matrix
n_ = R @ Vector((0, 1, 0)); xd = (Vector((1, 0, 0)) - n_ * n_.x).normalized(); zd = xd.cross(n_); Md = Matrix.Translation(M @ Vector((0, 0, 0))) @ Matrix((xd, n_, zd)).transposed().to_4x4()      # the desk lies along the wall; the printer stands on it, turned 8 degrees
def frame(name, m): o = bpy.data.objects.new(name, None); s.collection.objects.link(o); o.matrix_world = C @ m @ C.inverted(); return o
PR, DK = frame('printer', M), frame('desk', Md); cur = [PR]
def own(o): o.parent = cur[0]; return o
# ------------------------------------------------------------------ materials
def plastic(name, hexc, rough=0.42, coat=0.0, bump=0.16, old=None, metal=0.0):
    m = Mat(name); co = m.n('ShaderNodeTexCoord'); g = m.n('ShaderNodeTexNoise', Vector=(co, 'Object'), Scale=1500.0, Detail=3.0, Roughness=0.6); b = m.n('ShaderNodeBump', Strength=bump, Distance=0.0003, Height=(g, 0))
    c = srgb(hexc)
    if old: n = m.n('ShaderNodeTexNoise', Vector=(co, 'Object'), Scale=7.0, Detail=5.0, Roughness=0.6); c = (m.ramp((n, 0), [(0.35, srgb(hexc)), (0.75, srgb(old))]), 0)
    return m.surface(m.n('ShaderNodeBsdfPrincipled', Base__Color=c, Roughness=rough, Metallic=metal, Coat__Weight=coat, Coat__Roughness=0.08, Normal=(b, 0)))
beige, lid, black, rubber = plastic('abs', '#d9d0bd', old='#cbbb97'), plastic('lid', '#cfc5b0', old='#c2b189'), plastic('black', '#17171b', 0.45), plastic('rubber', '#1a1a1c', 0.75, bump=0.4)
steel, blue, inkprint, white = plastic('steel', '#cfd2d6', 0.2, metal=1.0, bump=0.02), plastic('blue', '#2a2599', 0.32, 0.3), plastic('print', '#2c2a33', 0.6, bump=0.0), plastic('cap', '#ece6d8', 0.4)
# ------------------------------------------------------------------ shapes
def tidy(o, bevel=0.0, segs=4, angle=30):
    bm = bmesh.new(); bm.from_mesh(o.data); bmesh.ops.recalc_face_normals(bm, faces=bm.faces); bm.to_mesh(o.data); bm.free()
    if bevel: b = o.modifiers.new('b', 'BEVEL'); b.width = bevel; b.segments = segs; b.limit_method = 'ANGLE'; b.angle_limit = math.radians(angle)
    for p in o.data.polygons: p.use_smooth = True
    w = o.modifiers.new('w', 'WEIGHTED_NORMAL'); w.keep_sharp = True; return own(o)
def bar(name, pts, x0, x1, mat, bevel=0.003, segs=4):      # a side view (z, y) drawn out along x
    n = len(pts); vs = [V(x, y, z) for x in (x0, x1) for z, y in pts]; return tidy(mesh(name, vs, [tuple(range(n)), tuple(range(2 * n - 1, n - 1, -1))] + [(i, (i + 1) % n, n + (i + 1) % n, n + i) for i in range(n)], mat), bevel, segs)
def B_(name, x0, x1, y0, y1, z0, z1, mat, bevel=0.001, segs=3): return bar(name, [(z0, y0), (z1, y0), (z1, y1), (z0, y1)], x0, x1, mat, bevel, segs)
def turned(name, prof, at, mat, axis='x', n=96, ribs=0, depth=0.0):      # a profile (along, r) turned about x or y
    a = np.arange(n) / n * 2 * math.pi; P = []
    for u, r in prof:
        for q in a:
            k = r - depth * max(0.0, math.cos(ribs * q)) ** 0.5 if ribs and depth and r > 0.6 * max(p[1] for p in prof) else r; c, d = k * math.cos(q), k * math.sin(q); P.append(V(at[0] + u, at[1] + c, at[2] + d) if axis == 'x' else V(at[0] + c, at[1] + u, at[2] + d))
    m = len(prof); o = mesh(name, P, [(i * n + j, i * n + (j + 1) % n, (i + 1) * n + (j + 1) % n, (i + 1) * n + j) for i in range(m - 1) for j in range(n)] + [tuple(range(n)), tuple(range((m - 1) * n, m * n))], mat); return tidy(o)
def rod(name, a, b, r, mat): u = b[0] - a[0]; return turned(name, [(0, r * 0.7), (r * 0.3, r), (u - r * 0.3, r), (u, r * 0.7)], a, mat, n=32)
def text(body, size, at, mat, tilt=0.0, align='LEFT', space=1.0):      # tilt: how far the face leans back
    c = bpy.data.curves.new('t', 'FONT'); c.body = body; c.size = size; c.align_x = align; c.align_y = 'CENTER'; c.extrude = 0.00012; c.space_character = space
    if FONT: c.font = bpy.data.fonts.load(FONT, check_existing=True)
    c.materials.append(mat); o = bpy.data.objects.new('t', c); s.collection.objects.link(o); o.location = V(*at); o.rotation_euler = (math.radians(90) - tilt, 0, 0); return own(o)
front, carriage = [], []
# ------------------------------------------------------------------ the case
B_('foot', -0.19, 0.19, 0.0, 0.010, -0.13, 0.13, rubber, 0.002)
low = bar('low', [(-0.150, 0.008), (0.149, 0.008), (0.1525, 0.016), (0.1495, 0.0815), (-0.150, 0.0815)], -0.212, 0.212, beige, 0.0045, 5)
seam = B_('seam', -0.2115, 0.2115, 0.0812, 0.0828, -0.1485, 0.1482, black, 0.0)
rear = bar('rear', [(-0.150, 0.0828), (-0.0765, 0.0828), (-0.0765, 0.106), (-0.084, 0.113), (-0.150, 0.107)], -0.212, 0.212, lid, 0.004, 5)
for sx in (-1, 1): B_('cheek', sx * 0.212 - (0.0175 if sx > 0 else 0), sx * 0.212 + (0.0175 if sx < 0 else 0), 0.0828, 0.1205, -0.079, 0.046, lid, 0.004, 5)
B_('well', -0.196, 0.196, 0.080, 0.0845, -0.078, 0.046, black, 0.0)
cover = bar('cover', [(0.0385, 0.0828), (0.1490, 0.0828), (0.1465, 0.0905), (0.1235, 0.1195), (0.1160, 0.1230), (0.0385, 0.1262)], -0.212, 0.212, lid, 0.0045, 6)
cut = bpy.data.objects.new('cut', bpy.data.meshes.new('cut')); s.collection.objects.link(cut); bm = bmesh.new()                    # the louvres in the cover
for i in range(22):
    q = bmesh.ops.create_cube(bm, size=1.0); x = 0.036 + i * 0.0072
    for v in q['verts']: v.co = V(x + v.co.x * 0.0036, 0.125 + v.co.y * 0.014, 0.0800 + v.co.z * 0.044)
bm.to_mesh(cut.data); bm.free(); own(cut); cut.hide_render = True; cut.display_type = 'WIRE'; bo = cover.modifiers.new('cut', 'BOOLEAN'); bo.object = cut; bo.operation = 'DIFFERENCE'; bo.solver = 'EXACT'; cover.modifiers.move(len(cover.modifiers) - 1, 0)
front += [low, cover, seam]; front.append(B_('grille', 0.030, 0.196, 0.1135, 0.1150, 0.055, 0.105, black, 0.0))
SL = math.atan2(0.1465 - 0.1235, 0.1195 - 0.0905); slope = lambda k, up=0.0004: (0.0905 + 0.029 * k + up * math.sin(SL), 0.1465 - 0.023 * k + up * math.cos(SL))      # a place on the cover's sloping face
y, z = slope(0.52); front.append(text('AVIVA', 0.0195, (-0.1915, y, z), inkprint, SL, space=0.97)); front.append(text('9-PIN / 80 COLUMNS', 0.0068, (0.1915, y, z), inkprint, SL, 'RIGHT', 1.12))
# the front: the display behind its glass, four keys, two lamps
SC = dict(x=-0.047, y=0.0462, w=0.285, h=0.053, z=0.1518)
front.append(B_('bezel', SC['x'] - SC['w'] / 2 - 0.006, SC['x'] + SC['w'] / 2 + 0.006, SC['y'] - SC['h'] / 2 - 0.0045, SC['y'] + SC['h'] / 2 + 0.0045, 0.140, 0.1526, black, 0.0022, 4))
g = Mat('glass'); front.append(B_('screen', SC['x'] - SC['w'] / 2, SC['x'] + SC['w'] / 2, SC['y'] - SC['h'] / 2, SC['y'] + SC['h'] / 2, 0.141, 0.1529, g.surface(g.n('ShaderNodeBsdfPrincipled', Base__Color=srgb('#0c1050'), Roughness=0.25, Coat__Weight=0.6, Coat__Roughness=0.05, Emission__Color=srgb('#2b34c8'), Emission__Strength=0.16)), 0.0006))
for i, (t, m_) in enumerate((('ON LINE', blue), ('LINE FEED', white), ('FORM FEED', white))):
    x = 0.1235 + i * 0.0285; front.append(B_('key', x - 0.0098, x + 0.0098, 0.0245, 0.0365, 0.148, 0.1552, m_, 0.0016, 4)); front.append(text(t, 0.0036, (x, 0.0455, 0.1511), inkprint, 0.045, 'CENTER', 1.1))
for i, c in enumerate(('#7dff8a', '#7dff8a', '#5a2a22')):
    e = Mat('led'); x = 0.1235 + i * 0.0285; front.append(turned('led', [(0, 0.0022), (0.0012, 0.0021), (0.0021, 0.0012), (0.0024, 0.0001)], (0, 0, 0), e.surface(e.n('ShaderNodeEmission', Color=srgb(c), Strength=2.4 if i < 2 else 0.25)), 'y', 24)); front[-1].rotation_euler = (math.radians(90), 0, 0); front[-1].location = V(x, 0.0575, 0.1500)
# ------------------------------------------------------------------ the works: roller, rails, tractors, the bail
rod('platen', (-0.194, 0.0965, -0.0535), (0.194, 0.0965, -0.0535), 0.0165, rubber); rod('shaft', (-0.2, 0.0965, -0.0535), (0.236, 0.0965, -0.0535), 0.0036, steel)
turned('knob', [(0, 0.015), (0.0015, 0.0195), (0.004, 0.0212), (0.0215, 0.0212), (0.0240, 0.0195), (0.0250, 0.0150), (0.0252, 0.0)], (0.2145, 0.0965, -0.0535), black, n=360, ribs=30, depth=0.0013)
for z, yy in ((0.0125, 0.1100), (-0.0085, 0.1015)): rod('rail', (-0.196, yy, z), (0.196, yy, z), 0.0030, steel)
B_('belt', -0.19, 0.19, 0.1035, 0.1090, 0.0225, 0.0240, rubber, 0.0002)
lean = math.radians(8); sheet_z = lambda y: -0.035 - (y - 0.095) * math.tan(lean)
for sx in (-1, 1):
    x = sx * 0.1115; B_('tractor', x - 0.0155, x + 0.0155, 0.098, 0.142, -0.078, sheet_z(0.12) - 0.0035, black, 0.0025, 4)
    f = B_('flap', x - 0.0150, x + 0.0150, 0.1035, 0.1475, sheet_z(0.12) + 0.0012, sheet_z(0.12) + 0.0052, black, 0.0016, 4); f.rotation_euler = (0, 0, 0); front.append(f)
    for k in range(3): front.append(B_('slot', x - 0.0022, x + 0.0022, 0.1105 + k * 0.0127, 0.1165 + k * 0.0127, sheet_z(0.12) + 0.0045, sheet_z(0.12) + 0.0054, rubber, 0.0004))
    front.append(B_('lever', x + sx * 0.0150, x + sx * 0.0195, 0.112, 0.138, sheet_z(0.12) - 0.002, sheet_z(0.12) + 0.006, blue, 0.0012))
zb = sheet_z(0.1585) + 0.0055; front.append(rod('bail', (-0.176, 0.1585, zb), (0.176, 0.1585, zb), 0.0019, steel))
for x in (-0.055, 0.055): front.append(turned('roller', [(0, 0.0036), (0.0008, 0.0046), (0.0152, 0.0046), (0.016, 0.0036)], (x - 0.008, 0.1585, zb), rubber, n=40))
for sx in (-1, 1): front.append(bar('arm', [(zb - 0.003, 0.162), (zb + 0.003, 0.162), (-0.024, 0.104), (-0.034, 0.104)], sx * 0.176 - 0.0011, sx * 0.176 + 0.0011, steel, 0.0006))
# ------------------------------------------------------------------ the print head, in the middle of its travel
carriage += [B_('sled', -0.024, 0.024, 0.099, 0.1165, -0.014, 0.0215, black, 0.002), B_('nose', -0.0085, 0.0085, 0.106, 0.122, -0.0325, -0.010, black, 0.002)]
carriage += [B_('fin', -0.0165 + k * 0.0042, -0.0150 + k * 0.0042, 0.1165, 0.1345, -0.0115, 0.0135, steel, 0.0004) for k in range(8)] + [B_('base', -0.0185, 0.0180, 0.1160, 0.1190, -0.0135, 0.0155, steel, 0.0008)]
carriage += [bar('ribbon', [(-0.026, 0.1165), (0.012, 0.1165), (0.0135, 0.1285), (-0.019, 0.1325), (-0.026, 0.128)], a, b, blue, 0.0024) for a, b in ((-0.0555, -0.0200), (0.0195, 0.0555))]
carriage += [turned('winder', [(0, 0.0072), (0.0008, 0.0082), (0.0042, 0.0082), (0.0050, 0.0070)], (0.0375, 0.1300, 0.0), white, 'y', 120, 12, 0.0009)]
# ------------------------------------------------------------------ the paper: the page draws it; here it only throws its shadow and its light
L1, RA = 0.30, 0.07; pts = [(-0.034, 0.066)] + [(-0.035 - d * math.sin(lean), 0.095 + d * math.cos(lean)) for d in np.linspace(0, L1, 12)]
for q in np.linspace(lean, math.pi, 24)[1:]: pts.append((pts[12][0] + RA * (math.cos(q) - math.cos(lean)), pts[12][1] + RA * (math.sin(q) - math.sin(lean))))
pts += [(pts[-1][0], y) for y in np.linspace(pts[-1][1], -0.05, 8)[1:]]
strip = own(mesh('paper', [V(x, y, z) for z, y in pts for x in (-0.118, 0.118)], [(2 * i, 2 * i + 1, 2 * i + 3, 2 * i + 2) for i in range(len(pts) - 1)], paper(trans=0.25), True)); strip.visible_camera = False
# ------------------------------------------------------------------ the desk and what is on it
cur[0] = DK
wd = Mat('teak'); co = wd.n('ShaderNodeTexCoord'); mp = wd.n('ShaderNodeMapping', Vector=(co, 'Object')); mp.inputs['Scale'].default_value = (1.0, 14.0, 14.0); n1 = wd.n('ShaderNodeTexNoise', Vector=(mp, 0), Scale=3.2, Detail=9.0, Roughness=0.62, Distortion=0.7); n2 = wd.n('ShaderNodeTexNoise', Vector=(mp, 0), Scale=38.0, Detail=5.0, Roughness=0.7)
mixn = wd.n('ShaderNodeMath', {'operation': 'MULTIPLY_ADD'}, _0=(n2, 0), _1=0.35, _2=(n1, 0)); b = wd.n('ShaderNodeBump', Strength=0.12, Distance=0.0006, Height=(mixn, 0))
teak = wd.surface(wd.n('ShaderNodeBsdfPrincipled', Base__Color=(wd.ramp((mixn, 0), [(0.42, srgb('#5e3520')), (0.62, srgb('#8d5532')), (0.84, srgb('#a96c42'))]), 0), Roughness=0.36, Coat__Weight=0.25, Coat__Roughness=0.2, Normal=(b, 0)))
bar('desk', [(-0.215, -0.034), (0.60, -0.034), (0.60, 0.0), (-0.215, 0.0)], -1.6, 1.9, teak, 0.0045, 5)
# a stack of continuous paper, folded in its perforations
SX0, SZ0, SZ1, ST = 0.665, -0.190, 0.090, 0.052; pg = Image.new('RGB', (944, 1120), '#f6f5ef'); d = ImageDraw.Draw(pg)
for k in range(9): d.rectangle((52, 40 + k * 132, 892, 40 + k * 132 + 66), fill='#d3e2ee')
for k in range(24):
    for x in (26, 918): d.ellipse((x - 8, 22 + k * 48.0 - 8, x + 8, 22 + k * 48.0 + 8), fill='#4b4640')
pg.save(TMP + '/page.png'); pm = Mat('page'); page = pm.surface(pm.n('ShaderNodeBsdfDiffuse', Color=(pm.n('ShaderNodeTexImage', {'image': bpy.data.images.load(TMP + '/page.png')}, Vector=(pm.n('ShaderNodeUVMap'), 0)), 0)))
for k in range(80): e = rnd.normal(0, 0.0005, 3); bar('fold', [(SZ0 + e[1], ST * k / 80), (SZ1 + e[2], ST * k / 80), (SZ1 + e[2], ST * (k + 0.62) / 80), (SZ0 + e[1], ST * (k + 0.62) / 80)], SX0 + e[0], SX0 + 0.236 + e[0], white, 0.0)
own(grid(lambda u, v: V(SX0 + u * 0.236, ST + 0.0004 + 0.004 * math.sin(math.pi * u) * v ** 3, SZ0 + v * (SZ1 - SZ0)), 24, 40, 'top', page))
# a jar of paper jam
def lathe(name, prof, at, mat, n=128): return turned(name, prof, at, mat, 'y', n)
J = (0.520, 0.0, 0.005); gl = Mat('jar'); glass = gl.surface(gl.n('ShaderNodeBsdfPrincipled', Base__Color=(0.97, 1.0, 0.99), Roughness=0.0, IOR=1.45, Transmission__Weight=1.0))
jm = Mat('jam'); jn = jm.n('ShaderNodeTexNoise', Vector=(jm.n('ShaderNodeTexCoord'), 'Object'), Scale=130.0, Detail=3.0); jam = jm.surface(jm.n('ShaderNodeBsdfPrincipled', Base__Color=(jm.ramp((jn, 0), [(0.40, srgb('#6d0712')), (0.62, srgb('#b0141f')), (0.74, srgb('#d8552f'))]), 0), Roughness=0.18, Subsurface__Weight=0.5, Subsurface__Radius=(0.012, 0.002, 0.001), Subsurface__Scale=0.6, Coat__Weight=1.0))
lathe('glass', [(0.0, 0.0290), (0.0015, 0.0318), (0.006, 0.0332), (0.052, 0.0332), (0.0585, 0.0315), (0.0625, 0.0285), (0.0700, 0.0280)], J, glass); lathe('jam', [(0.0028, 0.0285), (0.007, 0.0312), (0.050, 0.0312), (0.0545, 0.0302), (0.0555, 0.0)], J, jam)
lathe('lid', [(0.0605, 0.0308), (0.0615, 0.0318), (0.0715, 0.0318), (0.0735, 0.0306), (0.0742, 0.0280), (0.0736, 0.0262), (0.0736, 0.0)], J, plastic('lidj', '#f2efe8', 0.28, 0.5, 0.03))
im = Image.new('RGB', (1500, 560), '#f4f1e8'); d = ImageDraw.Draw(im); f_ = lambda z: ImageFont.truetype(FONT, z) if FONT else ImageFont.load_default()
d.rectangle((18, 18, 1482, 542), outline='#2a2599', width=7)
for t, z, y in (('PAPER', 118, 128), ('JAM', 262, 292), ('May contain printer.', 58, 468)): d.text((750, y), t, font=f_(z), fill='#2a2599', anchor='mm', stroke_width=5 if z > 100 else 1, stroke_fill='#2a2599')
im.save(TMP + '/jam.png'); lm = Mat('label'); it = lm.n('ShaderNodeTexImage', {'image': bpy.data.images.load(TMP + '/jam.png')}, Vector=(lm.n('ShaderNodeUVMap'), 0)); lab = lm.surface(lm.n('ShaderNodeBsdfPrincipled', Base__Color=(it, 0), Roughness=0.7))
a0 = math.radians(-14); own(grid(lambda u, v: V(J[0] + 0.03345 * math.sin(a0 + (u - 0.5) * 2.55), 0.010 + v * 0.0365, J[2] + 0.03345 * math.cos(a0 + (u - 0.5) * 2.55)), 72, 4, 'label', lab))
# a teaspoon that has been in it
def spoon(u, v, at=(0.405, 0.110), a=math.radians(-62), L=0.138):
    b_ = max(0.0, 1 - ((u - 0.17) / 0.17) ** 2) if u < 0.34 else 0.0; neck = 0.0022 + 0.0040 * max(0.0, (u - 0.36) / 0.64) ** 1.4; end = math.sqrt(max(0.0, 1 - max(0.0, (u - 0.955) / 0.045) ** 2)); w = max(0.0152 * math.sqrt(b_) * (1.06 - 0.35 * u), neck * end if u > 0.17 else 0.0); q = (v - 0.5) * 2
    y = 0.0022 + 0.0068 * b_ * 0 + 0.0085 * math.sin(math.pi * min(1.0, max(0.0, (u - 0.10) / 0.62))) ** 1.5 + (0.0066 * q * q * b_ if u < 0.34 else 0.0006 * (1 - q * q)); x, z = q * w, (0.5 - u) * L
    return V(at[0] + x * math.cos(a) + z * math.sin(a), y, at[1] - x * math.sin(a) + z * math.cos(a))
sp = own(grid(spoon, 90, 12, 'spoon', steel)); so = sp.modifiers.new('s', 'SOLIDIFY'); so.thickness = 0.0011
# ------------------------------------------------------------------ light: the page's lamp (lights.js blinds) through the page's blinds (wall.js), seen from the camera
key = light('SPOT', V(-2.3725, 1.8035, 1.7256), V(0.05, -0.10, -1.1), arg('sun', 1150.0), srgb('#ffe0b4'), size=0.012, spot=34, blend=0.2)
fill = light('AREA', V(1.6, 0.6, 0.6), V(0, -0.1, -1.0), 9.0, srgb('#c4d6d2'), size=1.4); fill.visible_camera = fill.visible_glossy = False; world((0.70, 0.80, 0.80), arg('sky', 0.62))
soft = light('AREA', V(-0.9, 1.1, -0.2), V(-0.2, -0.1, -1.0), 5.0, (1.0, 0.95, 0.86), size=0.5, size_y=0.9); soft.visible_camera = False              # the window itself, in the polished parts
cur[0] = frame('blinds', Matrix.Translation(Vector((-0.53565, 0.48377, -0.7))) @ Matrix.Rotation(-0.10, 4, 'Z')); dk = plastic('slats', '#707070', 0.9); slats = []
def slat(w, h, x, y): o = own(mesh('slat', [V(x - w / 2, y - h / 2, 0), V(x + w / 2, y - h / 2, 0), V(x + w / 2, y + h / 2, 0), V(x - w / 2, y + h / 2, 0)], [(0, 1, 2, 3)], dk)); o.visible_camera = o.visible_glossy = o.visible_diffuse = o.visible_transmission = False; slats.append(o)
for a in [(3, 1.6, 0, 1.19), (1.2, 4, 1.24, -0.6), (1.2, 4, -1.24, -0.6), (0.022, 1.8, 0, -0.5)] + [(1.3, 0.0235, 0, -0.376 + 0.047 * i) for i in range(-22, 17)]: slat(*a)
wm = Mat('wall'); wall = mesh('wall', [V(-6, -4, -1.5), V(6, -4, -1.5), V(6, 4, -1.5), V(-6, 4, -1.5)], [(0, 1, 2, 3)], wm.surface(wm.n('ShaderNodeBsdfDiffuse', Color=srgb('#A8C0AC')))); wall.visible_camera = False      # its colour lies on everything
# ------------------------------------------------------------------ the camera and the passes
hh = FRAME['y1'] - FRAME['y0']; ww = FRAME['x1'] - FRAME['x0']; H = round(W * hh / ww); cam = camera(V(0, 0, 0), V(0, 0, -1), 2 * math.degrees(math.atan(hh / 2)), ww / hh); cam.data.shift_x = (FRAME['x0'] + FRAME['x1']) / 2 / hh; cam.data.shift_y = (FRAME['y0'] + FRAME['y1']) / 2 / hh
s.render.film_transparent = True; every = [o for o in s.objects if o.type in ('MESH', 'FONT', 'CURVE') and o not in slats and o is not wall and o is not strip and o is not cut]
def show(objs):
    for o in every: o.visible_camera = o in objs
rest = [o for o in every if o not in carriage]; ev = arg('ev', 0.0); P = {k: f'{TMP}/pr-{k}.png' for k in ('sun', 'shade', 'front', 'shadow', 'head')}
if 'sun' in ONLY: show(rest); render(P['sun'], W, H, SPP, alpha=True, exposure=ev)
if 'head' in ONLY:                                             # no stripes on it: it travels through them
    show(carriage)
    for o in slats: o.hide_render = True
    e = key.data.energy; key.data.energy = e * 0.55; render(P['head'], W, H, SPP, alpha=True, exposure=ev); key.data.energy = e
    for o in slats: o.hide_render = False
if 'shade' in ONLY: show(rest); key.hide_render = True; render(P['shade'], W, H, SPP, alpha=True, exposure=ev); key.hide_render = False
if 'front' in ONLY:                                            # what hides the paper: white, everything behind it cut out
    for o in every: o.is_holdout = o not in front
    show(rest); render(P['front'], W, H, 24, alpha=True)
    for o in every: o.is_holdout = False
if 'shadow' in ONLY:                                           # what it all throws on the wall
    for o in every: o.visible_camera = False
    for o in slats: o.hide_render = True
    wall.visible_camera = True; wall.is_shadow_catcher = True; render(P['shadow'], W, H, SPP, alpha=True, view='Standard', look='None')
px = lambda k: np.asarray(Image.open(P[k]).convert('RGBA')).astype(np.float32) / 255
if all(os.path.exists(P[k]) for k in ('sun', 'shade', 'front', 'shadow')):
    A, S_, F_, Z = px('sun'), px('shade'), px('front')[..., 3], np.clip((px('shadow')[..., 3] - 0.05) / 0.95, 0, 1) * arg('cast', 0.62); al = A[..., 3] + Z * (1 - A[..., 3]); sh = np.array((0.10, 0.17, 0.16)); fin = lambda rgb, a: Image.fromarray((np.dstack([rgb, a]).clip(0, 1) * 255 + 0.5).astype(np.uint8), 'RGBA')
    rgb = (A[..., :3] * A[..., 3:] + sh * (Z * (1 - A[..., 3]))[..., None]) / np.maximum(al, 1e-4)[..., None]; known = al > 0.02
    for _ in range(5):                                         # past an edge its colour goes on, so that no lookup there picks up black
        w = known.astype(np.float32)[..., None]; acc = sum(np.roll(rgb * w, d_, (0, 1)) for d_ in ((0, 1), (0, -1), (1, 0), (-1, 0))); n = sum(np.roll(w, d_, (0, 1)) for d_ in ((0, 1), (0, -1), (1, 0), (-1, 0))); new = ~known & (n[..., 0] > 0); rgb[new] = (acc / np.maximum(n, 1))[new]; known |= new
    fin(rgb, al).save(OUT + '/printer.png'); fin(S_[..., :3], F_).save(OUT + '/printer-shade.png')
if os.path.exists(P['head']):
    im = Image.open(P['head']).convert('RGBA'); bb = im.getchannel('A').point(lambda v: 255 if v > 3 else 0).getbbox(); bb = (bb[0] - 2, bb[1] - 2, bb[2] + 2, bb[3] + 2); im.crop(bb).save(OUT + '/printer-head.png'); f3 = lambda v: round(v, 5)
    print('head crop (tangents: left, right, bottom, top):', f3(FRAME['x0'] + bb[0] / W * ww), f3(FRAME['x0'] + bb[2] / W * ww), f3(FRAME['y1'] - bb[3] / H * hh), f3(FRAME['y1'] - bb[1] / H * hh))
print('size', W, H, 'head at', tuple(round(v, 5) for v in head))
