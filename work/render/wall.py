"""s04, the line in the sun: what the wall is made of. wall.py <out.png> --what=tile|leaves|sprig|peg|frame [--w= --spp=]
tile: one square metre of limewashed plaster in raking sun, repeating in both directions | leaves: the shadow a sprig of olive throws
on a wall (white = sun) | sprig: one stem of it, white on black, to cast live shadows | peg: a wooden clothes peg from the front, on alpha |
frame: a gilded museum frame for one A4 sheet, from the front in the evening sun, on alpha. docs/js/wall.js puts them together."""
import sys, os; sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from common import *
import numpy as np
out = sys.argv[1]; WHAT = arg('what', 'tile'); W = arg('w', 1280); SPP = arg('spp', 48); s = reset(); rnd = np.random.default_rng(arg('seed', 5))

def ortho(w, h, tilt=0.0):
    cam = bpy.data.cameras.new('cam'); cam.type = 'ORTHO'; cam.ortho_scale = max(w, h); o = bpy.data.objects.new('cam', cam); s.collection.objects.link(o); o.location = V(0, 0, 3); o.rotation_euler = (math.pi / 2, 0, 0); s.camera = o; return o

if WHAT == 'tile':
    m = Mat('plaster'); co = m.n('ShaderNodeTexCoord'); xyz = m.n('ShaderNodeSeparateXYZ', Vector=(co, 'Object')); f = lambda op, *a: (m.n('ShaderNodeMath', {'operation': op}, **{'_%d' % i: v for i, v in enumerate(a)}), 0)
    tx, tz = f('MULTIPLY', (xyz, 'X'), 2 * math.pi), f('MULTIPLY', (xyz, 'Z'), 2 * math.pi)       # the square metre wrapped onto a torus in 4D: every noise repeats
    vec = m.n('ShaderNodeCombineXYZ', X=f('COSINE', tx), Y=f('SINE', tx), Z=f('COSINE', tz)); w4 = f('SINE', tz)
    def noise(scale, detail=4.0, rough=0.55, dist=0.0): return (m.n('ShaderNodeTexNoise', {'noise_dimensions': '4D'}, Vector=(vec, 0), W=w4, Scale=scale, Detail=detail, Roughness=rough, Distortion=dist), 0)
    cloud, trowel, grain, fine = noise(0.75, 6, 0.6, 0.6), noise(1.5, 4, 0.50, 0.35), noise(22, 5, 0.62), noise(110, 3, 0.6)
    pits = (m.n('ShaderNodeTexVoronoi', {'voronoi_dimensions': '4D'}, Vector=(vec, 0), W=w4, Scale=15.0), 0); pit = m.ramp(pits, [(0.0, (0, 0, 0)), (0.055, (0.2,) * 3), (0.11, (1, 1, 1))])
    h = f('ADD', f('ADD', f('MULTIPLY', trowel, 1.0), f('MULTIPLY', grain, 0.085)), f('ADD', f('MULTIPLY', fine, 0.022), f('MULTIPLY', (pit, 0), 0.035)))
    b = m.n('ShaderNodeBump', Strength=1.0, Distance=arg('relief', 0.020), Height=h); hx = arg('hex', 'cf8262,dd9a7a').split(',')
    tone = m.ramp(cloud, [(0.28, srgb(hx[0])), (0.72, srgb(hx[1]))]); mesh('wall', [V(-0.6, -0.6, 0), V(0.6, -0.6, 0), V(0.6, 0.6, 0), V(-0.6, 0.6, 0)], [(0, 1, 2, 3)], m.surface(m.n('ShaderNodeBsdfDiffuse', Color=(tone, 0), Roughness=0.9, Normal=(b, 0))))
    ortho(1, 1); d_ = V(-0.46, 0.56, 0.68).normalized(); light('SUN', d_ * 4, V(0, 0, 0), 4.6, (1.0, 0.95, 0.88), angle=0.6); world((0.55, 0.70, 1.0), 0.28)
    render(out, W, W, SPP, view='Standard', look='None', exposure=arg('ev', 0.0), bounces=2)
