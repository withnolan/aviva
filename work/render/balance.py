"""s08's scales: brass, a folded sheet against a jar with the CO2 of one. Four cut-outs on alpha (docs/js/paper/generations.js has the same numbers):
--part=stand (foot, column, the scale the needle points at, its shadow on the boards), beam (with the needle), pan (the sheet's), jar (the other pan, with
the jar). They lie in the plane of the balance, square to the camera, which only zooms there: the beam turns about PIVOT, the pans hang from its ends.
--part=all: everything, to look at."""
import sys, os; sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from common import *
out = sys.argv[1]; W = arg('w', 4000); SPP = arg('spp', 64); PART = arg('part', 'all'); s = reset()
EYE, YAW, PIVOT, ARM, HANG = V(-0.8642, 0.36, 2.3), -0.18, 0.276, 0.16, 0.13            # the eye from the foot of the column; the beam's half length; how far the pans hang below its ends
FRAME = 0.5                                                                            # the frame, as tangents either way
bm_, bs, bf = brass('brass', 0.20), brass('spun', 0.24, grain=(420, 420, 3)), brass('fine', 0.16)
eb = Mat('ebony'); ebony = eb.surface(eb.n('ShaderNodeBsdfPrincipled', Base__Color=srgb('#1a1512'), Roughness=0.16, Coat__Weight=0.6, Coat__Roughness=0.06))
iv = Mat('ivory'); ivory = iv.surface(iv.n('ShaderNodeBsdfPrincipled', Base__Color=srgb('#e9e0cb'), Roughness=0.42)); ik = Mat('ink'); ink = ik.surface(ik.n('ShaderNodeBsdfPrincipled', Base__Color=srgb('#1d2236'), Roughness=0.5))
gm = Mat('glass'); glass = gm.surface(gm.n('ShaderNodeBsdfPrincipled', Base__Color=(0.96, 0.985, 1.0), Roughness=0.0, IOR=1.46, Transmission__Weight=1.0))
root = bpy.data.objects.new('root', None); s.collection.objects.link(root); parts = {k: [] for k in ('stand', 'beam', 'pan', 'jar')}
def put(part, o): o.parent = root; parts[part].append(o); return o
def lathe(part, prof, mat, at=(0, 0, 0), n=128, smooth=True):
    P = []                                                                             # a turned profile (radius, height), corners eased by sampling it finely
    for (r0, y0), (r1, y1) in zip(prof, prof[1:]): m = max(1, int(math.hypot(r1 - r0, y1 - y0) / 0.0012)); P += [(r0 + (r1 - r0) * k / m, y0 + (y1 - y0) * k / m) for k in range(m)]
    P.append(prof[-1]); return put(part, grid(lambda u, v: V(at[0] + P[round(v * (len(P) - 1))][0] * math.sin(2 * math.pi * u), at[1] + P[round(v * (len(P) - 1))][1], at[2] + P[round(v * (len(P) - 1))][0] * math.cos(2 * math.pi * u)), n, len(P) - 1, part, mat, smooth))
def rod(part, a, b, r, mat, sides=16):
    a, b = Vector(a), Vector(b); d = (b - a).normalized(); u = d.cross(Vector((0.3, 0.1, 1)) if abs(d.z) < 0.9 else Vector((1, 0, 0))).normalized(); w = d.cross(u)
    return put(part, grid(lambda x, y: a + (b - a) * y + (u * math.cos(2 * math.pi * x) + w * math.sin(2 * math.pi * x)) * r, sides, 1, part, mat))
def ball(part, at, r, mat): return lathe(part, [(r * math.sin(math.pi * k / 24), -r * math.cos(math.pi * k / 24)) for k in range(25)], mat, at, 48)
def ring(r, y, w, k=10): return [(r + w * math.cos(-math.pi / 2 + math.pi * i / k), y + w * math.sin(-math.pi / 2 + math.pi * i / k)) for i in range(k + 1)]

