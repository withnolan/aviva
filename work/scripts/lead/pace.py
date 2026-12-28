"""How fast the page moves: pace.py <dir of pace.mjs> [out.png]. For every tenth of a screen, how much of the picture is new: the share of
cells (a 48 x 23 grid) that changed clearly since the step before. Prints each section's strip, one character a step:
. nothing, 1-9 tenths of the picture, # nearly all of it; and the still stretches and the rushes."""
import sys, os
import numpy as np
from PIL import Image
d = sys.argv[1]; rows = sorted({tuple(l.split()) for l in open(os.path.join(d, 'rows.txt'))}, key=lambda r: float(r[0]))
def grab(f):
    im = Image.open(os.path.join(d, f)).convert('RGB').resize((48, 23), Image.BOX); return np.asarray(im).astype(np.float32)
A = [grab(r[3]) for r in rows]; ch = [0.0]
for a, b in zip(A, A[1:]): ch.append(float((np.abs(a - b).max(axis=2) > 9).mean()))
ch = np.array(ch); sec = [r[1] for r in rows]
for k in dict.fromkeys(sec):
    i = [n for n, s in enumerate(sec) if s == k]; c = ch[i]
    print(f"{k:5s} {float(rows[i[0]][0]):6.1f}  {''.join('.' if v < 0.04 else '#' if v > 0.9 else str(max(1, int(v * 10))) for v in c)}  mean {c.mean():.2f}")
run, worst = 0, []
for n, v in enumerate(ch):
    if v < 0.04: run += 1
    else:
        if run >= 6: worst.append((run, n - run)); 
        run = 0
print('still for (screens, from):', [(r / 10, rows[n][0], rows[n][1] + ':' + rows[n][2]) for r, n in sorted(worst, reverse=True)])
fast = [n for n in range(2, len(ch)) if ch[n] > 0.75]
print('rushes at:', ' '.join(f"{rows[n][1]}:{rows[n][2]}" for n in fast))
