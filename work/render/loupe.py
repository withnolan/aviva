"""s07, the magnifying glass. loupe.py <out.png> --s=fibres : a tile of paper from straight above, 3.2 mm wide, that repeats without a seam
                          loupe.py <out.png> --s=glass  : the glass itself on alpha, its lens clear, with the shadow it throws
Here one unit is a millimetre."""
import sys, os; sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from common import *
import numpy as np
out = sys.argv[1]; S = arg('s', 'fibres'); W = arg('w', 1200); SPP = arg('spp', 96)
s = reset(); rnd = np.random.default_rng(80)

def ortho(x, y, size, w, h):      # looking down on (x, y), `size` mm wide
    cam = bpy.data.cameras.new('cam'); o = bpy.data.objects.new('cam', cam); s.collection.objects.link(o); o.location = (x, y, 400); cam.type = 'ORTHO'; cam.ortho_scale = size; cam.sensor_fit = 'HORIZONTAL'; cam.clip_start = 0.1; cam.clip_end = 1000; s.camera = o

def fibres():
    """fibres fall one after another onto a height map: each one lies on those below it, and bridges the gaps between them"""
    L, G = 3.2, 1024; H = np.zeros((G, G), np.float32); cell = L / G; N = arg('n', 2300); V_, F_ = [], []; base = 0; M = 10
    ring = np.linspace(0, 2 * math.pi, M, endpoint=False)
    def lay(length, width, thick, stiff, flat=True):
        nonlocal base
        K = max(12, int(length / 0.022)); ds = length / (K - 1); t = np.linspace(0, 1, K)
        a = rnd.normal(0.2, 1.0) + np.cumsum(np.convolve(rnd.normal(0, 1, K + 20), np.hanning(21) / 6.5, 'valid')) * ds * (2.4 if width > 0.026 else 3.2)
        for _ in range(rnd.poisson(length * 0.35)): a = a + rnd.normal(0, 0.5) / (1 + np.exp(-(t - rnd.uniform(0.1, 0.9)) * K * 0.8))      # a kink
        x = rnd.uniform(0, L) + np.cumsum(np.cos(a)) * ds; y = rnd.uniform(0, L) + np.cumsum(np.sin(a)) * ds; nx, ny = -np.sin(a), np.cos(a)
        wv = width * (0.86 + 0.14 * np.sin(t * rnd.uniform(6, 16) + rnd.uniform(0, 6))) * np.clip(np.minimum(t, 1 - t) * length / 0.10 + 0.25, 0, 1) ** 0.5
        h = np.full(K, -1.0)
        for o in (-0.4, 0, 0.4): h = np.maximum(h, H[((y + ny * wv * o) / cell).astype(int) % G, ((x + nx * wv * o) / cell).astype(int) % G])
        z = h.copy()
        for _ in range(stiff):                                    # a stiff strip pulled tight over what is under it
            p = np.pad(z, 2, 'edge'); z = np.maximum(h, 0.06 * p[:-4] + 0.24 * p[1:-3] + 0.4 * p[2:-2] + 0.24 * p[3:-1] + 0.06 * p[4:])
        roll = rnd.normal(0, 0.16) + np.convolve(rnd.normal(0, 1, K + 30), np.hanning(31) / 16, 'valid')[:K] * 0.35
        if flat and rnd.random() < 0.45: roll = roll + math.pi * rnd.choice((-1, 1)) / (1 + np.exp(-(t - rnd.uniform(0.15, 0.85)) * length / 0.035))    # a twist
        cx = np.cos(ring)[None, :] * wv[:, None] / 2; th = thick * (0.55 + 0.45 * np.abs(np.cos(ring))) if flat else np.full(M, thick); cz = np.sin(ring)[None, :] * th[None, :] / 2      # a collapsed tube: thin in the middle, a rounded edge
        c, sn = np.cos(roll)[:, None], np.sin(roll)[:, None]; u = cx * c - cz * sn; v = cx * sn + cz * c; lift = -v.min(1, keepdims=True) * 0.9; zz = z[:, None] + lift + v
        P = np.stack([x[:, None] + nx[:, None] * u, y[:, None] + ny[:, None] * u, zz], -1).reshape(-1, 3)
        top = zz.max(1)
        for o in np.linspace(-0.5, 0.5, max(3, int(width / cell) + 1)):
            for f in (0, 0.5):
                xi, yi = x + np.cos(a) * ds * f + nx * wv * o * np.abs(np.cos(roll)), y + np.sin(a) * ds * f + ny * wv * o * np.abs(np.cos(roll)); np.maximum.at(H, ((yi / cell).astype(int) % G, (xi / cell).astype(int) % G), top - thick * 0.15)
        i = np.arange(K - 1)[:, None] * M + np.arange(M)[None, :]; j = np.arange(K - 1)[:, None] * M + (np.arange(M) + 1)[None, :] % M; q = np.stack([i, j, j + M, i + M], -1).reshape(-1, 4)
        for sx in (-L, 0, L):                                     # and once more on the other side, where it crosses the tile's edge
            for sy in (-L, 0, L):
                if x.max() + sx > -0.2 and x.min() + sx < L + 0.2 and y.max() + sy > -0.2 and y.min() + sy < L + 0.2: V_.append(P + (sx, sy, 0)); F_.append(q + base); base += len(P)
    for k in range(N):
        if rnd.random() < 0.26: lay(rnd.uniform(1.7, 3.0), rnd.uniform(0.028, 0.042), rnd.uniform(0.008, 0.012), 26)       # softwood: long and wide
        else: lay(rnd.uniform(0.6, 1.3), rnd.uniform(0.015, 0.024), rnd.uniform(0.007, 0.010), 14)                        # hardwood
        if k > N * 0.6 and rnd.random() < 0.5: lay(rnd.uniform(0.15, 0.7), rnd.uniform(0.003, 0.006), 0.003, 8, False)       # a loose fibril
    P, F = np.concatenate(V_).astype(np.float32), np.concatenate(F_).astype(np.int32); print('fibres', len(V_), 'faces', len(F), 'thickness mm', round(float(H.max()), 3), 'mean', round(float(H.mean()), 3))
    me = bpy.data.meshes.new('mat'); me.vertices.add(len(P)); me.vertices.foreach_set('co', P.ravel()); me.loops.add(F.size); me.loops.foreach_set('vertex_index', F.ravel()); me.polygons.add(len(F)); me.polygons.foreach_set('loop_start', np.arange(0, F.size, 4, dtype=np.int32)); me.update(); me.polygons.foreach_set('use_smooth', np.ones(len(F), bool))
    m = Mat('pulp'); co = m.n('ShaderNodeTexCoord'); n = m.n('ShaderNodeTexNoise', Vector=(co, 'Object'), Scale=60.0, Detail=5.0, Roughness=0.7); b = m.n('ShaderNodeBump', Strength=0.5, Distance=0.003, Height=(n, 0))
    d = m.n('ShaderNodeBsdfDiffuse', Color=(0.86, 0.855, 0.84), Normal=(b, 0)); t = m.n('ShaderNodeBsdfTranslucent', Color=(0.92, 0.88, 0.80), Normal=(b, 0)); g = m.n('ShaderNodeBsdfGlossy', Roughness=0.32, Normal=(b, 0))
    mx = m.n('ShaderNodeMixShader', _0=0.34); m.t.links.new(d.outputs[0], mx.inputs[1]); m.t.links.new(t.outputs[0], mx.inputs[2]); m2 = m.n('ShaderNodeMixShader', _0=0.07); m.t.links.new(mx.outputs[0], m2.inputs[1]); m.t.links.new(g.outputs[0], m2.inputs[2])
    o = bpy.data.objects.new('mat', me); s.collection.objects.link(o); me.materials.append(m.surface(m2))
    bed = Mat('bed'); mesh('bed', [(-9, -9, -0.001), (12, -9, -0.001), (12, 12, -0.001), (-9, 12, -0.001)], [(0, 1, 2, 3)], bed.surface(bed.n('ShaderNodeBsdfDiffuse', Color=(0.62, 0.60, 0.57))))
    light('SUN', Vector((-0.80, 0.52, 0.50)) * 4, Vector((0, 0, 0)), 7.4, (1.0, 0.89, 0.76), angle=3.0); world((0.74, 0.82, 1.0), 0.70)
    ortho(L / 2, L / 2, L, W, W); render(out, W, W, SPP, exposure=arg('ev', 0.0))

