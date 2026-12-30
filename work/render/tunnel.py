"""s06b, the test of v6.0: the inside of an old wooden wind tunnel, seen downstream from its axis. docs/js/tunnel.js has the same numbers.
tunnel.py <out.png> --pass=tunnel (everything but the fan) | fan (the turning part alone, on alpha, FAN tangents to each side) [--w= --spp= --font=<Hanken Grotesk .ttf>]"""
import sys, os; sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from common import *
from PIL import Image, ImageDraw, ImageFont
out = sys.argv[1]; PASS = arg('pass', 'tunnel'); W = arg('w', 3000); SPP = arg('spp', 120); FONT = arg('font', ''); TMP = arg('tmp', '/tmp/aviva-render'); os.makedirs(TMP, exist_ok=True)
s = reset(); rnd = np.random.default_rng(5)
FX, FY, FAN, D_FAN, R_FAN, Y0 = 1.10, 0.55, 0.33, 7.1, 2.2, -1.95                 # the frame as tangents; the fan's square; where the fan is, its radius; the floor
def ss(a, b, x): t = np.clip((x - a) / (b - a), 0, 1); return t * t * (3 - 2 * t)
def R(d): return 3.0 - 0.45 * ss(2.4, 6.5, d) + 0.35 * ss(7.4, 12.5, d)
at = lambda a, r, d: V(r * math.cos(a), r * math.sin(a), -d)
HOOPS = [2.05, 2.9, 3.8, 4.7, 5.6]

# ------------------------------------------------------------------ materials
def planks(name, lo, hi, rough, coat):
    """varnished boards: the grain runs along, every board has its own tone and its own piece of the grain"""
    m = Mat(name); uv = m.n('ShaderNodeUVMap'); inf = m.n('ShaderNodeObjectInfo'); r = (inf, 'Random')
    off = m.n('ShaderNodeCombineXYZ', X=(m.n('ShaderNodeMath', {'operation': 'MULTIPLY'}, _0=r, _1=37.0), 0), Y=(m.n('ShaderNodeMath', {'operation': 'MULTIPLY'}, _0=r, _1=91.0), 0))
    mp = m.n('ShaderNodeMapping', Vector=(uv, 0), Location=(off, 0), Scale=(1.0, 0.10, 1.0)); g = m.n('ShaderNodeTexNoise', Vector=(mp, 0), Scale=9.0, Detail=9.0, Roughness=0.62, Distortion=0.9)
    fine = m.n('ShaderNodeTexNoise', Vector=(m.n('ShaderNodeMapping', Vector=(uv, 0), Location=(off, 0), Scale=(1.0, 0.03, 1.0)), 0), Scale=70.0, Detail=4.0)
    tone = m.ramp((g, 0), [(0.30, srgb(lo)), (0.72, srgb(hi))]); hsv = m.n('ShaderNodeHueSaturation', Color=(tone, 0), Value=(m.n('ShaderNodeMapRange', Value=r, _3=0.62, _4=1.22), 0))
    b = m.n('ShaderNodeBump', Strength=0.35, Distance=0.0012, Height=(fine, 0))
    return m.surface(m.n('ShaderNodeBsdfPrincipled', Base__Color=(hsv, 0), Roughness=(m.ramp((g, 0), [(0.3, (rough * 0.75,) * 3), (0.75, (rough * 1.3,) * 3)]), 0), Coat__Weight=coat, Coat__Roughness=0.12, Normal=(b, 0)))
wall, deck, blade = planks('wall', '#5b2c12', '#b0692e', 0.38, 0.35), planks('deck', '#3a2415', '#7a5230', 0.55, 0.05), planks('blade', '#4a1d0c', '#93481f', 0.26, 0.6)
iron, blue, gold = solid('iron', '#1d2324', 0.42, metal=0.6, bump=0.15, scale=60.0), solid('blue', '#1f2378', 0.28, coat=0.8, bump=0.05, scale=40.0), brass('bolt', 0.24)

