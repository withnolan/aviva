"""s01, the opening: the five folded sheets that spell AVIVA, standing in a sunlit gallery (LETTER_LAYOUT in docs/js/paper/letters.js).
--cam=bin: the same room for s13b, at the end of the day, seen over the paper bin (docs/js/evening.js); passes empty and shade."""
import sys, os; sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from common import *
out = sys.argv[1]; W = arg('w', 960); H = arg('h', 456); SPP = arg('spp', 40)
s = reset(); BIN = arg('cam', '') == 'bin'
CAP, GAP, LW, DEPTH, VH, BASE, PITCH, FOV, AIM = 0.141, 0.22, 0.092, 0.210, 0.30, 0.66, -6, 30, 12
D = (CAP / VH) / (2 * math.tan(math.radians(FOV / 2))) * math.cos(math.radians(PITCH)); g = GAP * CAP
chars = 'AVIVA'; w = [0 if c == 'I' else LW for c in chars]; front = [0] * 5
for i in (3, 4): front[i] = front[i - 1] + w[i - 1] / 2 + g + w[i] / 2
for i in (1, 0): front[i] = front[i + 1] - w[i + 1] / 2 - g - w[i] / 2
yaws = [math.radians(0.4) if c == 'I' else math.radians(AIM) - math.atan2(x, D) for c, x in zip(chars, front)]
hd = DEPTH / 2
P = paper(trans=arg('trans', 0.5))
random.seed(4)
def panel(i, side, up):
    """one half of letter i: from the crease (t 0) to the outer edge (t 1), s along the ridge"""
    yaw = yaws[i]; cx = front[i] - hd * math.sin(yaw); cz = hd - hd * math.cos(yaw); half = LW / 2; bow = 0.0022 * random.uniform(0.6, 1.2)
    def fn(u, v):
        a = (v - 0.5) * DEPTH; t = u; off = side * half * t; y = CAP * (1 - t) if up else CAP * t
        nb = bow * math.sin(math.pi * t) * (0.7 + 0.3 * math.cos(math.pi * (v - 0.5)))
        off += side * nb * 0.95; y += (nb if up else -nb) * 0.31
        x = cx + off * math.cos(yaw) + a * math.sin(yaw); z = cz - off * math.sin(yaw) + a * math.cos(yaw)
        return V(x, max(y, 0.0002), z)
    return grid(fn, 24, 24, f'{chars[i]}{i}{side}', P)
for i, c in enumerate(chars):
    if c == 'I':
        for sd in (-1, 1):
            def fn(u, v, sd=sd):
                a = (v - 0.5) * DEPTH; e = 0.0006 + 0.0018 * u * u
                return V(front[i] + sd * e + a * math.sin(yaws[i]), 0.1482 * (1 - u) + 0.0002, hd - hd * math.cos(yaws[i]) + a * math.cos(yaws[i]))
            grid(fn, 16, 16, f'I{sd}', P)
    else:
        for sd in (-1, 1): panel(i, sd, c == 'A')
