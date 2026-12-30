"""s07b, what it knew is confidential: a wall of safe-deposit boxes, in the house's blue, behind the shredder. docs/js/vault.js has the same numbers.
vault.py <out.png> --pass=room (one lamp high over the middle) | torch (lamps beside the eye alone: shown only round the cursor) [--w= --spp= --font=<Hanken Grotesk .ttf>]"""
import sys, os; sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from common import *
from PIL import Image, ImageDraw, ImageFont
out = sys.argv[1]; PASS = arg('pass', 'room'); W = arg('w', 2600); SPP = arg('spp', 96); FONT = arg('font', ''); TMP = arg('tmp', '/tmp/aviva-render'); os.makedirs(TMP, exist_ok=True)
s = reset(); rnd = np.random.default_rng(12); FX, FY, D = 0.66, 0.34, 3.0                 # the frame as tangents; how far the wall is
BW, BH, GAP = 0.262, 0.128, 0.007                                                          # a door with its share of the frame

def enamel(name, lo, hi, rough):
    m = Mat(name); inf = m.n('ShaderNodeObjectInfo'); co = m.n('ShaderNodeTexCoord'); n = m.n('ShaderNodeTexNoise', Vector=(co, 'Object'), Scale=26.0, Detail=6.0, Roughness=0.6); big = m.n('ShaderNodeTexNoise', Vector=(co, 'Object'), Scale=420.0, Detail=2.0)
    hsv = m.n('ShaderNodeHueSaturation', Color=(m.ramp((n, 0), [(0.3, srgb(lo)), (0.75, srgb(hi))]), 0), Value=(m.n('ShaderNodeMapRange', Value=(inf, 'Random'), _3=0.74, _4=1.18), 0))
    return m.surface(m.n('ShaderNodeBsdfPrincipled', Base__Color=(hsv, 0), Roughness=(m.ramp((n, 0), [(0.3, (rough * 0.8,) * 3), (0.75, (rough * 1.35,) * 3)]), 0), Coat__Weight=0.55, Coat__Roughness=0.16, Normal=(m.n('ShaderNodeBump', Strength=0.16, Distance=0.0008, Height=(big, 0)), 0)))
door, steel, gold, dark = enamel('door', '#1b1757', '#2f2a7c', 0.36), solid('steel', '#0f1026', 0.5, metal=0.3, bump=0.1, scale=60.0), brass('gold', 0.24), solid('dark', '#050510', 0.8)