# ---- the stand: a stepped ebony foot, a turned column, a cup for the knife edge, the ivory scale
lathe('stand', [(0.0, 0.0), (0.082, 0.0)] + ring(0.0805, 0.005, 0.004) + [(0.078, 0.0105), (0.070, 0.0125), (0.068, 0.019)] + ring(0.0655, 0.0215, 0.0022) + [(0.050, 0.0245), (0.030, 0.0265), (0.0, 0.0265)], ebony)
lathe('stand', [(0.026, 0.0262)] + ring(0.0245, 0.0285, 0.0024) + [(0.020, 0.032), (0.0135, 0.041), (0.0098, 0.052)] + ring(0.0098, 0.056, 0.0030) + [(0.0086, 0.060), (0.0078, 0.075), (0.0070, 0.140), (0.0066, 0.196)] + ring(0.0070, 0.2, 0.0026) + ring(0.0074, 0.2065, 0.0017) + [(0.0060, 0.2095), (0.0056, 0.225), (0.0068, 0.243)] + ring(0.0086, 0.247, 0.0026) + [(0.0098, 0.2505), (0.0070, 0.253), (0.0, 0.253)], bm_)
for z in (-0.0085, 0.0085): put('stand', box('fork', (0.012, 0.0032, 0.034), V(0, 0.262, z), bf, 0.0012))
A0, A1 = math.radians(-24), math.radians(24)                                           # the scale: an arc under the needle, with its strokes
arc = lambda a, r, z: V(r * math.sin(a), PIVOT - r * math.cos(a), z)
put('stand', grid(lambda u, v: arc(A0 + (A1 - A0) * u, 0.084 + 0.016 * v, 0.0135), 48, 1, 'arc', ivory, False))
put('stand', grid(lambda u, v: arc(A0 + (A1 - A0) * u, 0.0832 + 0.0176 * v, 0.0125), 48, 1, 'arcback', bf, False)); rod('stand', V(0, PIVOT - 0.092, 0.0), V(0, PIVOT - 0.092, 0.0125), 0.0022, bf)
for k in range(-8, 9): a = math.radians(2.6 * k); w = 0.0006 if k % 4 else 0.0011; put('stand', grid(lambda u, v: arc(a + (u - 0.5) * w / 0.09, 0.0850 + (0.0062 if k % 4 else 0.0098) * v, 0.0138), 1, 1, 'tick', ink, False))

# ---- the beam: tapered, pierced, a knob at each end and one on top, a long needle
def bar(x, k): t = abs(x) / ARM; h = 0.0036 + 0.0085 * (1 - t) ** 1.25; return h * k
put('beam', grid(lambda u, v: (lambda x, a: V(x, PIVOT + bar(x, math.sin(a)) + 0.0025 * (1 - abs(x) / ARM), 0.0036 * math.cos(a) * (1.0 - 0.25 * abs(x) / ARM)))((2 * u - 1) * ARM, 2 * math.pi * v), 160, 32, 'bar', bm_))
for sd in (-1, 1): lathe('beam', [(0.0, -0.0062)] + [(0.0062 * math.sin(math.pi * k / 24), -0.0062 * math.cos(math.pi * k / 24)) for k in range(1, 24)] + [(0.0, 0.0062)], bf, (sd * ARM, PIVOT, 0), 48); rod('beam', V(sd * ARM, PIVOT, 0), V(sd * ARM, PIVOT - 0.0125, 0), 0.0008, bf)
rod('beam', V(0, PIVOT, -0.013), V(0, PIVOT, 0.013), 0.0036, bf, 32); lathe('beam', [(0.0, 0.0), (0.0068, 0.0), (0.0068, 0.0025), (0.0040, 0.0052), (0.0030, 0.009), (0.0046, 0.0125), (0.0050, 0.0155), (0.0036, 0.019), (0.0012, 0.0225), (0.0, 0.0235)], bf, (0, PIVOT + 0.0115, 0), 48)
rod('beam', V(0, PIVOT - 0.004, 0.0165), V(0, PIVOT - 0.090, 0.0165), 0.0009, ink); rod('beam', V(0, PIVOT, 0.010), V(0, PIVOT, 0.0165), 0.0022, bf)

