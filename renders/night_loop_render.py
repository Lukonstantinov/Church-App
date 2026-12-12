"""Living picture test render: night camp, 2000x640, 30 s perfect loop.

Every motion is periodic in the loop: twinkles and flicker use whole numbers of
cycles per loop; rising flame/haze motion uses two scrolling noise phases blended
with triangle weights (the flow-map trick), which returns exactly to its start.
"""
import subprocess, sys
import numpy as np
from PIL import Image
from scipy import ndimage as ndi

W, H, FPS, SECONDS = 2000, 640, 30, 30
N = FPS * SECONDS
rng = np.random.default_rng(7)
OUT = sys.argv[1] if len(sys.argv) > 1 else 'night_loop.mp4'
PREVIEW = '--preview' in sys.argv

base = np.asarray(Image.open('base.png').convert('RGB'), np.float32) / 255.0
lum = base @ np.array([0.2126, 0.7152, 0.0722], np.float32)
yy, xx = np.mgrid[0:H, 0:W].astype(np.float32)
TAU = 2 * np.pi


def soft(a, lo, hi):
    t = np.clip((a - lo) / (hi - lo), 0, 1)
    return t * t * (3 - 2 * t)


# ---------- points of light: stars in the sky, lamps in the city ----------
hp = lum - ndi.gaussian_filter(lum, 2.5)
warm = base[..., 0] - base[..., 2]
sky = (yy < 245) & ~((xx < 720) & (yy < 300))          # sky, minus the tree
sky &= warm < 0.12                                      # golden leaves are not stars
stars = sky & (hp > 0.045) & (lum > 0.22)
city = (xx > 940) & (xx < 1560) & (yy > 215) & (yy < 330) & (hp > 0.04) & (lum > 0.35)


def light_points(mask, kmin, kmax, depth):
    """Each blob gets its own rhythm: k whole cycles per loop and a phase."""
    lab, n = ndi.label(ndi.binary_dilation(mask, iterations=2))
    k = rng.integers(kmin, kmax + 1, n + 1).astype(np.float32)
    ph = rng.random(n + 1).astype(np.float32)
    dp = (depth * (0.6 + 0.4 * rng.random(n + 1))).astype(np.float32)
    k[0] = ph[0] = dp[0] = 0
    # The twinkling part of the pixel: the star above its own surroundings.
    detail = np.clip(hp, 0, None) * (lab > 0)
    detail = ndi.gaussian_filter(detail, 0.8)[..., None] * np.ones(3, np.float32)
    rows = np.where(lab.any(1))[0]
    sl = slice(rows.min(), rows.max() + 1) if len(rows) else slice(0, 0)
    return dict(lab=lab[sl], k=k, ph=ph, dp=dp, detail=detail[sl] * 2.2, sl=sl, n=n)


SKY = light_points(stars, 2, 9, 0.9)       # slow, deep twinkles (3-15 s)
CITY = light_points(city, 20, 45, 0.35)    # fast, small shimmer of lamps
print('stars', SKY['n'], 'city lights', CITY['n'], file=sys.stderr)


def twinkle(img, P, t):
    lab = P['lab']
    s = 0.5 + 0.5 * np.sin(TAU * (P['k'][lab] * t + P['ph'][lab]))
    m = (s ** 2 - 0.45) * P['dp'][lab]          # mostly calm, now and then bright
    img[P['sl']] += P['detail'] * m[..., None]


# ---------- fire ----------
FX, FY = 826, 448                                      # heart of the fire
box = (slice(150, 520), slice(640, 1010))              # region that may move
by, bx = yy[box], xx[box]
flame = (soft(warm, 0.25, 0.45) * soft(lum, 0.35, 0.7))
flame *= ((xx > 730) & (xx < 925) & (yy > 300) & (yy < 470))
flame = ndi.gaussian_filter(flame, 3)
flame = np.clip(flame / flame.max() * 1.6, 0, 1)
tips = soft(-(yy - 470), 0, 150)                       # more movement higher up
haze = soft(-(np.hypot((xx - FX) / 120, (yy - 300) / 140)), -1.0, -0.2) * (yy < 360)
warp_amt = np.clip(flame * (0.35 + 0.65 * tips) + 0.25 * haze, 0, 1)[box]


def noise(shape, sigma, seed):
    r = np.random.default_rng(seed).standard_normal(shape).astype(np.float32)
    n = ndi.gaussian_filter(r, sigma, mode='wrap')
    return n / n.std()


NH = 1024
NA = [noise((NH, 512), s, i) for i, s in enumerate((5, 5, 9))]
NB = [noise((NH, 512), s, 10 + i) for i, s in enumerate((5, 5, 9))]
FLOW_CYCLES = 12           # each flow phase lasts 2.5 s
RISE = 300.0               # noise pixels risen per flow phase


def rising(t, which):
    """Upward-moving noise that loops: two phases half a cycle apart, crossfaded."""
    out = 0
    wsum = 0
    for i, field in enumerate((NA[which], NB[which])):
        p = (t * FLOW_CYCLES + 0.5 * i) % 1.0
        w = 1 - abs(2 * p - 1)
        ys = ((by - box[0].start) + RISE * p).astype(np.int32) % NH
        xs = ((bx - box[1].start) * 1.0).astype(np.int32) % 512
        out = out + w * field[ys, xs]
        wsum = wsum + w * w
    return out / np.sqrt(max(wsum, 1e-6))