elif WHAT in ('leaves', 'sprig'):
    # five drooping stems of olive, half a metre to a metre and a half from the wall, so some leaves are crisp and some soft
    k = plain = Mat('leaf'); lm = k.surface(k.n('ShaderNodeBsdfDiffuse', Color=(0.02, 0.02, 0.02))); wall = Mat('white'); wm = wall.surface(wall.n('ShaderNodeBsdfDiffuse', Color=(1, 1, 1))); mesh('wall', [V(-4, -4, 0), V(4, -4, 0), V(4, 4, 0), V(-4, 4, 0)], [(0, 1, 2, 3)], wm)
    d_ = V(-0.38, 0.50, 0.78).normalized(); vs, fs = [], []
    def leaf(p, ax, L, wd):
        n = Vector(rnd.normal(size=3)).normalized(); side = ax.cross(n).normalized(); nrm = side.cross(ax); i0 = len(vs); N = 7
        for i in range(N + 1):
            t = i / N; hw = wd * math.sin(math.pi * min(1, t * 0.94 + 0.03)) ** 0.8; c = p + ax * (L * t) + nrm * (0.10 * L * math.sin(math.pi * t)); vs.extend([c - side * hw, c + side * hw])
        fs.extend([(i0 + 2 * i, i0 + 2 * i + 1, i0 + 2 * i + 3, i0 + 2 * i + 2) for i in range(N)])
    def stem(p, ax, L, r, depth):
        n = int(L / 0.012); pts = []
        for i in range(n):
            t = i / n; ax = (ax + Vector((rnd.normal(0, 0.05), rnd.normal(0, 0.04), rnd.normal(0, 0.05) - 0.030))).normalized(); p = p + ax * (L / n); pts.append(p.copy())
            if i % 2 == 0 and t > 0.06:
                a = Vector(rnd.normal(size=3)); o_ = (a - ax * a.dot(ax)).normalized()
                for sg in (1, -1): leaf(p, (ax * 0.62 + o_ * sg * 0.78).normalized(), rnd.uniform(0.040, 0.064) * (1 - 0.35 * t), rnd.uniform(0.0048, 0.0070))
            if depth and rnd.random() < 0.085: a = Vector(rnd.normal(size=3)); stem(p.copy(), (ax * 0.7 + (a - ax * a.dot(ax)).normalized() * 0.7).normalized(), L * rnd.uniform(0.35, 0.6), r * 0.6, depth - 1)
        cu = bpy.data.curves.new('stem', 'CURVE'); cu.dimensions = '3D'; cu.bevel_depth = r; sp = cu.splines.new('POLY'); sp.points.add(len(pts) - 1)
        for q, c in zip(sp.points, pts): q.co = (*c, 1)
        cu.materials.append(lm); s.collection.objects.link(bpy.data.objects.new('stem', cu))
    at = lambda x, y, z: V(x, y, 0) + d_ * z         # a point z along the sunbeam that lands on (x, y)
    STEMS = (((0.10, 0.66), (-0.62, -0.7), 0.62, 0.8), ((-0.05, 0.68), (-0.25, -0.95), 0.80, 0.55), ((0.12, 0.66), (0.5, -0.8), 0.62, 1.3), ((0.16, 0.68), (0.12, -1.0), 0.95, 1.0), ((-0.16, 0.68), (-0.75, -0.45), 0.42, 1.5))
    if WHAT == 'sprig': d_ = V(0, 0, 1); STEMS = (((0.02, 0.46), (-0.35, -0.9), 0.62, 0.3), ((0.06, 0.46), (0.25, -0.95), 0.74, 0.3))
    for (x, y), (dx, dy), L, z in STEMS: stem(at(x, y, z), V(dx, dy, rnd.uniform(-0.1, 0.1)).normalized(), L, 0.0026, 1)
    mesh('leaves', vs, fs, lm)
    if WHAT == 'sprig':
        lm.node_tree.nodes.clear(); e = lm.node_tree.nodes.new('ShaderNodeEmission'); lm.node_tree.links.new(e.outputs[0], lm.node_tree.nodes.new('ShaderNodeOutputMaterial').inputs[0]); s.objects['wall'].hide_render = True
        ortho(0.9, 0.9); render(out, W, W, 16, view='Standard', look='None', bounces=0); sys.exit()
    for o in s.objects:
        if o.name != 'wall' and o.type in ('MESH', 'CURVE'): o.visible_camera = o.visible_diffuse = False
    ortho(1.2, 1.2); light('SUN', d_ * 4, V(0, 0, 0), math.pi / d_.dot(V(0, 0, 1)), (1, 1, 1), angle=1.1); render(out, W, W, SPP, view='Standard', look='None', bounces=0)