# ---- the pans: spun dishes on three fine rods; on one the jar
dish = [(0.0, -0.0012), (0.026, -0.0004), (0.046, 0.0042), (0.0545, 0.0108)] + ring(0.0556, 0.0122, 0.0013) + [(0.0540, 0.0122), (0.045, 0.0058), (0.026, 0.0012), (0.0, 0.0004)]
for part, sd in (('pan', -1), ('jar', 1)):
    x, y = sd * ARM, PIVOT - HANG; lathe(part, dish, bs, (x, y, 0), 160); ball(part, (x, y + HANG - 0.0145, 0), 0.0030, bf); rod(part, V(x, y + HANG - 0.0145, 0), V(x, y + HANG - 0.022, 0), 0.0010, bf); ball(part, (x, y + HANG - 0.022, 0), 0.0024, bf)
    for a in (0.62, math.pi - 0.62, 1.5 * math.pi): p = V(x + 0.0545 * math.cos(a), y + 0.0128, 0.0545 * math.sin(a)); rod(part, V(x, y + HANG - 0.0225, 0), p, 0.00062, bf, 10); ball(part, (p.x, p.z, -p.y), 0.0016, bf)
jx, jy, JR, JH = ARM, PIVOT - HANG + 0.0008, 0.0275, 0.066
lathe('jar', [(0.0, 0.0), (JR - 0.002, 0.0), (JR, 0.002), (JR, JH - 0.012), (JR - 0.0025, JH - 0.005), (JR - 0.009, JH), (JR - 0.009, JH + 0.006)] + ring(JR - 0.0085, JH + 0.0078, 0.0016) + [(JR - 0.0105, JH + 0.0085), (JR - 0.0105, JH - 0.001), (JR - 0.0022, JH - 0.0072), (JR - 0.0017, JH - 0.013), (JR - 0.0017, 0.0036), (JR - 0.004, 0.0022), (0.0, 0.0022)], glass, (jx, jy, 0), 96)
lathe('jar', [(0.0, -0.004), (JR - 0.0108, -0.004), (JR - 0.0106, 0.0085), (JR - 0.0065, 0.0092), (JR - 0.0065, 0.0105), (JR - 0.0145, 0.0125), (JR - 0.0165, 0.0175), (JR - 0.0135, 0.0215), (JR - 0.0135, 0.0245), (JR - 0.0185, 0.0285), (0.0, 0.0292)], glass, (jx, jy + JH, 0), 96)
turn = math.atan2(-0.8642 - ARM, 2.3) - YAW                                              # the label faces the visitor
on = lambda a, r, y: V(jx + r * math.sin(a), jy + y, r * math.cos(a)); LR = JR + 0.0003
put('jar', grid(lambda u, v: on(turn + (u - 0.5) * 1.75, LR, 0.012 + 0.033 * v), 40, 1, 'label', ivory)); put('jar', grid(lambda u, v: on(turn + (u - 0.5) * 1.62, LR + 0.0001, 0.0140 + 0.0004 * v), 40, 1, 'line', ink)); put('jar', grid(lambda u, v: on(turn + (u - 0.5) * 1.62, LR + 0.0001, 0.0426 + 0.0004 * v), 40, 1, 'line', ink))
def word(text, size, h, dy=0.0):
    fc = bpy.data.curves.new('t', 'FONT'); fc.body = text; fc.size = size; fc.align_x = 'CENTER'; fc.resolution_u = 6
    if arg('font', ''): fc.font = bpy.data.fonts.load(arg('font', ''))
    fo = bpy.data.objects.new('t', fc); s.collection.objects.link(fo); bpy.context.view_layer.update(); me = bpy.data.meshes.new_from_object(fo.evaluated_get(bpy.context.evaluated_depsgraph_get())); bpy.data.objects.remove(fo)
    for v in me.vertices: x, y, z = v.co; v.co = on(turn + x / LR, LR + 0.00025, h + y)
    o = bpy.data.objects.new('t', me); s.collection.objects.link(o); me.materials.append(ink); return put('jar', o)