def flicker(t, ks, amps, seed):
    r = np.random.default_rng(seed)
    return sum(a * np.sin(TAU * (k * t + r.random())) for k, a in zip(ks, amps))


# Firelight on the ground, rocks, blanket and the tree.
d = np.hypot((xx - FX) / 520, (yy - FY) / 260)
lit = np.clip(1 - d, 0, 1) ** 1.5 * soft(warm, 0.02, 0.2) * (yy > 200)
lit += 0.5 * np.clip(1 - np.hypot((xx - 300) / 400, (yy - 80) / 220), 0, 1) * soft(warm, 0.1, 0.3)
lit = ndi.gaussian_filter(lit, 6)[..., None]
flame3 = flame[..., None]

# ---------- sparks ----------
SPARKS = []
for _ in range(46):
    SPARKS.append(dict(
        k=int(rng.integers(9, 20)),            # 1.5-3.3 s life, whole cycles per loop
        ph=rng.random(), x0=FX + rng.normal(0, 28), rise=rng.uniform(160, 300),
        sway=rng.uniform(6, 22), sk=int(rng.integers(1, 3)), sp=rng.random(),
        size=rng.uniform(0.9, 1.8), bright=rng.uniform(0.5, 1.0)))
PATCH = 6
py, px = np.mgrid[-PATCH:PATCH + 1, -PATCH:PATCH + 1].astype(np.float32)
SPARK_RGB = np.array([1.0, 0.62, 0.22], np.float32)


def sparks(img, t):
    for s in SPARKS:
        a = (s['k'] * t + s['ph']) % 1.0
        x = s['x0'] + s['sway'] * np.sin(TAU * (s['sk'] * a + s['sp'])) * a
        y = 405 - s['rise'] * a
        alpha = s['bright'] * soft(np.array(a), 0, 0.08) * (1 - a) ** 1.6
        cx, cy = int(x), int(y)
        if not (PATCH <= cx < W - PATCH and PATCH <= cy < H - PATCH):
            continue
        g = np.exp(-((px - (x - cx)) ** 2 + (py - (y - cy)) ** 2) / (2 * s['size'] ** 2))
        img[cy - PATCH:cy + PATCH + 1, cx - PATCH:cx + PATCH + 1] += \
            (alpha * g)[..., None] * SPARK_RGB


# Fixed dither: stops banding in the dark sky without adding moving noise.
DITHER = (np.random.default_rng(3).random((H, W, 1)).astype(np.float32) - 0.5) / 255.0


def frame(i):
    t = i / N
    img = base.copy()
    # Flames and heat haze: sample the picture slightly displaced by rising noise.
    dx = rising(t, 0) * 5.0 * warp_amt
    dy = (rising(t, 1) * 4.0 + 3.0) * warp_amt
    region = base[box]
    coords = [by - box[0].start + dy, bx - box[1].start + dx]
    warped = np.stack([ndi.map_coordinates(region[..., c], coords, order=1, mode='nearest')
                       for c in range(3)], -1)
    img[box] = warped
    # Flame brightness: tongues of brighter and darker fire rising.
    tongues = rising(t, 2)[..., None]
    f = flicker(t, (43, 67, 97, 139), (0.35, 0.3, 0.2, 0.15), 1)
    img[box] *= 1 + flame3[box] * (0.22 * tongues + 0.12 * f)
    # Firelight flicker on everything near the fire.
    g = flicker(t, (29, 47, 71, 101), (0.4, 0.3, 0.2, 0.1), 2)
    img *= 1 + lit * (0.085 * g)
    twinkle(img, SKY, t)
    twinkle(img, CITY, t)
    sparks(img, t)
    return np.clip(img + DITHER, 0, 1)


def to8(img):
    return (img * 255 + 0.5).astype(np.uint8)


if PREVIEW:
    for i in (0, 225, 450, 675):
        Image.fromarray(to8(frame(i))).save(f'frame_{i:03d}.png')
    # Seam check: the step from the last frame back to the first vs a normal step.
    a, b, c = (to8(frame(i)).astype(np.int16) for i in (N - 1, 0, 1))
    print('seam step', np.abs(b - a).mean(), 'normal step', np.abs(c - b).mean())
    sys.exit()

ff = subprocess.Popen([
    'ffmpeg', '-y', '-loglevel', 'error', '-f', 'rawvideo', '-pix_fmt', 'rgb24',
    '-s', f'{W}x{H}', '-r', str(FPS), '-i', '-',
    '-vf', 'scale=out_color_matrix=bt709:out_range=tv,format=yuv420p',
    '-c:v', 'libx264', '-preset', 'slow', '-crf', '11', '-tune', 'grain',
    '-profile:v', 'high', '-level', '4.1', '-g', str(FPS * 5), '-x264-params', 'ipratio=1.1:pbratio=1.05:aq-mode=3', '-maxrate', '40M', '-bufsize', '60M',
    '-colorspace', 'bt709', '-color_primaries', 'bt709', '-color_trc', 'bt709',
    '-movflags', '+faststart', OUT], stdin=subprocess.PIPE)
for i in range(N):
    ff.stdin.write(to8(frame(i)).tobytes())
    if i % 100 == 0:
        print('frame', i, file=sys.stderr)
ff.stdin.close()
ff.wait()