elif WHAT == 'frame':
    ow, oh = 0.1000, 0.1435; K = arg('k', 1.0)                                                      # half the opening: the sheet's edge sits under the lip
    # the moulding's section, mm outward from the opening and up from the wall: a lip, a cove rising to the rope, a fall to the outer bead
    P = np.array([(0, -1), (0, 3.2), (0.6, 4.1), (1.6, 4.4), (2.8, 4.0), (3.4, 2.6), (6.2, 2.4), (8.6, 3.2), (11, 5.0), (13.2, 7.8), (15, 10.6), (15.8, 11.8), (16.4, 11.2), (21.6, 11.2), (22.2, 12.0), (23.4, 11.2), (24.4, 8.8), (25.6, 7.4), (28.4, 7.0), (30.2, 7.6), (31.2, 6.6), (32, 4.0), (32.2, -1)]) * 0.001
    dst = np.r_[0, np.cumsum(np.hypot(*np.diff(P, axis=0).T))]; pu = lambda v: (np.interp(v * dst[-1], dst, P[:, 0]), np.interp(v * dst[-1], dst, P[:, 1]))
    m = Mat('gold'); co = m.n('ShaderNodeTexCoord'); ob = (co, 'Object'); N = lambda sc, det=5.0, r=0.6: (m.n('ShaderNodeTexNoise', Vector=ob, Scale=sc, Detail=det, Roughness=r), 0)
    ao = (m.n('ShaderNodeAmbientOcclusion', {'samples': 8}, Distance=0.006), 1); worn = m.n('ShaderNodeMath', {'operation': 'ADD'}, _0=ao, _1=(m.n('ShaderNodeMath', {'operation': 'MULTIPLY'}, _0=N(240), _1=0.34), 0))
    leaf = (m.ramp((worn, 0), [(0.62, srgb('#2c1409')), (0.80, srgb('#96642a')), (1.02, srgb('#ecc676'))]), 0)
    gold = m.surface(m.n('ShaderNodeBsdfPrincipled', Base__Color=leaf, Metallic=(m.ramp((worn, 0), [(0.60, (0.35,) * 3), (0.82, (1.0,) * 3)]), 0), Roughness=(m.ramp(N(130), [(0.3, (0.20,) * 3), (0.72, (0.46,) * 3)]), 0),
        Normal=(m.n('ShaderNodeBump', Strength=0.4, Distance=0.0006, Height=N(420, 6, 0.7)), 0)))
    for i in range(4):                                                                               # four rails, mitred
        a, L, off = i * math.pi / 2, (ow, oh)[i % 2], (oh, ow)[i % 2]
        def rail(u, v, a=a, L=L, off=off):
            o_, z = pu(v); x, y = (2 * u - 1) * (L + o_), off + o_; return V(x * math.cos(a) - y * math.sin(a), x * math.sin(a) + y * math.cos(a), z)
        grid(rail, 60, 150, 'rail%d' % i, gold)
    import bmesh
    bm = bmesh.new(); bmesh.ops.create_uvsphere(bm, u_segments=20, v_segments=12, radius=1.0); me = bpy.data.meshes.new('ball'); bm.to_mesh(me); me.materials.append(gold); [setattr(f, 'use_smooth', True) for f in me.polygons]
    from mathutils import Matrix
    def ball(x, y, z, sx, sy, sz, rot=0.0):
        o = bpy.data.objects.new('ball', me); s.collection.objects.link(o); R = Matrix.Rotation(rot, 4, 'Z')
        o.matrix_world = Matrix(((1, 0, 0, 0), (0, 0, -1, 0), (0, 1, 0, 0), (0, 0, 0, 1))) @ Matrix.Translation((x, y, z)) @ R @ Matrix.Diagonal((sx, sy, sz, 1))
    for i in range(4):
        a, L, off = i * math.pi / 2, (ow, oh)[i % 2], (oh, ow)[i % 2]; c_, s_ = math.cos(a), math.sin(a); put = lambda x, y, *r: ball(x * c_ - y * s_, x * s_ + y * c_, *r)
        n = round(2 * (L + 0.0048) / 0.0046)
        for k in range(n + 1): put(-(L + 0.0048) + 2 * (L + 0.0048) * k / n, off + 0.0048, 0.0030, 0.0020, 0.0020, 0.0022)           # the pearls along the opening
        n = round(2 * (L + 0.019) / 0.0062)
        for k in range(n):                                                                                                 # the rope: slanted strands, turning at the middle of the rail
            x = -(L + 0.019) + 2 * (L + 0.019) * (k + 0.5) / n; put(x, off + 0.0190, 0.0112, 0.0044, 0.0019, 0.0030, a + (0.75 if x > 0 else -0.75))
        for sg in (-1, 1):                                                                                                 # leaves running in from the corners over the cove
            for k in range(6): put(sg * (L - 0.006 - 0.011 * k), off + 0.0115 - 0.0004 * k, 0.0062, 0.0074 - 0.0007 * k, 0.0026 - 0.0002 * k, 0.0032 - 0.0003 * k, a + sg * (0.42 if k % 2 else -0.42))
    for sx in (-1, 1):
        for sy in (-1, 1):                                                                                                 # a shell on every corner
            cx, cy, a0 = sx * (ow + 0.0265), sy * (oh + 0.0265), math.atan2(-sy, -sx)
            for k in range(9):
                t = (k - 4) / 4; a = a0 + 1.05 * t; r = 0.0140 - 0.0022 * abs(t); ball(cx + r * math.cos(a), cy + r * math.sin(a), 0.0135 - 0.003 * abs(t), 0.0135 - 0.0026 * abs(t), 0.0025, 0.0036, a)
            ball(cx, cy, 0.0130, 0.0058, 0.0058, 0.0052); ball(cx, cy, 0.0178, 0.0026, 0.0026, 0.0022)
    ortho(0.268, 0.356); d_ = V(0.84, 0.42, 0.62).normalized(); light('SUN', d_ * 4, V(0, 0, 0), 4.6, (1.0, 0.94, 0.86), angle=1.0); world((0.50, 0.46, 0.50), 0.34)
    light('AREA', V(0.5, 0.75, 0.55), V(0, 0, 0), 9, (1.0, 0.90, 0.76), 0.55); light('AREA', V(-0.6, -0.1, 0.45), V(0, 0, 0), 2.6, (0.72, 0.80, 1.0), 0.5); s.render.film_transparent = True
    render(out, int(W * 0.268 / 0.356), W, SPP, view='Standard', look='None', exposure=arg('ev', 0.0), alpha=True)