# ------------------------------------------------------------------ the tube: 84 staves, each slightly crowned, jointed under the hoops
if PASS == 'tunnel':
    NS, cuts = 84, [1.0] + HOOPS + [6.62]
    for k in range(NS):
        a0, a1 = 2 * math.pi * k / NS + 0.0016, 2 * math.pi * (k + 1) / NS - 0.0016
        for d0, d1 in zip(cuts, cuts[1:]):
            def f(u, v, d0=d0, d1=d1):
                d = d0 + (d1 - d0) * v; e = 2 * u - 1; return at(a0 + (a1 - a0) * u, R(d) + 0.010 * e * e + 0.012 * max(0, abs(e) - 0.93) / 0.07, d)
            o = grid(f, 14, 10, 'stave', wall); l = o.data.uv_layers[0].data
            for q in l: q.uv = (q.uv[0] * 0.3, d0 + (d1 - d0) * q.uv[1])
    behind = solid('behind', '#0c0705', 0.9); grid(lambda u, v: at(2 * math.pi * u, R(1 + 5.6 * v) + 0.03, 1 + 5.6 * v), 96, 20, 'behind', behind)
    # after the fan: the same boards in daylight, and the sky
    for k in range(40):
        a0, a1 = 2 * math.pi * k / 40 + 0.003, 2 * math.pi * (k + 1) / 40 - 0.003; grid(lambda u, v: at(a0 + (a1 - a0) * u, R(7.7 + 5 * v), 7.7 + 5 * v), 4, 8, 'after', wall)
    def ring(d, r_in, w, t, mat, n=160):
        prof = [(r_in, d), (r_in, d + w), (r_in + t, d + w), (r_in + t, d)]; vs = [at(2 * math.pi * i / n, r, q) for r, q in prof for i in range(n)]
        return mesh('ring', vs, [(j * n + i, j * n + (i + 1) % n, ((j + 1) % 4) * n + (i + 1) % n, ((j + 1) % 4) * n + i) for j in range(4) for i in range(n)], mat)
    for d in HOOPS:
        ring(d - 0.045, R(d) - 0.055, 0.09, 0.09, iron)
        for i in range(48): a = 2 * math.pi * (i + 0.5) / 48; cyl('bolt', at(a, R(d) - 0.052, d - 0.052), at(a, R(d) - 0.052, d - 0.040), 0.013, 0.013, gold, 6)
    # the fan's mouth, in the house's blue
    def mouth(u, v):
        t = math.pi * 0.5 * v; return at(2 * math.pi * u, 2.24 + 0.33 * (1 - math.sin(t)), 6.56 + 0.26 * (1 - math.cos(t)))
    grid(mouth, 160, 14, 'mouth', blue); grid(lambda u, v: at(2 * math.pi * u, 2.24, 6.80 + 0.95 * v), 160, 4, 'casing', blue)
    for i in range(36): a = 2 * math.pi * (i + 0.5) / 36; cyl('bolt', at(a, 2.50, 6.580), at(a, 2.50, 6.555), 0.024, 0.024, gold, 6)
    # what carries the motor: four struts and its fairing, against the light
    for i in range(4):
        a = math.pi * (0.25 + 0.5 * i); p, q = at(a, 0.3, 8.0), at(a, 2.7, 8.0); cyl('strut', p, q, 0.075, 0.075, iron, 24)
    cyl('motor', V(0, 0, -7.5), V(0, 0, -9.4), 0.50, 0.30, iron, 48)
    # the floor, and what stands on it
    x = -2.45
    while x < 2.45:
        w = 0.19; o = grid(lambda u, v, x=x: V(x + 0.004 + (w - 0.008) * u, Y0 - 0.004 * abs(2 * u - 1) ** 8, -(0.8 + 5.72 * v)), 6, 10, 'deck', deck)
        for q in o.data.uv_layers[0].data: q.uv = (q.uv[0] * 0.19, 5.7 * q.uv[1])
        x += w
    beech = planks('beech', '#7a4a22', '#c08a4c', 0.45, 0.2); cx, cz, ry = 1.62, -4.05, math.radians(-32)
    def ch(px, py, pz): return V(cx + px * math.cos(ry) + pz * math.sin(ry), Y0 + py, cz - px * math.sin(ry) + pz * math.cos(ry))
    for sx in (-1, 1):
        cyl('leg', ch(0.19 * sx, 0, 0.19), ch(0.18 * sx, 0.45, 0.17), 0.013, 0.018, beech, 20); cyl('leg', ch(0.18 * sx, 0, -0.23), ch(0.19 * sx, 0.46, -0.19), 0.013, 0.018, beech, 20); cyl('post', ch(0.19 * sx, 0.44, -0.19), ch(0.18 * sx, 0.92, -0.27), 0.017, 0.013, beech, 20)
    grid(lambda u, v: ch((u - 0.5) * 0.44, 0.468 - 0.012 * math.sin(math.pi * u) * math.sin(math.pi * v), (v - 0.5) * 0.42), 16, 16, 'seat', beech); cyl('rim', ch(-0.22, 0.455, 0.21), ch(0.22, 0.455, 0.21), 0.016, 0.016, beech, 16)
    for y in (0.62, 0.76, 0.88): grid(lambda u, v, y=y: ch((u - 0.5) * 0.37, y + 0.075 * (v - 0.5), -0.20 - 0.17 * (y - 0.44) - 0.030 * math.sin(math.pi * u)), 14, 4, 'slat', beech)
    pap = paper('pap', trans=0.1)
    for i in range(9):      # the test protocol, and the brick that keeps it here
        t = rnd.normal(0, 0.05); lift = 0.05 if i > 6 else 0.0
        grid(lambda u, v, i=i, t=t, lift=lift: ch(0.01 + (u - 0.5) * 0.21 * math.cos(t) - (v - 0.5) * 0.297 * math.sin(t), 0.472 + 0.0012 * i + lift * max(0, 0.42 - v) ** 1.6 * 4 * (0.6 + 0.4 * u), 0.02 + (v - 0.5) * 0.297 * math.cos(t) + (u - 0.5) * 0.21 * math.sin(t)), 14, 18, 'page', pap)
    brick = solid('brick', '#9c4327', 0.9, bump=0.9, scale=90.0); e = box('brick', (0.20, 0.095, 0.062), ch(0.01, 0.484 + 0.031, 0.045), brick, 0.004); e.rotation_euler = (0, 0, ry + 0.3)
    # the sign
    SX, SY, SD, SWI, SHI = 1.60, 1.20, 4.62, 1.02, 0.50; im = Image.new('RGB', (2040, 1000), (238, 236, 226)); d = ImageDraw.Draw(im); INK = (30, 34, 118)
    F = lambda px: ImageFont.truetype(FONT, px) if FONT else ImageFont.load_default(px)
    d.rounded_rectangle((44, 44, 1996, 956), 70, outline=INK, width=26); d.text((1020, 330), 'HOLD ON TO', INK, F(262), anchor='mm'); d.text((1020, 650), 'YOUR PAPERS', INK, F(262), anchor='mm')
    for q in (110, 1930):
        for r_ in (110, 890): d.ellipse((q - 20, r_ - 20, q + 20, r_ + 20), fill=(60, 50, 40))
    im.save(TMP + '/tunnel-sign.png'); m = Mat('enamel'); tx = m.n('ShaderNodeTexImage', {'image': bpy.data.images.load(TMP + '/tunnel-sign.png')}, Vector=(m.n('ShaderNodeUVMap'), 0))
    enamel = m.surface(m.n('ShaderNodeBsdfPrincipled', Base__Color=(tx, 0), Roughness=0.22, Coat__Weight=0.8))
    grid(lambda u, v: V(SX + (u - 0.5) * SWI, SY + (v - 0.5) * SHI, -SD + 0.012 * math.cos((u - 0.5) * 2.6) * math.cos((v - 0.5) * 2.2)), 20, 12, 'sign', enamel); box('back', (SWI, 0.006, SHI), V(SX, SY, -SD - 0.004), iron)
    for q in (-1, 1): cyl('chain', V(SX + q * 0.40, SY + SHI / 2 - 0.02, -SD), V(SX + q * 0.40, SY + SHI / 2 + 0.55, -SD - 0.03), 0.007, 0.007, gold, 10)
    # the lamps on the walls, in their cages
    glow = Mat('glow'); glow = glow.surface(glow.n('ShaderNodeEmission', Color=(1.0, 0.66, 0.30), Strength=arg('glow', 26.0)))
    for d in (2.48, 3.35, 4.25, 5.15, 6.05):
        for a in (math.radians(23), math.radians(157)):
            r = R(d); up = at(a, 1, 0); c = at(a, r - 0.10, d); bpy.ops.mesh.primitive_uv_sphere_add(radius=0.050, location=c, segments=24, ring_count=16); g = bpy.context.object; g.data.materials.append(glow)
            cyl('base', at(a, r + 0.01, d), at(a, r - 0.055, d), 0.075, 0.060, iron, 24)
            for i in range(4):
                b0 = math.pi * i / 4; n1 = V(0, 0, 1) * math.cos(b0) + at(a + math.pi / 2, 1, 0) * math.sin(b0); pts = [c + up * -(0.075 * math.sin(t)) + n1 * 0.070 * math.cos(t) + up * 0.03 for t in np.linspace(0, math.pi, 9)]
                for p, q in zip(pts, pts[1:]): cyl('cage', p, q, 0.0035, 0.0035, iron, 6, False)
            light('POINT', at(a, r - 0.24, d), V(0, 0, -d), arg('lamp', 8.5), (1.0, 0.68, 0.36), 0.06)
    sky = Mat('sky'); co = sky.n('ShaderNodeTexCoord'); g = sky.n('ShaderNodeTexGradient', {'gradient_type': 'SPHERICAL'}, Vector=(sky.n('ShaderNodeMapping', Vector=(co, 'Object'), Scale=(0.24, 0.24, 0.24)), 0))
    sky = sky.surface(sky.n('ShaderNodeEmission', Color=(sky.ramp((g, 0), [(0.0, srgb('#5d8f9c')), (1.0, srgb('#d8eeee'))]), 0), Strength=arg('sky', 0.62))); bpy.ops.mesh.primitive_circle_add(radius=3.6, location=V(0, 0, -12.6), rotation=(math.radians(90), 0, 0), fill_type='NGON', vertices=96); bpy.context.object.data.materials.append(sky)

