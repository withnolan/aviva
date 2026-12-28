"""s07b, the shredder that AVIVA forgets with: its front, hanging on two rods, on a transparent ground. shredder.py <out.png> [--w= --spp= --font=]
Site axes and metres (V() turns them), the eye at the origin, the machine 0.9 m away (docs/js/shred.js has the same numbers); the paper going in and
the strips coming out are the page's."""
import sys, os; sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from common import *
out = sys.argv[1]; W = arg('w', 600); SPP = arg('spp', 32); FONT = arg('font', ''); s = reset(); s.render.film_transparent = True
D, X, Y0, Y1, HX, B, T = 0.90, 0.170, 0.070, 0.140, 0.152, 0.054, 0.246          # distance; the picture's half width; the body's bottom and top, half width; the picture's bottom and top

def lac(name, col, rough=0.32, metal=0.0, coat=0.4, bump=0.12, scale=900.0):
    m = Mat(name); co = m.n('ShaderNodeTexCoord'); n = m.n('ShaderNodeTexNoise', Vector=(co, 'Object'), Scale=scale, Detail=3.0)
    return m.surface(m.n('ShaderNodeBsdfPrincipled', Base__Color=(*srgb(col), 1), Roughness=rough, Metallic=metal, Coat__Weight=coat, Coat__Roughness=0.2, Normal=(m.n('ShaderNodeBump', Strength=bump, Distance=0.0004, Height=(n, 0)), 0)))
cream, dark, steel, brass, ink = lac('cream', '#e4dcc8'), lac('dark', '#0c0b16', 0.8, coat=0), lac('steel', '#c9ccd2', 0.22, 1.0, 0), lac('brass', '#d9a950', 0.24, 1.0, 0), lac('ink', '#2a2599', 0.3)
def B_(name, x0, x1, y0, y1, z0, z1, mat, bevel=0.001, segs=4): return box(name, (x1 - x0, z1 - z0, y1 - y0), V((x0 + x1) / 2, (y0 + y1) / 2, -D + (z0 + z1) / 2), mat, bevel, segs=segs)
def rod(name, a, b, r, mat):
    cu = bpy.data.curves.new(name, 'CURVE'); cu.dimensions = '3D'; cu.bevel_depth = r; cu.bevel_resolution = 8; cu.use_fill_caps = True; sp = cu.splines.new('POLY'); sp.points.add(1)
    for p, q in zip(sp.points, (a, b)): p.co = (*V(q[0], q[1], q[2] - D), 1)
    cu.materials.append(mat); o = bpy.data.objects.new(name, cu); s.collection.objects.link(o); return o
# the body: a front with rounded shoulders, a dark mouth under it with the two cutters, a lip where the paper goes in
B_('front', -HX, HX, Y0, Y1, 0.012, 0.045, cream, 0.0105, 8); B_('rear', -HX, HX, Y0 + 0.002, Y1, -0.048, -0.014, cream, 0.0105, 8); B_('mouth', -HX + 0.008, HX - 0.008, Y0 + 0.008, Y1 - 0.004, -0.016, 0.014, dark, 0.0005)
for sx in (-1, 1): B_('cheek', sx * HX - (0.026 if sx > 0 else 0), sx * HX + (0.026 if sx < 0 else 0), Y0 + 0.001, Y1 - 0.001, -0.040, 0.040, cream, 0.0105, 8)
for z in (-0.006, 0.008): rod('cutter', (-0.112, Y0 + 0.0085, z), (0.112, Y0 + 0.0085, z), 0.0062, steel)
for i in range(37): rod('disc', (-0.1075 + i * 0.006 - 0.0011, Y0 + 0.0085, 0.008), (-0.1075 + i * 0.006 + 0.0011, Y0 + 0.0085, 0.008), 0.0074, steel)
B_('trim', -HX + 0.012, HX - 0.012, Y0 + 0.0115, Y0 + 0.0130, 0.0440, 0.0458, ink, 0.0003); B_('trim2', -HX + 0.012, HX - 0.012, Y1 - 0.0130, Y1 - 0.0115, 0.0440, 0.0458, ink, 0.0003)
B_('lipf', -0.114, 0.114, Y1 - 0.003, Y1 + 0.0035, 0.004, 0.0105, steel, 0.0015)
# what is on it: a name plate, a counter that stays at zero, a lamp, a switch
def text(body, size, x, y, z, mat, align='CENTER'):
    c = bpy.data.curves.new('t', 'FONT'); c.body = body; c.size = size; c.align_x = align; c.align_y = 'CENTER'; c.extrude = 0.00015
    if FONT: c.font = bpy.data.fonts.load(FONT)
    c.materials.append(mat); o = bpy.data.objects.new('t', c); s.collection.objects.link(o); o.location = V(x, y, z - D); o.rotation_euler = (math.radians(90), 0, 0); return o