else:
    # the peg: two beech legs, the front one seen flat, the spring's wire across its waist
    m = Mat('beech'); co = m.n('ShaderNodeTexCoord'); g = m.n('ShaderNodeTexNoise', Vector=(m.n('ShaderNodeMapping', Vector=(co, 'Object'), Scale=(900, 900, 34)), 0), Scale=1.0, Detail=6.0, Roughness=0.7)
    beech = m.surface(m.n('ShaderNodeBsdfPrincipled', Base__Color=(m.ramp((g, 0), [(0.30, srgb('#b98350')), (0.70, srgb('#e3bd8a'))]), 0), Roughness=0.62, Normal=(m.n('ShaderNodeBump', Strength=0.35, Distance=0.00015, Height=(g, 0)), 0)))
    st = Mat('steel'); steel = st.surface(st.n('ShaderNodeBsdfPrincipled', Base__Color=srgb('#c4c7cc'), Metallic=1.0, Roughness=0.28))
    def leg(z, name): return box(name, (0.0100, 0.0050, 0.0720), V(0, 0, z), beech, 0.0009, segs=4)
    leg(0.0030, 'front'); leg(-0.0032, 'rear')
    def wire(pts, r=0.00085):
        cu = bpy.data.curves.new('w', 'CURVE'); cu.dimensions = '3D'; cu.bevel_depth = r; cu.bevel_resolution = 5; sp = cu.splines.new('POLY'); sp.points.add(len(pts) - 1)
        for q, c in zip(sp.points, pts): q.co = (*V(*c), 1)
        cu.materials.append(steel); s.collection.objects.link(bpy.data.objects.new('w', cu))
    for y in (-0.0065, 0.0012): wire([(-0.0060, y, -0.004), (-0.0060, y, 0.0058), (0.0060, y, 0.0058), (0.0060, y, -0.004)])
    for k in range(5): x = 0.0062 + 0.0; wire([(-0.0062 + 0.0124 * (k % 2), -0.0026 + 0.0035 * math.cos(a), 0.0008 + 0.0035 * math.sin(a)) for a in np.linspace(0, 6.28, 24)])
    ortho(0.020, 0.080); d_ = V(-0.46, 0.56, 0.68).normalized(); light('SUN', d_ * 4, V(0, 0, 0), 4.2, (1.0, 0.95, 0.88), angle=0.6); world((0.75, 0.72, 0.80), 0.55); s.render.film_transparent = True
    render(out, W // 4, W, SPP, view='Standard', look='None', alpha=True)