# the 4: a graphite numeral, a solid piece now
fc = bpy.data.curves.new('4', 'FONT'); fc.body = '4'; fc.extrude = 0.030; fc.bevel_depth = 0.004; fc.bevel_resolution = 2
FONT = arg('font', '')
if FONT: fc.font = bpy.data.fonts.load(FONT)
fo = bpy.data.objects.new('4', fc); s.collection.objects.link(fo); gm = Mat('graphite')
gco = gm.n('ShaderNodeTexCoord'); gmap = gm.n('ShaderNodeMapping', Vector=(gco, 'Object'), Scale=(3.0, 260.0, 260.0)); gn = gm.n('ShaderNodeTexNoise', Vector=(gmap, 0), Scale=3.0, Detail=4.0)
gb = gm.n('ShaderNodeBump', Strength=0.10, Distance=0.0002, Height=(gn, 0))
fc.materials.append(gm.surface(gm.n('ShaderNodeBsdfPrincipled', Base__Color=srgb(arg('four', '#c9985a')), Metallic=1.0, Roughness=arg('fr', 0.32), Normal=(gb, 0))))
bpy.context.view_layer.update(); dim = fo.dimensions; k = CAP / dim.y; fo.scale = (k, k, k)
x4 = front[4] + LW / 2 + 0.004; fo.rotation_euler = (math.pi / 2, 0, 0); fo.location = V(x4 + 0.004, 0.0, hd - 0.012)
# the room: a pale micro-cement floor that reflects a little, a plaster wall 1.1 m behind
fl = Mat('floor'); co = fl.n('ShaderNodeTexCoord')
n1 = fl.n('ShaderNodeTexNoise', Vector=(co, 'Object'), Scale=3.2, Detail=9.0, Roughness=0.62); n2 = fl.n('ShaderNodeTexNoise', Vector=(co, 'Object'), Scale=240.0, Detail=4.0)
c1 = fl.ramp((n1, 0), [(0.32, srgb(arg('f1', '#5b5a5a'))), (0.7, srgb(arg('f2', '#6f6d6b')))]); r1 = fl.ramp((n1, 0), [(0.3, (arg('ro', 0.20),) * 3), (0.72, (arg('ro', 0.20) + 0.18,) * 3)])
b1 = fl.n('ShaderNodeBump', Strength=0.12, Distance=0.0004, Height=(n2, 0))
floor = fl.surface(fl.n('ShaderNodeBsdfPrincipled', Base__Color=(c1, 0), Roughness=(r1, 0), Normal=(b1, 0)))
wl = Mat('wall'); cw = wl.n('ShaderNodeTexCoord'); w1 = wl.n('ShaderNodeTexNoise', Vector=(cw, 'Object'), Scale=3.4, Detail=8.0, Roughness=0.55, Distortion=0.8)
w2 = wl.n('ShaderNodeTexNoise', Vector=(cw, 'Object'), Scale=120.0, Detail=5.0)
wadd = wl.n('ShaderNodeMath', {'operation': 'MULTIPLY_ADD'}, _0=(w1, 0), _1=5.0, _2=(w2, 0)); wb = wl.n('ShaderNodeBump', Strength=0.22, Distance=0.0016, Height=(wadd, 0))
wc = wl.ramp((w1, 0), [(0.3, srgb(arg('w1', '#6b6c70'))), (0.75, srgb(arg('w2', '#7a7b7f')))])
wall = wl.surface(wl.n('ShaderNodeBsdfPrincipled', Base__Color=(wc, 0), Roughness=0.9, Normal=(wb, 0)))
ZW = -arg('wall', 0.95)
mesh('floor', [V(-6, 0, 5), V(6, 0, 5), V(6, 0, ZW), V(-6, 0, ZW)], [(0, 1, 2, 3)], floor)
wo = mesh('wall', [V(-6, 0, ZW), V(6, 0, ZW), V(6, 4, ZW), V(-6, 4, ZW)], [(0, 1, 2, 3)], wall); wo.visible_shadow = False
# the sun through a tall window on the left, as a gobo of mullions; a cool sky fill from the right and above
sd = V(arg('sunx', 0.62 if BIN else -0.62), arg('sunh', 0.24 if BIN else 0.46), arg('sunz', -0.62)).normalized()
sun = light('SUN', sd * 4, Vector((0, 0, 0)), arg('sun', 34.0 if BIN else 28.0), tuple(float(x) for x in arg('sunc', '1.0,0.60,0.30' if BIN else '1.0,0.80,0.56').split(',')), angle=arg('soft', 0.7))
blk = Mat('gobo'); black = blk.surface(blk.n('ShaderNodeBsdfDiffuse', Color=(0.7, 0.69, 0.66)))
PO = (1.00, -0.66, -1.24, 1.24, -0.82, 0.0) if BIN else (-0.66, 0.30, 1.42, 0.06, -0.16, -0.86)
POOL = dict(o=(arg('ox', PO[0]), arg('oz', PO[1])), u=(arg('ux', PO[2]), arg('uz', PO[3])), w=(arg('wx', PO[4]), arg('wz', PO[5])), nu=arg('nu', 3 if BIN else 4), nw=arg('nw', 3 if BIN else 2), bar=arg('mb', 0.026))
if arg('gobo', 1):
    n = sd; O, U_, W_ = POOL['o'], POOL['u'], POOL['w']
    def at(a, b):             # pool coordinates (0..1) -> the mask plane 2.4 m up the sunbeam
        q = V(O[0] + U_[0] * a + W_[0] * b, 0, O[1] + U_[1] * a + W_[1] * b); return q + n * (2.4 - q.dot(n))
    def quad(a0, a1, b0, b1):
        o = mesh('bar', [at(a0, b0), at(a1, b0), at(a1, b1), at(a0, b1)], [(0, 1, 2, 3)], black)
        o.visible_camera = o.visible_diffuse = o.visible_glossy = o.visible_transmission = False
    F = 9; quad(-F, 0, -F, F); quad(1, F, -F, F); quad(0, 1, -F, 0); quad(0, 1, 1, F)
    ba, bb = POOL['bar'] / math.hypot(*U_) / 2, POOL['bar'] / math.hypot(*W_) / 2
    for i in range(1, POOL['nu']): quad(i / POOL['nu'] - ba, i / POOL['nu'] + ba, 0, 1)
    for i in range(1, POOL['nw']): quad(0, 1, i / POOL['nw'] - bb, i / POOL['nw'] + bb)