# ------------------------------------------------------------------ the doors: one mesh, many boxes, in cabinets of four with a riveted pillar between them
PIL = 0.052; X_ = lambda i: (i - (NX - 1) / 2) * BW + ((i + 2) // 4 - (NX + 1) // 8) * PIL
def panel(w, h):
    """a door from the front: a plate with a raised field and a rolled edge"""
    k = f'{w:.3f}x{h:.3f}'
    if k in panel.done: return panel.done[k]
    o = box('door', (w - GAP, 0.022, h - GAP), V(0, 0, 0.011), door, 0.0035); f = box('field', (w - GAP - 0.040, 0.006, h - GAP - 0.040), V(0, 0, 0.0235), door, 0.0026); panel.done[k] = (o.data, f.data, [m for m in o.modifiers][0].width); o.location = f.location = V(0, 50, 0); return panel.done[k]
panel.done = {}
def put(data, loc, width, parent=None):
    o = bpy.data.objects.new('box', data); s.collection.objects.link(o); o.location = loc; b = o.modifiers.new('b', 'BEVEL'); b.width = width; b.segments = 3
    if parent: o.parent = parent
    return o
OPEN = (4, 7); plates = []; NX, NY = 17, 17; n = 255      # so that the open one, between 403 and 405, is not found
for j in range(NY):
    for i in range(NX):
        x, y = X_(i), (j - (NY - 1) / 2) * BH; n += 1; w, h = BW, BH; da, fa, bw = panel(w, h)
        if (i - 8, j - 6) == (OPEN[0], OPEN[1] - 5):                                       # one stands open, and somebody has been at it
            piv = bpy.data.objects.new('hinge', None); s.collection.objects.link(piv); piv.location = V(x - w / 2, y, -D + 0.02); piv.rotation_euler = (0, 0, math.radians(-58))
            put(da, V(w / 2, 0, 0.011), bw, piv); put(fa, V(w / 2, 0, 0.0235), 0.0026, piv); ox, oy = x, y
            for (a, b, c, d) in (((x - w / 2 + .006, x + w / 2 - .006, y - h / 2 + .006, y - h / 2 + .006)), ((x - w / 2 + .006, x + w / 2 - .006, y + h / 2 - .006, y + h / 2 - .006)), ((x - w / 2 + .006, x - w / 2 + .006, y - h / 2 + .006, y + h / 2 - .006)), ((x + w / 2 - .006, x + w / 2 - .006, y - h / 2 + .006, y + h / 2 - .006))):
                mesh('in', [V(a, c, -D + .01), V(b, d, -D + .01), V(b, d, -D - .3), V(a, c, -D - .3)], [(0, 1, 2, 3)], steel)
            mesh('end', [V(x - w / 2, y - h / 2, -D - .3), V(x + w / 2, y - h / 2, -D - .3), V(x + w / 2, y + h / 2, -D - .3), V(x - w / 2, y + h / 2, -D - .3)], [(0, 1, 2, 3)], dark)
            continue
        put(da, V(x, y, -D + 0.011), bw); put(fa, V(x, y, -D + 0.0235), 0.0026); plates.append((x - 0.045, y + 0.001, n))
        cyl('lock', V(x + 0.072, y, -D + 0.024), V(x + 0.072, y, -D + 0.0315), 0.0145, 0.0130, gold, 28); box('slot', (0.0032, 0.002, 0.013), V(x + 0.072, y, -D + 0.0316), dark)
        for q in (-1, 1): cyl('hinge', V(x - w / 2 + 0.006, y + q * 0.036 - 0.011, -D + 0.022), V(x - w / 2 + 0.006, y + q * 0.036 + 0.011, -D + 0.022), 0.0046, 0.0046, gold, 12)
# the frame behind them
X, Y = NX * BW / 2 + 3 * PIL, NY * BH / 2
for i in range(NX): box('rail', (GAP + 0.003, 0.03, 2 * Y), V(X_(i) - BW / 2, 0, -D + 0.002), steel)
for i in range(1, NX):
    if (i + 2) // 4 != (i + 1) // 4:
        x = (X_(i) + X_(i - 1)) / 2; box('pillar', (PIL - 0.006, 0.040, 2 * Y), V(x, 0, -D + 0.012), door, 0.004)
        for j in range(NY * 2): cyl('rivet', V(x, (j - NY + 0.5) * BH / 2, -D + 0.031), V(x, (j - NY + 0.5) * BH / 2, -D + 0.036), 0.0062, 0.0040, gold, 12)
for j in range(NY + 1): box('rail', (2 * X, 0.03, GAP + 0.003), V(0, (j - NY / 2) * BH, -D + 0.002), steel)
# the number plates: one mesh, one picture with all the numbers
A = 18; C = 128; im = Image.new('RGB', (A * C, A * C // 2), (178, 132, 66)); d = ImageDraw.Draw(im); F = ImageFont.truetype(FONT, 46) if FONT else ImageFont.load_default(46); vs, fs, uv = [], [], []
for k, (x, y, num) in enumerate(plates):
    cx, cy = k % A, k // A; d.rectangle((cx * C + 3, cy * C // 2 + 3, cx * C + C - 4, cy * C // 2 + C // 2 - 4), outline=(96, 64, 26), width=2); d.text((cx * C + C / 2, cy * C // 2 + C / 4), str(num), (38, 24, 10), F, anchor='mm')
    a, b, z = 0.026, 0.0130, -D + 0.0278; vs += [V(x - a, y - b, z), V(x + a, y - b, z), V(x + a, y + b, z), V(x - a, y + b, z)]; fs.append((4 * k, 4 * k + 1, 4 * k + 2, 4 * k + 3)); H = A / 2
    uv += [((cx + p) / A, 1 - (cy + q) / A) for p, q in ((0, 1), (1, 1), (1, 0), (0, 0))]
im.save(TMP + '/vault-plates.png'); m = Mat('plate'); tx = m.n('ShaderNodeTexImage', {'image': bpy.data.images.load(TMP + '/vault-plates.png')}, Vector=(m.n('ShaderNodeUVMap'), 0))
mesh('plates', vs, fs, m.surface(m.n('ShaderNodeBsdfPrincipled', Base__Color=(tx, 0), Metallic=0.75, Roughness=0.34)), uvs=uv)
# what is left in the open one: a heap of strips, some hanging out over the edge
pap = paper('strip', trans=0.15)
for k in range(90):
    x0 = ox + rnd.uniform(-0.105, 0.10); y0 = oy - BH / 2 + 0.010 + rnd.uniform(0, 0.050); out_ = k % 3 == 0; L = rnd.uniform(0.12, 0.26); p1, p2, wv = rnd.uniform(0, 6.28), rnd.uniform(0, 6.28), rnd.uniform(0.0015, 0.005); a = rnd.uniform(-0.5, 0.5)
    def st(u, v, x0=x0, y0=y0, out_=out_, L=L, p1=p1, p2=p2, wv=wv, a=a):
        t = v * L; q = (u - 0.5) * 0.006
        if out_: z = -D - 0.06 + min(t, 0.10); y = max(y0, oy - BH / 2 + 0.012) - max(0, t - 0.095) * 0.98; return V(x0 + q + wv * math.sin(26 * t + p1) + a * 0.05 * v, y + 0.004 * math.sin(40 * t + p2) * (t < 0.095), z + 0.012 * math.sin(20 * t + p2) * (t > 0.095))
        return V(x0 + t * math.cos(a) - q * math.sin(a), y0 + wv * math.sin(30 * t + p1), -D - 0.10 + 0.05 * math.sin(p2) + t * math.sin(a) + q * math.cos(a))
    grid(st, 2, 26, 'strip', pap)

# ------------------------------------------------------------------ light
if PASS == 'room':
    light('AREA', V(0.0, 2.3, -1.1), V(0.0, -0.10, -D), arg('key', 70.0), (0.95, 0.94, 1.0), 0.5, spread=100); light('AREA', V(-3.2, 1.9, -0.6), V(-0.4, 0, -D), arg('side', 9.0), (0.62, 0.66, 1.0), 1.6); light('AREA', V(1.9, -1.3, -1.6), V(0.6, 0, -D), 3.0, (1.0, 0.72, 0.45), 0.5); world((0.20, 0.22, 0.5), 0.05)
else:
    # a lamp in front of every spot, so that each door has its own glint wherever the torch goes
    for i in range(11):
        for j in range(7): light('AREA', V((i - 5) * 0.84, (j - 3) * 0.66, 0.0), V((i - 5) * 0.42, (j - 3) * 0.33, -D), arg('torch', 0.16), (1.0, 0.86, 0.66), 0.09, spread=34)
    light('AREA', V(0, 2.9, -0.2), V(0, 0, -D), 46.0, (1.0, 0.88, 0.72), 0.8)      # its reflection falls outside the picture
    world((0, 0, 0), 0)
cam = bpy.data.cameras.new('cam'); o = bpy.data.objects.new('cam', cam); s.collection.objects.link(o); s.camera = o; o.rotation_euler = (math.radians(90), 0, 0); cam.sensor_fit = 'HORIZONTAL'; cam.angle_x = 2 * math.atan(FX); cam.clip_start = 0.01
render(out, W, round(W * FY / FX), SPP, look=arg('look', 'AgX - Medium High Contrast'), exposure=arg('ev', 0.0))