# ------------------------------------------------------------------ the fan: six wide blades, brass along their leading edge, a blue hub
if PASS == 'fan':
    tip = brass('tip', 0.42, '#c8913f')
    for k in range(6):
        a = 2 * math.pi * k / 6
        def f(u, v, face=1, a=a):
            v = 1 - (1 - v) ** 1.6; r = 0.36 + (2.17 - 0.36) * v; q = (r - 0.36) / 1.81; c = (0.44 + 0.50 * math.sin(math.pi * min(1, 0.12 + q * 0.80))) * math.sqrt(max(0.0, 1 - max(0.0, (q - 0.86) / 0.14) ** 2.4)); pit = math.radians(56 - 32 * q)
            x = (u - 0.44) * c; th = 0.055 * (1 - 0.6 * q) * math.sin(math.pi * u ** 0.7) * face; return V(0, 0, -D_FAN) + at(a, r, 0) + at(a + math.pi / 2, 1, 0) * (x * math.cos(pit) - th * math.sin(pit)) + V(0, 0, 1) * (x * math.sin(pit) + th * math.cos(pit))
        o = grid(f, 24, 80, 'blade', blade); o.data.materials.append(tip)
        for q in o.data.uv_layers[0].data: q.uv = (q.uv[0] * 0.5 + k * 3.1, q.uv[1] * 1.8)
        for i, p in enumerate(o.data.polygons):
            u, v = (i % 24) / 24, 1 - (1 - (i // 24) / 80) ** 1.6
            if v > 0.915 or (v > 0.5 and u > 0.875): p.material_index = 1
        grid(lambda u, v: f(u, v, -0.4), 24, 80, 'back', blade)
    prof = [(0.0, 0.62), (0.14, 0.60), (0.28, 0.51), (0.38, 0.37), (0.44, 0.20), (0.46, 0.0), (0.46, -0.3)]; n = 96
    mesh('hub', [at(2 * math.pi * i / n, r, D_FAN - z) for r, z in prof for i in range(n)], [(j * n + i, j * n + (i + 1) % n, (j + 1) * n + (i + 1) % n, (j + 1) * n + i) for j in range(len(prof) - 1) for i in range(n)], blue, True)
    s.render.film_transparent = True

# ------------------------------------------------------------------ light: a pale morning at the far end, little yellow lamps, a breath from behind us
light('AREA', V(0, 0.2, -12.2), V(0, 0, 0), arg('day', 165.0), (0.72, 0.90, 1.0), 4.6)
light('AREA', V(-0.8, 1.2, 1.6), V(0, 0, -5), arg('front', 60.0 if PASS == 'fan' else 16.0), (1.0, 0.80, 0.58), 2.4)
if PASS == 'fan': [light('POINT', at(math.pi * i / 3, 2.0, 5.2), V(0, 0, -7), arg('ringl', 40.0), (1.0, 0.68, 0.36), 0.2) for i in range(6)]
if PASS == 'tunnel': light('SPOT', V(0.5, 1.7, -2.5), V(1.62, -1.5, -4.05), 90.0, (1.0, 0.80, 0.55), 0.10, spot=34, blend=0.8)      # on the chair
world((0.35, 0.30, 0.25), 0.03)
t = FAN if PASS == 'fan' else FX; cam = bpy.data.cameras.new('cam'); o = bpy.data.objects.new('cam', cam); s.collection.objects.link(o); s.camera = o; o.rotation_euler = (math.radians(90), 0, 0); cam.sensor_fit = 'HORIZONTAL'; cam.angle_x = 2 * math.atan(t); cam.clip_start = 0.01
render(out, W, W if PASS == 'fan' else round(W * FY / FX), SPP, look=arg('look', 'AgX - Medium High Contrast'), exposure=arg('ev', 0.0), alpha=PASS == 'fan')