word('4.64 g', 0.0150, 0.0265); word('CO2 IN HERE' if False else 'CO\u2082e', 0.0078, 0.0172)
root.rotation_euler = (0, 0, YAW)

# ---- the theatre's light: a warm lamp from high on the left, the blue of the house, the footlights; the curtain and a pale box to mirror
light('AREA', V(-0.9, 1.6, 1.5), V(0, 0.16, 0), arg('key', 46.0), (1.0, 0.86, 0.66), size=0.40); light('AREA', V(1.0, 0.9, -0.8), V(0, 0.2, 0), arg('rim', 14.0), (0.46, 0.54, 1.0), size=0.8).visible_transmission = False; world((0.16, 0.18, 0.80), arg('sky', 0.45))
def panel(name, vs, col, e): em = Mat(name); o = mesh(name, vs, [(0, 1, 2, 3)], em.surface(em.n('ShaderNodeEmission', Color=col, Strength=e))); o.visible_camera = o.visible_shadow = o.visible_diffuse = o.visible_transmission = False
panel('curtain', [V(-3, -0.2, -1.2), V(3, -0.2, -1.2), V(3, 2.6, -1.2), V(-3, 2.6, -1.2)], (0.07, 0.08, 0.55), 1.0); panel('house', [V(-3, 0.0, 3.2), V(3, 0.0, 3.2), V(3, 2.6, 3.2), V(-3, 2.6, 3.2)], (0.20, 0.17, 0.30), 0.9)
panel('box', [V(-2.2, 0.0, 0.9), V(-1.3, 0.0, 2.3), V(-1.3, 1.8, 2.1), V(-2.2, 1.8, 0.7)], (1.0, 0.90, 0.74), arg('box', 5.0)); panel('strip', [V(0.55, 0.0, 2.6), V(0.85, 0.0, 2.5), V(0.85, 1.8, 2.4), V(0.55, 1.8, 2.5)], (1.0, 0.93, 0.84), arg('strip', 4.0))
panel('top', [V(-0.9, 1.9, 0.9), V(0.9, 1.9, 0.9), V(0.9, 1.9, -0.5), V(-0.9, 1.9, -0.5)], (1.0, 0.88, 0.70), 2.4); panel('foots', [V(-1.5, 0.0, 1.5), V(1.5, 0.0, 1.5), V(1.5, 0.10, 1.5), V(-1.5, 0.10, 1.5)], (1.0, 0.56, 0.26), 1.6)
floor = mesh('floor', [V(-1, 0, 1), V(1, 0, 1), V(1, 0, -1), V(-1, 0, -1)], [(0, 1, 2, 3)], ebony); floor.is_shadow_catcher = True
s.render.film_transparent = True; s.cycles.film_transparent_glass = True
if PART != 'all':
    for k, os_ in parts.items():
        for o in os_: o.visible_camera = k == PART
    if PART != 'stand': floor.hide_render = True
CROP = dict(stand=(0.820, 0.940, 0.316, 0.468), beam=(0.796, 0.960, 0.416, 0.488), pan=(0.776, 0.840, 0.396, 0.472), jar=(0.916, 0.984, 0.396, 0.472), all=(0.77, 0.99, 0.31, 0.50))[PART]
r = s.render; r.use_border = r.use_crop_to_border = True; r.border_min_x, r.border_max_x, r.border_min_y, r.border_max_y = [v + 0.00005 for v in CROP]
camera(EYE, EYE + V(0, 0, -1), 2 * math.degrees(math.atan(FRAME)), 1.0)
render(out, W, W, SPP, exposure=arg('ev', 0.2), alpha=True); print('size', W, 'crop', CROP)
