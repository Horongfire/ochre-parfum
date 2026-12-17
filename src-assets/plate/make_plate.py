"""Clean plate for the Sirocco dissolve: the last sirocco-world frame with the
bottle painted out, for the wide frame and the tall slice. The hole is filled
with the storm beside the bottle (a shifted copy) blended in the gradient
domain (seamlessClone) so the seams and colour match. The tall slice takes the
wide plate's fill, scaled up.
Bottle in full-frame (1920x1080) pixels: cap, collar, a round body."""
import sys, cv2, numpy as np
from pathlib import Path
R = Path(sys.argv[1])

def mask(h, w, s, ox):
    m = np.zeros((h, w), np.uint8)
    S = lambda v: int(round(v * s))
    cv2.rectangle(m, (S(560) - ox, S(334)), (S(712) - ox, S(494)), 255, -1)
    cv2.rectangle(m, (S(572) - ox, S(484)), (S(703) - ox, S(508)), 255, -1)
    body = np.zeros_like(m)
    cv2.ellipse(body, (S(634) - ox, S(690)), (S(219), S(209)), 0, 0, 360, 255, -1)
    body[S(902):, :] = 0
    m |= body
    return cv2.dilate(m, np.ones((23, 23), np.uint8))

def clone(dst, src, m):
    ys, xs = np.nonzero(m)
    c = (int((xs.min() + xs.max() + 1) / 2), int((ys.min() + ys.max() + 1) / 2))
    return cv2.seamlessClone(src, dst, m, c, cv2.NORMAL_CLONE)

wide = cv2.imread(str(R / 'assets/seq/sirocco-world/061.webp'))
m = mask(*wide.shape[:2], 1.0, 0)
plate = wide
# upper body and cap from the storm to the right, the foot from the sand to the left
for y0, y1, shift in ((0, 800, 440), (780, 2000, -440)):
    part = m.copy(); part[:y0] = 0; part[y1:] = 0
    plate = clone(plate, np.roll(plate, -shift, axis=1), part)

tall = cv2.imread(str(R / 'assets/seq-tall/sirocco-world/061.webp'))
k, ox = 1440 / 1080, int(round(0.105 * 2560))
big = cv2.resize(plate, (2560, 1440), interpolation=cv2.INTER_CUBIC)[:, ox:ox + tall.shape[1]]
tplate = clone(tall, big, mask(*tall.shape[:2], k, ox))

for kind, out in (('seq', plate), ('seq-tall', tplate)):
    d = R / 'assets' / kind / 'sirocco-gone'
    d.mkdir(parents=True, exist_ok=True)
    cv2.imwrite(str(d / '001.webp'), out, [cv2.IMWRITE_WEBP_QUALITY, 82])
    cv2.imwrite(str(R / 'src-assets' / 'plate' / f'{kind}-plate.jpg'), out)
    print(kind, out.shape)
