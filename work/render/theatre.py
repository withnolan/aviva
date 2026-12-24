"""s08 and s09, the theatre: a velvet curtain and old boards, seen from low in front. theatre.py <out.png> [--light=dim|lit] [--w= --spp=]
Real scale, three.js axes (V() turns them), the eye 0.36 m above the boards looking level at the curtain, 3.3 m away (choreo.js s09).
dim: the house before the show, a little blue and the footlights' glow | lit: a warm light from above on everything; the page shows it only
where its follow spot points (docs/js/theatre.js)."""
import sys, os; sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from common import *
import numpy as np
out = sys.argv[1]; W = arg('w', 1000); SPP = arg('spp', 32); LIT = arg('light', 'dim') == 'lit'; s = reset(); rnd = np.random.default_rng(3); ZC = -3.3

# the curtain: gathered velvet, folds that wander, a hem that rests on the boards
m = Mat('velvet'); co = m.n('ShaderNodeTexCoord'); n = m.n('ShaderNodeTexNoise', Vector=(co, 'Object'), Scale=900.0, Detail=3.0); c = m.n('ShaderNodeTexNoise', Vector=(m.n('ShaderNodeMapping', Vector=(co, 'Object'), Scale=(14, 14, 1.2)), 0), Scale=1.0, Detail=5.0, Roughness=0.6)
velvet = m.surface(m.n('ShaderNodeBsdfPrincipled', Base__Color=(m.ramp((c, 0), [(0.3, srgb('#17155c')), (0.72, srgb('#241f86'))]), 0), Roughness=0.92, Sheen__Weight=0.6, Sheen__Roughness=0.5, Sheen__Tint=(0.26, 0.30, 1.0, 1.0), Normal=(m.n('ShaderNodeBump', Strength=0.35, Distance=0.0012, Height=(n, 0)), 0)))
ph = rnd.uniform(0, 6.28, 8)
def cloth(u, v):
    x = (u - 0.5) * 6.4; d = 1 - v; y = v * 3.0; w = x + 0.035 * math.sin(1.3 * y + ph[0] + 0.8 * x) + 0.012 * math.sin(3.1 * y + 2.2 * x + ph[1])
    f = math.sin(w * 2 * math.pi / 0.172 + 0.9 * math.sin(0.9 * w + ph[2])); a = 0.050 * (0.62 + 0.38 * d) * (0.75 + 0.25 * math.sin(1.7 * w + ph[3]))
    z = a * math.copysign(abs(f) ** 0.72, f) + 0.016 * math.sin(w * 2 * math.pi / 0.061 + ph[4] + 0.6 * math.sin(2 * y)) * (0.4 + 0.6 * d); brk = max(0.0, 0.05 - y) * 1.1
    return V(x, max(0.004, y), ZC + z + brk * (0.6 + 0.4 * f))
grid(cloth, 1500, 90, 'curtain', velvet)
# the boards: narrow, dark, waxed, not quite level with each other
b = Mat('boards'); co = b.n('ShaderNodeTexCoord'); oi = b.n('ShaderNodeObjectInfo'); g = b.n('ShaderNodeTexNoise', Vector=(b.n('ShaderNodeMapping', Vector=(co, 'Object'), Scale=(60, 2.2, 60)), 0), Scale=1.0, Detail=9.0, Roughness=0.68, Distortion=0.6); sc = b.n('ShaderNodeTexNoise', Vector=(co, 'Object'), Scale=7.0, Detail=6.0)
tone = b.n('ShaderNodeMix', {'data_type': 'RGBA', 'blend_type': 'MULTIPLY'}); tone.inputs[0].default_value = 1; b.t.links.new(b.ramp((g, 0), [(0.28, srgb('#3a2414')), (0.72, srgb('#7d5636'))]).outputs[0], tone.inputs[6]); b.t.links.new(b.ramp((oi, 'Random'), [(0.0, (0.62,) * 3), (1.0, (1.0,) * 3)]).outputs[0], tone.inputs[7])
wood = b.surface(b.n('ShaderNodeBsdfPrincipled', Base__Color=(tone, 2), Roughness=(b.n('ShaderNodeMapRange', Value=(sc, 0), _1=0.3, _2=0.7, _3=0.20, _4=0.42), 0), Coat__Weight=0.25, Coat__Roughness=0.25, Normal=(b.n('ShaderNodeBump', Strength=0.25, Distance=0.0012, Height=(g, 0)), 0)))
for i in range(-34, 35):
    z = 0.4
    while z > -3.9: L = rnd.uniform(0.9, 2.4); o = box('board', (0.0945, L - 0.0016, 0.02), V(i * 0.096, -0.01 + rnd.normal(0, 0.0004), z - L / 2), wood, 0.0012, (rnd.normal(0, 0.0004), 0, 0), segs=2); z -= L
back = Mat('dark'); wall_ = mesh('back', [V(-9, -1, -4.0), V(9, -1, -4.0), V(9, 6, -4.0), V(-9, 6, -4.0)], [(0, 1, 2, 3)], back.surface(back.n('ShaderNodeBsdfDiffuse', Color=(0.002, 0.002, 0.006))))

def soft(loc, tgt, w, h, e, col): o = light('AREA', V(*loc), V(*tgt), e, col, size=w, size_y=h); o.visible_camera = o.visible_glossy = False; return o
if LIT: soft((0.0, 3.6, -1.4), (0.0, 0.0, -2.6), 4.6, 0.5, 260, (1.0, 0.86, 0.66)); soft((0.0, 2.6, 0.6), (0, 0.8, ZC), 4.0, 0.4, 60, (1.0, 0.88, 0.70)); world((0.3, 0.35, 1.0), 0.01)
else:
    world((0.16, 0.18, 0.95), 0.30); soft((0.0, 3.4, -2.4), (0.0, 0.3, ZC), 5.0, 0.3, 75, (0.32, 0.36, 1.0))
    for x in np.linspace(-2.6, 2.6, 14): soft((x, 0.03, ZC + 0.34), (x, 0.9, ZC), 0.09, 0.03, 6.0, (1.0, 0.62, 0.32))
X, B, T = 0.62, -0.29, 0.29; hh = T - B; H = round(W * hh / (2 * X)); eye = V(0, 0.36, 0)
camera(eye, eye + V(0, 0, -1), 2 * math.degrees(math.atan(hh / 2)), 2 * X / hh, dof=2.2, fstop=arg('f', 2.2))
render(out, W, H, SPP, exposure=arg('ev', 0.0)); print('size', W, H)