def glass():
    """the frame: x from -0.62 to 1.20 lens widths, y (down) from -0.62 to 1.40 (sections.css: .loupe__glass). The lens is 75 mm"""
    from PIL import Image
    D = 75.0; R = D / 2; X0, X1, Y0, Y1 = -0.62, 1.20, -0.62, 1.40; HT = round(W * (Y1 - Y0) / (X1 - X0)); a = math.radians(40); dr = Vector((math.sin(a), -math.cos(a), 0))
    st = Mat('steel'); co = st.n('ShaderNodeTexCoord'); n = st.n('ShaderNodeTexNoise', Vector=(co, 'Object'), Scale=0.8, Detail=6.0); steel = st.surface(st.n('ShaderNodeBsdfPrincipled', Base__Color=(0.62, 0.63, 0.66), Metallic=1.0, Roughness=(st.ramp((n, 0), [(0.3, (0.13,) * 3), (0.7, (0.22,) * 3)]), 0)))
    lq = Mat('lacquer'); lac = lq.surface(lq.n('ShaderNodeBsdfPrincipled', Base__Color=srgb('#1a1766'), Roughness=0.35, Coat__Weight=1.0, Coat__Roughness=0.04))
    gm = Mat('lens'); fr = gm.n('ShaderNodeFresnel', IOR=1.75); mx = gm.n('ShaderNodeMixShader', _0=(fr, 0)); tr = gm.n('ShaderNodeBsdfTransparent'); gl = gm.n('ShaderNodeBsdfGlossy', Roughness=0.10); gm.t.links.new(tr.outputs[0], mx.inputs[1]); gm.t.links.new(gl.outputs[0], mx.inputs[2]); lens = gm.surface(mx)
    def spin(name, prof, mat, n=192, at=Matrix.Identity(4), close=True):      # a profile (r, z) turned round the z axis
        vs = [at @ Vector((r * math.cos(k / n * 2 * math.pi), r * math.sin(k / n * 2 * math.pi), z)) for k in range(n) for r, z in prof]; m = len(prof)
        return mesh(name, vs, [((k * m + i), ((k + 1) % n) * m + i, ((k + 1) % n) * m + (i + 1) % m, k * m + (i + 1) % m) for k in range(n) for i in range(m if close else m - 1)], mat, True)
    spin('ring', [(R - 0.5, -4.0), (R + 3.6, -4.0), (R + 3.6, 0.6)] + [(R + 1.75 + 1.85 * math.cos(q), 0.6 + 2.9 * math.sin(q)) for q in np.linspace(0.05, math.pi - 0.35, 28)] + [(R - 0.1, 0.9), (R - 0.5, 0.7)], steel)
    C = 160.0; cap = [(r, 2.0 + math.sqrt(C * C - r * r) - math.sqrt(C * C - R * R)) for r in np.linspace(0.02, R, 40)]; g = spin('lens', cap, lens, close=False)
    M = Matrix.Translation(dr * (R + 3.0)) @ Vector((0, 0, 1)).rotation_difference(dr).to_matrix().to_4x4()          # the handle's own axis is z
    rod = lambda name, pts, mat: spin(name, pts, mat, 96, M, False)
    rod('neck', [(0.0, -1.0), (2.6, -1.0), (2.4, 3.0), (2.2, 6.0), (3.0, 7.4), (4.6, 8.0), (4.9, 8.6), (4.9, 18.6), (4.6, 19.2), (4.75, 19.6), (4.75, 20.2), (4.4, 20.6)], steel)
    L = 58.0; prof = [(4.4, 20.5)] + [(4.4 + 1.9 * math.sin(math.pi * min(1, u * 1.15) ** 0.9 * 0.62) + (0.0 if u < 0.94 else -(((u - 0.94) / 0.06) ** 2) * 1.2), 20.5 + u * L) for u in np.linspace(0, 1, 60)]
    rod('handle', prof, lac); e = prof[-1]; rod('cap', [(e[0], e[1]), (e[0] + 0.25, e[1] + 0.3), (e[0] + 0.25, e[1] + 2.2), (e[0] - 0.4, e[1] + 3.2), (e[0] * 0.6, e[1] + 4.0), (0.02, e[1] + 4.3)], steel)
    for loc, sz, sy, en, col in (((-190, 210, 260), 120, 260, 6.4e5, (1.0, 0.94, 0.86)), ((260, 40, 170), 40, 300, 1.9e5, (0.80, 0.88, 1.0)), ((-60, -280, 120), 300, 30, 0.9e5, (1, 1, 1))): light('AREA', Vector(loc), Vector((0, 0, 0)), en, col, size=sz, size_y=sy)
    world((0.74, 0.82, 1.0), 0.125); fx, fy = (X0 + X1) / 2 * D, -(Y0 + Y1) / 2 * D; ortho(fx, fy, (X1 - X0) * D, W, HT); s.render.film_transparent = True
    ps = [o for o in s.objects if o.type == 'MESH']; tmp = arg('tmp', '/tmp/aviva-render'); os.makedirs(tmp, exist_ok=True)
    render(tmp + '/glass.png', W, HT, SPP, alpha=True, exposure=arg('ev', 0.0))
    # the shadow alone: the paper is 16 mm below, the lens lets the light through
    g.hide_render = True
    for o in ps: o.visible_camera = o.visible_glossy = o.visible_diffuse = False
    sc = mesh('paper', [(-400, -400, -16), (400, -400, -16), (400, 400, -16), (-400, 400, -16)], [(0, 1, 2, 3)], solidw := (lambda m: m.surface(m.n('ShaderNodeBsdfDiffuse', Color=(0.8, 0.8, 0.8))))(Mat('w'))); sc.is_shadow_catcher = True
    render(tmp + '/shadow.png', W, HT, SPP, alpha=True, view='Standard', look='None')
    A = np.asarray(Image.open(tmp + '/glass.png').convert('RGBA')).astype(np.float32) / 255; Z = np.asarray(Image.open(tmp + '/shadow.png').convert('RGBA')).astype(np.float32)[..., 3] / 255
    yy, xx = np.mgrid[0:HT, 0:W]; px = W / (X1 - X0); r = np.hypot((xx + 0.5) / px + X0, (yy + 0.5) / px + Y0); edge = np.minimum(np.minimum(xx, W - 1 - xx), np.minimum(yy, HT - 1 - yy)) / (0.09 * W); Z = Z * np.clip((r - 0.5) * px, 0, 1) * np.clip(edge, 0, 1) ** 1.5       # not inside the lens (there the page draws the fibres), and gone before the picture ends
    al = A[..., 3] + Z * (1 - A[..., 3]); sh = np.array(srgb('#23262f')) ** (1 / 2.2); rgb = (A[..., :3] * A[..., 3:] + sh * (Z * (1 - A[..., 3]))[..., None]) / np.maximum(al, 1e-4)[..., None]
    Image.fromarray((np.dstack([rgb, al]).clip(0, 1) * 255 + 0.5).astype(np.uint8), 'RGBA').save(out); print('lens', W / (X1 - X0), 'px of', W, 'x', HT)

{'fibres': fibres, 'glass': glass}[S]()
