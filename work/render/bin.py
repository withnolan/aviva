"""s13b: a brass waste paper basket on the parquet, in the last sun through a tall window on the right. docs/js/evening.js has the same numbers.
--pass=sun, shade: the room with the basket's shadow in it, the basket itself unseen (its foot plate shows); back, front: the basket's far and near half, on
alpha, cropped to FRAME; beauty: everything, with a few paper balls to match the live ones by."""
import sys, os; sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from common import *
out = sys.argv[1]; W = arg('w', 960); SPP = arg('spp', 32); PASS = arg('pass', 'beauty'); s = reset(); random.seed(7)
# the camera (evening.js EVENING, VIEW): what it looks at, from how far, how steeply; its frame as tangents
AT, DIST, PITCH = (arg('ax', -0.06), arg('ay', 0.20), 0.0), arg('dist', 1.24), math.radians(arg('pitch', -14.0))
X, B, T_ = 0.66, -0.36, 0.30
EYE = V(AT[0], AT[1] - math.sin(PITCH) * DIST, AT[2] + math.cos(PITCH) * DIST)
# the basket (paper/cleanup.js has the same cone): foot radius, rim radius, height; RODS lean by TWIST radians on their way up
C, R0, R1, HB, RODS, TWIST = (0.2, -0.06), 0.1204, 0.14, 0.29, arg('rods', 40), arg('twist', 0.55)
R = lambda y: R0 + (R1 - R0) * y / HB
SUN = V(arg('sx', 0.84), arg('sy', 0.30), arg('sz', -0.45)).normalized(); ZW = -0.95

def on(a, r, y): return V(C[0] + r * math.sin(a), y, C[1] + r * math.cos(a))        # a = 0 faces the visitor
FRONT = math.atan2(AT[0] - C[0], EYE[1] * -1 - C[1])                                # the eye's bearing from the basket
def near(a): return math.cos(a - FRONT) > 0

# ---- materials
def brass(name, rough, col='#d8a24c', grain=None):
    m = Mat(name); co = m.n('ShaderNodeTexCoord'); mp = m.n('ShaderNodeMapping', Vector=(co, 'Object'), Scale=grain or (9, 9, 9))
    n = m.n('ShaderNodeTexNoise', Vector=(mp, 0), Scale=1.0 if grain else 6.0, Detail=5.0); c = srgb(col)
    rr = m.ramp((n, 0), [(0.3, (rough * 0.72,) * 3), (0.75, (rough * 1.35,) * 3)]); tone = m.ramp((n, 0), [(0.25, tuple(x * 0.86 for x in c)), (0.7, c)])
    b = m.n('ShaderNodeBump', Strength=0.10 if grain else 0.03, Distance=0.0003, Height=(n, 0))
    return m.surface(m.n('ShaderNodeBsdfPrincipled', Base__Color=(tone, 0), Metallic=1.0, Roughness=(rr, 0), Normal=(b, 0)))
rod_m, rim_m, foot_m = brass('rod', 0.20), brass('rim', 0.15), brass('foot', 0.24, grain=(3, 3, 420))
dm = Mat('ink'); ink = dm.surface(dm.n('ShaderNodeBsdfPrincipled', Base__Color=srgb('#141a2c'), Roughness=0.32))

# ---- geometry: tubes along a path, in a near and a far part (the far one runs a little under the near one)
parts = {'near': [], 'far': []}
def tube(name, path, r, mat, closed=False, sides=14):
    vs, fs, n = [], [], len(path)
    for i, p in enumerate(path):
        t = (path[(i + 1) % n] - path[i - 1]) if closed else (path[min(i + 1, n - 1)] - path[max(i - 1, 0)]); t.normalize()
        u = t.cross(Vector((0.013, 0.027, 1)) if abs(t.z) < 0.9 else Vector((1, 0.02, 0.01))).normalized(); w = t.cross(u)
        vs += [p + (u * math.cos(k / sides * 2 * math.pi) + w * math.sin(k / sides * 2 * math.pi)) * r for k in range(sides)]
    for i in range(n if closed else n - 1):
        for k in range(sides): a, b = i * sides, ((i + 1) % n) * sides; fs.append((a + k, a + (k + 1) % sides, b + (k + 1) % sides, b + k))
    return mesh(name, vs, fs, mat, True)