ym = (Y0 + Y1) / 2
text('AVIVA', 0.0205, -0.127, ym + 0.0045, 0.0453, ink, 'LEFT'); text('UNLEARN 35', 0.0072, -0.1265, ym - 0.0112, 0.0453, ink, 'LEFT')
B_('win', 0.012, 0.062, ym - 0.0105, ym + 0.0085, 0.0440, 0.0462, dark, 0.0012); g = Mat('glow'); lit = g.surface(g.n('ShaderNodeEmission', Color=(1.0, 0.72, 0.36, 1), Strength=2.6))
text('0', 0.0135, 0.0540, ym - 0.0008, 0.0464, lit); text('kept', 0.0062, 0.0275, ym - 0.0010, 0.0464, lit)
for i in range(4): B_('vent', 0.0765 + i * 0.0052, 0.0791 + i * 0.0052, ym - 0.0105, ym + 0.0085, 0.0442, 0.0456, dark, 0.0004)
bpy.ops.mesh.primitive_uv_sphere_add(segments=32, ring_count=16, radius=0.0030, location=V(0.1080, ym + 0.0052, 0.0452 - D)); l = Mat('led'); bpy.context.object.data.materials.append(l.surface(l.n('ShaderNodeEmission', Color=(0.16, 1.0, 0.42, 1), Strength=5.0)))
B_('sw', 0.1195, 0.1335, ym - 0.0105, ym + 0.0085, 0.0435, 0.0466, dark, 0.0012); o = B_('rocker', 0.1212, 0.1318, ym - 0.0088, ym + 0.0068, 0.0448, 0.0486, ink, 0.0014); o.rotation_euler = (math.radians(9), 0, 0)
for sx in (-1, 1):
    rod('hang', (sx * 0.134, Y1 - 0.002, 0.0), (sx * 0.134, 0.40, 0.0), 0.0042, steel); rod('nut', (sx * 0.134, Y1 - 0.001, 0.0), (sx * 0.134, Y1 + 0.0065, 0.0), 0.0085, brass)
    for y in (Y0 + 0.020, Y1 - 0.020): rod('screw', (sx * (HX - 0.0095), y, 0.044), (sx * (HX - 0.0095), y, 0.0462), 0.0027, brass)

world((0.22, 0.24, 0.62), 0.22)
def soft(loc, tgt, w, h, e, col): o = light('AREA', V(*loc), V(*tgt), e, col, size=w, size_y=h); o.visible_camera = False; return o
soft((0.55, 0.75, -0.15), (0.0, 0.1, -D), 0.35, 0.35, 11, (1.0, 0.90, 0.76)); soft((-0.9, 0.15, -0.7), (0.0, 0.1, -D), 0.15, 0.7, 4.0, (0.42, 0.48, 1.0)); soft((0.0, 0.9, -1.4), (0.0, 0.14, -D), 0.8, 0.2, 6.0, (0.75, 0.82, 1.0)); soft((0.0, -0.45, -0.35), (0, 0.08, -D), 0.7, 0.2, 1.1, (0.80, 0.82, 1.0))
hh = (T - B) / D; H = round(W * (T - B) / (2 * X)); cam = camera(V(0, 0, 0), V(0, 0, -1), 2 * math.degrees(math.atan(hh / 2)), 2 * X / (T - B)); cam.data.shift_y = (T + B) / 2 / (T - B)
render(out, W, H, SPP, alpha=True, exposure=arg('ev', 0.0)); print('size', W, H)
