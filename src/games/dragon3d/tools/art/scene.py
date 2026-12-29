"""The painted scenery + a depth map for its 3D relief.
Reads art/atlas/background.jpg: one tall scene (9:20) as two panels side by side, the lower third of the
left panel = the upper third of the right one → public/games/dragon3d/art/{scene.jpg,depth.png}.
Run by `npm run dragon3d:art` (pip: opencv-python-headless numpy)."""
from pathlib import Path
import cv2, numpy as np

ROOT = Path(__file__).resolve().parents[5]
OUT = ROOT / 'public/games/dragon3d/art'
W, H = 1080, 2400  # 2 px per game px
SEAM = 60  # px over which the panels melt into each other

sheet = cv2.imread(str(ROOT / 'src/games/dragon3d/art/atlas/background.jpg'))
half = sheet.shape[1] // 2
panel = round(W * sheet.shape[0] / half)
crop = 3  # the panels bleed into each other at the cut
left, right = (cv2.resize(p, (W, panel), interpolation=cv2.INTER_CUBIC) for p in (sheet[:, :half - crop], sheet[:, half + crop:]))

# where the right panel continues the left one: the painter is a few px off
grey = lambda p: cv2.GaussianBlur(cv2.cvtColor(p, cv2.COLOR_BGR2GRAY), (0, 0), 2)
a, b = grey(left), grey(right)
piece = b[60:360, 80:W - 80]
_, score, _, (x, y) = cv2.minMaxLoc(cv2.matchTemplate(a[panel // 2:], piece, cv2.TM_CCOEFF_NORMED))
dx, dy = x - 80, y + panel // 2 - 60
print(f'panels: overlap from {dy} px, {dx} px aside, match {score:.3f}')
right = cv2.warpAffine(right, np.float32([[1, 0, dx], [0, 1, 0]]), (W, panel), borderMode=cv2.BORDER_REFLECT)

total = dy + panel
scene = np.zeros((total, W, 3), np.float32)
scene[:panel] = left
scene[dy + SEAM * 2:] = right[SEAM * 2:]
# the seam takes the row where both are most alike
diff = np.abs(left[dy:].astype(np.float32) - right[:panel - dy]).mean((1, 2))
cost = np.convolve(diff, np.ones(SEAM) / SEAM, 'valid')
at = int(np.argmin(cost[20:-20])) + 20
k = np.clip((np.arange(total) - dy - at) / SEAM, 0, 1)[:, None, None]
low = np.zeros_like(scene)
low[dy:] = right
top = np.zeros_like(scene)
top[:panel] = left
scene = top * (1 - k) + low * k
print(f'seam at {dy + at} px, difference there {cost[at]:.1f}')
scene = cv2.resize(np.clip(scene, 0, 255).astype(np.uint8), (W, H), interpolation=cv2.INTER_AREA)
cv2.imwrite(str(OUT / 'scene.jpg'), scene, [cv2.IMWRITE_JPEG_QUALITY, 86])

# depth: 8 bit, value = NEAR / distance (config.json scene3d.scenery.near = the nearest ground)
NEAR = 30.
rows = [0, 0.235, 0.27, 0.33, 0.40, 0.46, 0.60, 0.70, 0.83, 0.90, 1]
away = [330, 330, 230, 170, 120, 105, 80, 62, 44, 36, NEAR]
d = np.repeat(np.interp(np.arange(H) / H, rows, away)[:, None], W, 1)
# the castle on its rock stands in front of moon and mountains (outline in shares of the picture)
rock = np.array([[.655, .262], [.68, .23], [.70, .20], [.72, .205], [.738, .178], [.755, .178], [.775, .150], [.795, .178], [.825, .190], [.84, .21], [.86, .22], [.885, .245], [.935, .283], [.80, .315], [.70, .313], [.55, .31]])
mask = np.zeros((H, W), np.uint8)
cv2.fillPoly(mask, [np.int32(rock * [W, H])], 1)
d[cv2.dilate(mask, np.ones((9, 9))) > 0] = 118
v = cv2.GaussianBlur((NEAR / d * 255).astype(np.float32), (0, 0), 6)
cv2.imwrite(str(OUT / 'depth.png'), cv2.resize(v, (W // 4, H // 4), interpolation=cv2.INTER_AREA).round().astype(np.uint8))