world(tuple(float(x) for x in arg('skyc', '0.50,0.66,1.0').split(',')), arg('sky', 0.45))
light('AREA', V(1.6, 1.9, 1.6), V(0, 0.1, 0), arg('fill', 0.4), (0.80, 0.88, 1.0), size=1.8)
# a dim soft box behind the camera, seen only in reflections: the brass gets a gradient instead of a flat front
em = Mat('box'); sb = mesh('softbox', [V(-1.6, 0.5, 2.6), V(0.9, 0.5, 2.6), V(0.9, 1.9, 2.2), V(-1.6, 1.9, 2.2)], [(0, 1, 2, 3)], em.surface(em.n('ShaderNodeEmission', Color=(0.80, 0.87, 1.0), Strength=arg('box', 0.9))))
sb.visible_camera = sb.visible_diffuse = sb.visible_shadow = sb.visible_transmission = False
if BIN:                       # the foot of the wall: a skirting board and a socket nobody uses
    wh = Mat('white'); white = wh.surface(wh.n('ShaderNodeBsdfPrincipled', Base__Color=srgb('#74767d'), Roughness=0.4))
    def block(name, x0, x1, y0, y1, d, m, r=0.002):
        bpy.ops.mesh.primitive_cube_add(size=1); o = bpy.context.object; o.name = name; o.location = V((x0 + x1) / 2, (y0 + y1) / 2, ZW + d / 2); o.scale = (x1 - x0, d, y1 - y0)
        o.visible_shadow = False; b = o.modifiers.new('b', 'BEVEL'); b.width = r; b.segments = 3; o.data.materials.append(m); return o
    block('skirting', -6, 6, 0, 0.075, 0.014, white, 0.004); block('socket', 0.86, 1.01, 0.27, 0.35, 0.009, white, 0.003)
    hole = Mat('hole'); dark = hole.surface(hole.n('ShaderNodeBsdfDiffuse', Color=(0.01, 0.01, 0.012)))
    for cx in (0.898, 0.972):
        bpy.ops.mesh.primitive_cylinder_add(radius=0.019, depth=0.0006, location=V(cx, 0.31, ZW + 0.0094), rotation=(math.pi / 2, 0, 0)); bpy.context.object.data.materials.append(white); bpy.context.object.visible_shadow = False
        for dx in (-0.0095, 0.0095): bpy.ops.mesh.primitive_cylinder_add(radius=0.0026, depth=0.0008, location=V(cx + dx, 0.31, ZW + 0.0098), rotation=(math.pi / 2, 0, 0)); bpy.context.object.data.materials.append(dark); bpy.context.object.visible_shadow = False
# what this pass shows: beauty (everything), full (the room, the letters unseen but still casting and reflecting),
# empty (the room in the sun), shade (the room without the sun), letters (the sheets and the 4 alone, on alpha), dusk (everything without the sun: the loader)
PASS = arg('pass', 'beauty'); room = [o for o in s.objects if o.name in ('floor', 'wall')]
L_ = [o for o in s.objects if o.name[:1] in 'AVI' and o.type == 'MESH'] + [fo]
if PASS in ('empty', 'shade'):
    for o in L_: o.hide_render = True
if PASS == 'full':
    for o in L_: o.visible_camera = False
if PASS in ('shade', 'dusk'): sun.hide_render = True
if PASS == 'letters':
    for o in room: o.visible_camera = False
    s.render.film_transparent = True
# the site's rest camera (letters.js restCamera), or the plate's: the same eye with a wider, taller frame, so the site's
# camera can pull back and tilt up inside it. FRUSTUM: left/right, bottom, top as tangents (docs/js/gallery.js has them too)
viewH = CAP / VH; dist = viewH / (2 * math.tan(math.radians(FOV / 2))); p = math.radians(PITCH)
ty = (BASE - 0.5) * viewH; tgt = V(0, ty, hd); pos = V(0, ty - math.sin(p) * dist, hd + math.cos(p) * dist)
if BIN:
    X, B, T_ = 0.66, -0.38, 0.275; hh = T_ - B; pos, tgt = V(-0.06, 0.55708, 1.55247), V(-0.06, 0.17, 0); H = round(W * hh / (2 * X))
    camera(pos, tgt, 2 * math.degrees(math.atan(hh / 2)), 2 * X / hh, dof=1.62, fstop=arg('f', 11.0), shift_y=(T_ + B) / 2 / hh)
elif arg('plate', 0):
    X, B, T_ = 0.74, -0.285, 0.60; hh = T_ - B
    cam = camera(pos, tgt, 2 * math.degrees(math.atan(hh / 2)), 2 * X / hh, dof=dist * 0.985, fstop=arg('f', 9.0) if PASS != 'letters' else 64)
    cam.data.shift_y = (T_ + B) / 2 / hh; H = round(W * hh / (2 * X))
    if PASS == 'letters':
        r = s.render; r.use_border = True; r.use_crop_to_border = True
        r.border_min_x, r.border_max_x, r.border_min_y, r.border_max_y = 0.17, 0.83, 0.20, 0.44
else: camera(pos, tgt, FOV, W / H, dof=dist * 0.985, fstop=arg('f', 9.0))
render(out, W, H, SPP, exposure=arg('ev', 0.3), alpha=PASS == 'letters')
print('size', W, H, 'eye', tuple(round(v, 5) for v in (pos.x, pos.z, -pos.y)))