def split(name, fn, a0, a1, n, r, mat, sides=14):
    """fn(t) -> (bearing, radius, height): one tube, cut where it passes from the near side to the far one"""
    P = [fn(a0 + (a1 - a0) * i / n) for i in range(n + 1)]; run, side = [P[0]], near((P[0][0] + P[1][0]) / 2)
    def end(run, side): parts['near' if side else 'far'].append(tube(name, [on(*p) for p in run], r, mat, sides=sides))
    for i in range(1, n + 1):
        run.append(P[i])
        if i == n: end(run, side); break
        k = near((P[i][0] + P[i + 1][0]) / 2)
        if k != side:
            if not side: run += P[i + 1:i + 3]                                       # the far part goes on under the near one
            end(run, side); run = [P[i]] if k else [P[max(0, i - 2)], P[i - 1], P[i]]; side = k
for i in range(RODS): split('rod', lambda t, i=i: (i / RODS * 2 * math.pi + TWIST * (t - 0.5), R(0.02 + t * 0.268), 0.02 + t * 0.268), 0, 1, 40, 0.0015, rod_m)
ring = lambda name, rr, y, r, mat: split(name, lambda t: (FRONT + math.pi / 2 + t, rr, y), 0, 2 * math.pi, 240, r, mat, 20)
ring('rim', R1, HB, 0.0048, rim_m); ring('collar', R(0.262) - 0.0028, 0.262, 0.0013, rim_m); ring('hoop', R(0.115) - 0.0028, 0.115, 0.0011, rim_m)
def turned(name, prof, mat):
    """a turned part: its profile (radius, height) all the way round, near and far"""
    n = 200
    for side, a0, a1 in (('near', FRONT - math.pi / 2, FRONT + math.pi / 2), ('far', FRONT + math.pi / 2 - 0.02, FRONT + 1.5 * math.pi + 0.02)):
        parts[side].append(grid(lambda u, v: on(a0 + (a1 - a0) * u, *prof[min(len(prof) - 1, round(v * (len(prof) - 1)))]), n // 2, len(prof) - 1, name, mat))
FH = 0.040                                                                          # the foot: a turned band with a bead at each edge
rf = lambda y: R(y) + 0.0022
bead = lambda y0, r, n=9: [(rf(y0) + r * math.sin(math.pi * k / n), y0 - r * math.cos(math.pi * k / n)) for k in range(n + 1)]
turned('foot', bead(0.0036, 0.0034) + [(rf(0.008), 0.008), (rf(FH - 0.006), FH - 0.006)] + bead(FH - 0.0028, 0.0026) + [(rf(FH) - 0.0045, FH - 0.001), (rf(0.006) - 0.0045, 0.006)], foot_m)
nd = 96; disc = mesh('disc', [on(0, 0, 0.005)] + [on(k / nd * 2 * math.pi, R0 - 0.001, 0.005) for k in range(nd)], [(0, 1 + k, 1 + (k + 1) % nd) for k in range(nd)], foot_m)
fc = bpy.data.curves.new('word', 'FONT'); fc.body = 'PAPER'; fc.size = 0.0235; fc.space_character = 1.35; fc.align_x = 'CENTER'; fc.extrude = 0.00012
if arg('font', ''): fc.font = bpy.data.fonts.load(arg('font', ''))
fo = bpy.data.objects.new('word', fc); s.collection.objects.link(fo); bpy.context.view_layer.update()
me = bpy.data.meshes.new_from_object(fo.evaluated_get(bpy.context.evaluated_depsgraph_get())); bpy.data.objects.remove(fo)
bm_ = __import__('bmesh').new(); bm_.from_mesh(me); __import__('bmesh').ops.subdivide_edges(bm_, edges=[e for e in bm_.edges if e.calc_length() > 0.0015], cuts=3); bm_.to_mesh(me)
WB = arg('word', 0.05)                                                              # the word's bearing
for v in me.vertices: x, y, z = v.co; h = 0.0118 + y; v.co = on(FRONT + WB + x / R0, rf(h) + 0.00015 + z, h)
wo = bpy.data.objects.new('word', me); s.collection.objects.link(wo); me.materials.append(ink); parts['near'].append(wo)

# ---- the room: oak in a herringbone, a painted wall with a moulded foot, a socket nobody uses
om = Mat('oak'); uv = om.n('ShaderNodeUVMap', {'uv_map': 'uv'}); at = om.n('ShaderNodeAttribute', {'attribute_name': 'tone'})
g1 = om.n('ShaderNodeTexNoise', Vector=(om.n('ShaderNodeMapping', Vector=(uv, 0), Scale=(2.6, 46, 1)), 0), Scale=1.0, Detail=7.0, Roughness=0.62, Distortion=1.1)
g2 = om.n('ShaderNodeTexNoise', Vector=(om.n('ShaderNodeMapping', Vector=(uv, 0), Scale=(24, 900, 1)), 0), Scale=1.0, Detail=3.0, Roughness=0.6)
sep = om.n('ShaderNodeSeparateColor'); om.t.links.new(at.outputs['Color'], sep.inputs[0])
sm = om.n('ShaderNodeMath', {'operation': 'MULTIPLY_ADD'}, _0=(g1, 0), _1=0.66, _2=om.n('ShaderNodeMath', {'operation': 'MULTIPLY_ADD'}, _0=(g2, 0), _1=0.22, _2=om.n('ShaderNodeMath', {'operation': 'MULTIPLY'}, _0=(sep, 0), _1=0.24)))
oc = om.ramp((sm, 0), [(0.28, srgb('#4b3522')), (0.46, srgb('#7d5c3c')), (0.62, srgb('#a07a51')), (0.80, srgb('#b9946a'))])
orr = om.ramp((g1, 0), [(0.3, (0.30,) * 3), (0.7, (0.44,) * 3)]); obu = om.n('ShaderNodeBump', Strength=0.16, Distance=0.0003, Height=(sm, 0))
oak = om.surface(om.n('ShaderNodeBsdfPrincipled', Base__Color=(oc, 0), Roughness=(orr, 0), Normal=(obu, 0), Coat__Weight=arg('coat', 0.22), Coat__Roughness=0.22))
NW, BW = 5, arg('block', 0.062); vs, fs, uvs, tone = [], [], [], []
def block(x, y, dx, dy):
    """one block of the herringbone, in the pattern's own square grid (turned 45 degrees), its edges eased, a hair higher or lower than the next"""
    L, S_ = max(dx, dy) * BW, BW; h = random.uniform(-0.00016, 0.00016); tx, ty = random.uniform(-1, 1) * 0.0016, random.uniform(-1, 1) * 0.0016; t = random.random(); ou, ov = random.uniform(0, 50), random.uniform(0, 50)
    cx, cy = (x + dx / 2) * BW, (y + dy / 2) * BW; hx, hy = dx * BW / 2 - 0.00012, dy * BW / 2 - 0.00012; k = len(vs); q = math.sqrt(0.5)
    wx, wz = (cx - cy) * q, (cx + cy) * q - 0.6
    if not (-2.3 < wx < 2.3 and ZW - 0.3 < wz < 1.5): return
    for e, dh in ((0.0, -0.0007), (0.00045, 0.0)):
        for sx, sy in ((-1, -1), (1, -1), (1, 1), (-1, 1)):
            a, b = sx * (hx - e), sy * (hy - e); px, py = cx + a, cy + b
            vs.append(V((px - py) * q, h + dh + a * tx + b * ty, (px + py) * q - 0.6)); uvs.append((ou + (a if dx > dy else b), ov + (b if dx > dy else a))); tone.append(t)
    fs.append((k + 7, k + 6, k + 5, k + 4))
    for i in range(4): j = (i + 1) % 4; fs.append((k + 4 + i, k + 4 + j, k + j, k + i))
for y in range(-45, 60):
    for m in range(-8, 9): block(y + 2 * NW * m, y, NW, 1); block(y, y - 2 * NW * m - (2 * NW - 1), 1, NW)
floor = mesh('floor', vs, fs, oak, False, uvs); ca = floor.data.color_attributes.new('tone', 'FLOAT_COLOR', 'POINT')
for i, t in enumerate(tone): ca.data[i].color = (t, t, t, 1)
ud = Mat('under'); mesh('under', [V(-6, -0.0016, 5), V(6, -0.0016, 5), V(6, -0.0016, ZW), V(-6, -0.0016, ZW)], [(0, 1, 2, 3)], ud.surface(ud.n('ShaderNodeBsdfDiffuse', Color=(0.012, 0.009, 0.007))))
wm = Mat('wall'); wc = wm.n('ShaderNodeTexCoord'); w1 = wm.n('ShaderNodeTexNoise', Vector=(wc, 'Object'), Scale=2.4, Detail=7.0, Roughness=0.55); w2 = wm.n('ShaderNodeTexNoise', Vector=(wc, 'Object'), Scale=260.0, Detail=3.0)
wh = wm.n('ShaderNodeMath', {'operation': 'MULTIPLY_ADD'}, _0=(w1, 0), _1=3.0, _2=(w2, 0)); wb = wm.n('ShaderNodeBump', Strength=0.20, Distance=0.0011, Height=(wh, 0))
wt = wm.ramp((w1, 0), [(0.3, srgb(arg('wa', '#4c5a75'))), (0.72, srgb(arg('wb', '#5a6985')))])
wall = wm.surface(wm.n('ShaderNodeBsdfPrincipled', Base__Color=(wt, 0), Roughness=0.72, Normal=(wb, 0)))
wo_ = mesh('wall', [V(-6, 0, ZW), V(6, 0, ZW), V(6, 4, ZW), V(-6, 4, ZW)], [(0, 1, 2, 3)], wall)
tm = Mat('trim'); trim = tm.surface(tm.n('ShaderNodeBsdfPrincipled', Base__Color=srgb('#5f6e8b'), Roughness=0.36))
prof = [(0.018, 0.0), (0.018, 0.086), (0.016, 0.089), (0.013, 0.090), (0.0125, 0.094)] + [(0.0125 - 0.0075 * math.sin(k / 8 * math.pi / 2), 0.094 + 0.012 * (1 - math.cos(k / 8 * math.pi / 2))) for k in range(1, 9)] + [(0.004, 0.1065), (0.0, 0.1068)]
grid(lambda u, v: V(-6 + 12 * u, prof[round(v * (len(prof) - 1))][1], ZW + prof[round(v * (len(prof) - 1))][0]), 1, len(prof) - 1, 'skirting', trim, False)
em = Mat('plastic'); white = em.surface(em.n('ShaderNodeBsdfPrincipled', Base__Color=srgb('#b9bdc6'), Roughness=0.3)); hm = Mat('hole'); hole = hm.surface(hm.n('ShaderNodeBsdfDiffuse', Color=(0.012, 0.012, 0.014)))
sx, sy_ = arg('socket', 0.80), 0.30
box('plate', (0.152, 0.010, 0.081), V(sx, sy_, ZW + 0.005), white, 0.0035)
for cx in (sx - 0.0355, sx + 0.0355):
    for r, z, dp in ((0.0205, 0.0098, 0.0016), (0.0188, 0.0102, 0.0016)):
        bpy.ops.mesh.primitive_cylinder_add(vertices=64, radius=r, depth=dp, location=V(cx, sy_, ZW + z), rotation=(math.pi / 2, 0, 0)); bpy.context.object.data.materials.append(white if r > 0.02 else hole if False else white); bpy.context.object.name = 'plug'
    for dx in (-0.0095, 0.0095): bpy.ops.mesh.primitive_cylinder_add(vertices=24, radius=0.0025, depth=0.0008, location=V(cx + dx, sy_, ZW + 0.0112), rotation=(math.pi / 2, 0, 0)); bpy.context.object.data.materials.append(hole); bpy.context.object.name = 'plug'

# ---- light: the sun through the panes of a tall window (a mask up the beam, POOL on the floor), blue evening sky, a soft box only the brass sees
sun = light('SUN', SUN * 4, Vector((0, 0, 0)), arg('sun', 30.0), tuple(float(x) for x in arg('sunc', '1.0,0.62,0.31').split(',')), angle=arg('soft', 0.55))
hx, hz = SUN.x / SUN.z, -SUN.y / SUN.z                                              # how far the beam runs on the floor per metre of height
POOL = dict(o=(arg('ox', 1.55), arg('oz', -1.06)), u=(arg('ul', -4.2), arg('ul', -4.2) * SUN.y / SUN.x * -1), w=(0.0, arg('ww', 0.92)), nu=arg('nu', 6), nw=arg('nw', 3), bar=arg('mb', 0.030))
bk = Mat('gobo'); black = bk.surface(bk.n('ShaderNodeBsdfDiffuse', Color=(0, 0, 0))); O, U_, W_ = POOL['o'], POOL['u'], POOL['w']; LX, LZ = SUN.x, -SUN.y
def at_(a, b): q = V(O[0] + U_[0] * a + W_[0] * b, 0, O[1] + U_[1] * a + W_[1] * b); return q + SUN * (2.6 - q.dot(SUN))
def quad(a0, a1, b0, b1):
    o = mesh('gobo', [at_(a0, b0), at_(a1, b0), at_(a1, b1), at_(a0, b1)], [(0, 1, 2, 3)], black); o.visible_camera = o.visible_diffuse = o.visible_glossy = o.visible_transmission = False
F = 9; quad(-F, 0, -F, F); quad(1, F, -F, F); quad(0, 1, -F, 0); quad(0, 1, 1, F); ba, bb = POOL['bar'] / math.hypot(*U_) / 2 * 2.2, POOL['bar'] / math.hypot(*W_) / 2
for i in range(1, POOL['nu']): quad(i / POOL['nu'] - ba, i / POOL['nu'] + ba, 0, 1)
for i in range(1, POOL['nw']): quad(0, 1, i / POOL['nw'] - bb, i / POOL['nw'] + bb)
wo_.visible_shadow = False
world(tuple(float(x) for x in arg('skyc', '0.42,0.60,1.0').split(',')), arg('sky', 0.42)); light('AREA', V(-1.4, 1.9, 1.7), V(0.1, 0.1, 0), arg('fill', 1.6), (0.62, 0.76, 1.0), size=1.6)
bx = Mat('box'); sb = mesh('softbox', [V(-1.9, 0.3, 1.9), V(-0.7, 0.3, 2.5), V(-0.7, 1.9, 2.3), V(-1.9, 1.9, 1.7)], [(0, 1, 2, 3)], bx.surface(bx.n('ShaderNodeEmission', Color=(0.72, 0.83, 1.0), Strength=arg('box', 1.1))))
sb.visible_camera = sb.visible_diffuse = sb.visible_shadow = sb.visible_transmission = False

# ---- what this pass shows
halves = parts['near'] + parts['far']; room = [o for o in s.objects if o.name.split('.')[0] in ('floor', 'under', 'wall', 'skirting', 'plate', 'plug', 'disc')]
alpha = PASS in ('near', 'far'); crop = None
if PASS == 'beauty':
    P = paper(trans=0.32)
    for x, y, z, r in ((0.155, 0.040, -0.03, 0.034), (0.235, 0.041, -0.09, 0.034), (0.215, 0.038, 0.0, 0.031)):
        bpy.ops.mesh.primitive_ico_sphere_add(subdivisions=5, radius=r, location=V(x, y, z)); b = bpy.context.object; d = b.modifiers.new('d', 'DISPLACE'); tx = bpy.data.textures.new('v', 'VORONOI'); tx.noise_scale = 0.022; d.texture = tx; d.strength = 0.018; b.data.materials.append(P)
elif alpha:
    for o in room + [p for p in halves if p not in parts[PASS]]: o.visible_camera = False
    s.render.film_transparent = True
else:
    for o in halves: o.visible_camera = False
    if PASS == 'shade': sun.hide_render = True
hh = T_ - B; H = round(W * hh / (2 * X)); tgt = V(*AT)
camera(EYE, tgt, 2 * math.degrees(math.atan(hh / 2)), 2 * X / hh, dof=arg('focus', DIST + 0.0), fstop=arg('f', 9.0) if not alpha else 40, shift_y=(T_ + B) / 2 / hh)
if arg('crop', ''):                                                                  # a rectangle of the frame (0..1, from the bottom left)
    r = s.render; r.use_border = r.use_crop_to_border = True; r.border_min_x, r.border_max_x, r.border_min_y, r.border_max_y = [float(x) + 0.0001 for x in arg('crop', '').split(',')]
s.cycles.caustics_reflective = True
render(out, W, H, SPP, exposure=arg('ev', 0.3), alpha=alpha)
print('size', W, H, 'eye', tuple(round(v, 5) for v in (EYE.x, EYE.z, -EYE.y)), 'sun', tuple(round(v, 4) for v in (SUN.x, SUN.z, -SUN.y)), 'pool', POOL, 'front', round(FRONT, 4))
