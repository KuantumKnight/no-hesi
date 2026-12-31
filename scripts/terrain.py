"""Sculpt the Meridian Coast terrain around the road network.

node scripts/map-paths.mjs && python scripts/terrain.py
Writes public/map/height.bin (uint16, gzip), ground.webp (snow, forest, rock),
light.webp (sky visibility, day sun, sunset sun) and extra.webp (urban ground,
moisture, beach).
"""
import gzip, json, sys, time
from pathlib import Path
import numpy as np
from PIL import Image
from scipy import ndimage as nd
from scipy.spatial import cKDTree

N, CELL = 2048, 7.0
EAST, NORTH = 200.0, 600.0            # centre of the grid, metres
LOW, HIGH = -60.0, 1500.0             # range stored in 16 bits
t0 = time.time()
say = lambda *a: print(f'{time.time()-t0:5.0f}s', *a, flush=True)
# Column i runs west to east, row j south to north.
e = EAST + (np.arange(N) - N/2 + .5) * CELL
n = NORTH + (np.arange(N) - N/2 + .5) * CELL
E, Nn = np.meshgrid(e, n)
rng = np.random.default_rng(33)
smooth = lambda t: (lambda x: x*x*(3-2*x))(np.clip(t, 0, 1))

def noise(scale, seed, octaves=5, ridged=False, gain=.5):
    """Gradient-free value noise from filtered random lattices."""
    out, amp, total = np.zeros((N, N), np.float32), 1., 0.
    weight = 1.
    for o in range(octaves):
        size = scale / 2**o
        cells = max(4, int(N*CELL/size) + 3)
        r = np.random.default_rng(seed*97 + o).standard_normal((cells, cells)).astype(np.float32)
        step = CELL/size
        offset = r[0, 0] % 1
        coords = np.arange(N)*step + offset
        layer = nd.map_coordinates(r, np.meshgrid(coords, coords, indexing='ij'), order=3, mode='wrap')
        layer = np.tanh(layer*.8)
        if ridged:
            layer = (1 - np.abs(layer)*1.35)
            layer = np.clip(layer, 0, 1)**2 * weight
            weight = np.clip(layer*2.2, 0, 1)
            layer = layer*2 - .7
        out += amp*layer; total += amp; amp *= gain
    return out/total

def inside(points):
    """Signed distance in metres, positive inside the polygon (km)."""
    from PIL import ImageDraw
    img = Image.new('1', (N, N))
    ImageDraw.Draw(img).polygon([((x*1000-EAST)/CELL + N/2, (y*1000-NORTH)/CELL + N/2) for x, y in points], fill=1)
    m = np.asarray(img)
    return (nd.distance_transform_edt(m) - nd.distance_transform_edt(~m)).astype(np.float32)*CELL

mainland = [(-7.6,8.4),(-6.5,7.2),(-6.25,5.4),(-5.95,4.2),(-5.75,3.2),(-5.95,2.3),(-5.7,1.4),(-5.2,.75),(-4.95,.1),(-4.75,-.32),
  (-4.05,-.36),(-3.4,-.05),(-2.7,.12),(-1.9,-.02),(-1.2,.22),(-.55,.5),(.1,1.05),(.8,1.3),(1.1,1.0),(.55,.55),(.1,.1),(-.25,-.5),(-.38,-1.15),
  (-.2,-1.62),(.35,-1.86),(1.2,-1.92),(3.9,-1.92),(5.0,-1.6),(6.2,-1.45),(8.6,-1.5),(8.6,8.4)]
island = [(-4.62,-1.52),(-4.0,-1.55),(-3.75,-2.2),(-3.15,-2.75),(-2.35,-2.62),(-1.65,-2.3),(-1.05,-2.3),(-.86,-2.7),(-1.1,-3.3),
  (-1.45,-3.95),(-1.95,-4.6),(-2.7,-5.0),(-3.6,-5.08),(-4.55,-4.8),(-5.15,-4.2),(-5.25,-3.4),(-5.1,-2.5)]
port = smooth((E-150)/250) * smooth((-1050-Nn)/120)
warp = (noise(900, 5, 6, gain=.6)*330 + noise(210, 6, 4)*70)*(1-port)
# Keep the bridge landings where the bridges expect them.
for x, y in [(-4320,-300),(-4280,-1660),(-1130,-2480),(-150,-1480)]:
    warp *= 1-.85*np.exp(-(np.hypot(E-x, Nn-y)/330)**2)
coast = np.maximum(inside(mainland), inside(island)) + warp
for x, y, r in [(-5.75,-1.9,90),(-5.55,-4.7,120),(-6.2,1.0,80),(-.55,-3.5,70),(-1.1,-4.75,110),(-6.45,3.4,95),(-2.6,-1.35,60)]:
    coast = np.maximum(coast, r - np.hypot(E-x*1000, Nn-y*1000) + warp*.4)
say('coast')

# River: a fjord cut from the mountains to the bay.
river = np.array([(.45,1.15),(1.0,1.42),(1.55,1.75),(2.0,2.25),(2.36,2.72),(2.62,3.2),(2.8,3.52)])*1000
dense = np.concatenate([np.linspace(a, b, 60) for a, b in zip(river, river[1:])])
dense = nd.gaussian_filter1d(dense, 28, axis=0, mode='nearest')
rd, ri = cKDTree(dense).query(np.stack([E+noise(420,8,3)*45, Nn+noise(420,9,3)*45], -1).reshape(-1, 2), distance_upper_bound=1500)
rd = np.where(np.isfinite(rd), rd, 1500).reshape(N, N).astype(np.float32)
along = np.where(ri < len(dense), ri, 0).reshape(N, N)/len(dense)

# Mountains.
peaks = [(.35,6.45,1330,1500),(-1.55,6.35,1010,1050),(-2.95,6.35,980,1150),(-4.35,5.75,690,900),(2.65,5.95,1160,1250),
  (4.05,5.55,1010,1000),(5.75,4.7,820,1150),(6.6,2.9,430,900),(-.45,3.45,360,520),(-1.95,3.95,470,620),(1.35,3.95,420,560),
  (3.9,3.45,250,330),(-2.4,1.55,270,800),(-3.6,2.35,240,650),(-.9,1.45,170,600)]
relief = np.zeros((N, N), np.float32)
we, wn = E + noise(1500,21,4)*420, Nn + noise(1500,22,4)*420
for x, y, h, r in peaks:
    d = np.hypot(we-x*1000, wn-y*1000)/r
    relief = np.maximum(relief, h*np.exp(-d**1.45*1.15)) + .12*h*np.exp(-(d*1.5)**2)
def bend(field, seed, reach, scale):
    '''Fold a noise field with another, which breaks up closed contours.'''
    a, b = noise(scale, seed, 4)*reach/CELL, noise(scale, seed+1, 4)*reach/CELL
    jj, ii = np.mgrid[0:N, 0:N].astype(np.float32)
    return nd.map_coordinates(field, [jj+a, ii+b], order=1, mode='reflect')
# Spurs run down from every peak, folded so none of them is straight.
spurs = np.zeros((N, N), np.float32)
for k, (x, y, h, r_) in enumerate(peaks):
    ang = np.arctan2(Nn-y*1000, E-x*1000); d = np.hypot(E-x*1000, Nn-y*1000)
    count = 5 + k % 3
    ray = 1-np.abs(np.sin(ang*count/2 + k*1.7 + 1.1*np.log1p(d/260)))
    spurs = np.maximum(spurs, ray**1.6*np.exp(-(d/(r_*1.25))**2)*smooth(d/140))
ridges = .62*bend(noise(760, 31, 7, ridged=True, gain=.56), 61, 900, 1100) + .75*bend(spurs, 71, 520, 800) - .12
fine = noise(260, 32, 5)
land = 5 + 34*smooth(coast/420) + 9*noise(900, 41, 4)*smooth(coast/300)
wild = smooth(relief/260)
height = land + relief*(.80 + .42*ridges) + wild*fine*16
summit = np.hypot(E+3300, (Nn+3350)*1.15)
height += 105*np.exp(-(summit/980)**2)*(1+.35*ridges)        # Rocha's hill
say('relief')

# Broadly match the roads before cutting, so earthworks stay believable.
paths = json.loads(Path('artifacts/paths.json').read_text())
def lookup(name, reach):
    p = np.array(paths[name], np.float32)                     # e n y kind centre
    d, i = cKDTree(p[:, :2]).query(np.stack([E, Nn], -1).reshape(-1, 2), distance_upper_bound=reach, workers=-1)
    ok = np.isfinite(d)
    i = np.where(ok, i, 0)
    return np.where(ok, d, reach).reshape(N, N).astype(np.float32), p[i, 2].reshape(N, N), p[i, 3].reshape(N, N)
roads = {k: lookup(k, 1400) for k in paths}
for d, y, kind in roads.values():
    pull = np.exp(-(d/330)**2) * (coast > 0)
    pull *= np.where(kind == 1, 0, np.where(kind == 2, 0, .8))
    height += (y - 3 - nd.gaussian_filter(height, 9))*pull
height = np.maximum(height, 0)
# A ridge over the tunnel.
d, y, kind = roads['loop']
over = np.where(kind == 2, np.exp(-(d/260)**2), 0)
over = nd.gaussian_filter(over, 10)
height += over*np.maximum(0, y + 78 + 22*ridges - height)

# Hydraulic erosion on a half-size grid, thousands of drops at a time.
def erode(h, rounds, drops, steps=46):
    h = h.astype(np.float64); m = h.shape[0]; cell = CELL*N/m
    for r in range(rounds):
        x = rng.uniform(2, m-3, drops); y = rng.uniform(2, m-3, drops)
        dx = np.zeros(drops); dy = np.zeros(drops); sed = np.zeros(drops); vel = np.ones(drops); water = np.ones(drops)
        change = np.zeros_like(h)
        for s in range(steps):
            i, j = x.astype(int), y.astype(int); u, v = x-i, y-j
            a, b, c, dd = h[j, i], h[j, i+1], h[j+1, i], h[j+1, i+1]
            gx = (b-a)*(1-v)+(dd-c)*v; gy = (c-a)*(1-u)+(dd-b)*u
            here = a*(1-u)*(1-v)+b*u*(1-v)+c*(1-u)*v+dd*u*v
            dx = dx*.25-gx*.75; dy = dy*.25-gy*.75
            ln = np.hypot(dx, dy)+1e-9; dx /= ln; dy /= ln
            nx, ny = np.clip(x+dx, 2, m-3), np.clip(y+dy, 2, m-3)
            i2, j2 = nx.astype(int), ny.astype(int); u2, v2 = nx-i2, ny-j2
            there = h[j2, i2]*(1-u2)*(1-v2)+h[j2, i2+1]*u2*(1-v2)+h[j2+1, i2]*(1-u2)*v2+h[j2+1, i2+1]*u2*v2
            drop = here-there
            cap = np.maximum(drop, .02*cell)*vel*water*1.5
            take = np.where(drop < 0, -np.minimum(-drop, sed), np.where(sed > cap, -(sed-cap)*.25, np.minimum((cap-sed)*.22, np.maximum(drop, 0)*.6)))
            for jj, ii, ww in ((j, i, (1-u)*(1-v)), (j, i+1, u*(1-v)), (j+1, i, (1-u)*v), (j+1, i+1, u*v)):
                np.add.at(change, (jj, ii), -take*ww)
            sed += take; vel = np.sqrt(np.clip(vel*vel+drop*.06, .05, 9)); water *= .975; x, y = nx, ny
        h += np.clip(nd.gaussian_filter(change, .7), -9, 5)
    return h
half = nd.zoom(height, .5, order=1)
carved = erode(half, 20, 70000)
height += nd.zoom(carved-half, 2, order=1).astype(np.float32)*np.clip(wild*1.3, 0, 1)
# Loose rock slumps until no face is steeper than the cliffs can hold.
hold = CELL*(1.18+.5*np.clip(noise(480, 88, 4)+.35, 0, 1))
for k in range(70):
    lowest = np.minimum.reduce([np.roll(height, 1, 0), np.roll(height, -1, 0), np.roll(height, 1, 1), np.roll(height, -1, 1)])
    height -= np.maximum(0, height-lowest-hold)*.5
height = height*(1-.6*wild)+nd.gaussian_filter(height, .8)*.6*wild
say('erosion')

# Sculpt asymmetric road cuts after erosion. The broad road levelling above
# otherwise flattens both the inland spur and the drop towards the water.
def coastal_cut(start, stop, side, lift, drop):
    loop = np.asarray(paths['loop'], dtype=np.float32)
    stations = (np.arange(start, stop, 6)//6) % len(loop)
    line = loop[stations, :2]
    tangent = np.gradient(line, axis=0)
    # Work only inside the corridor, and taper to zero before the end caps.
    lo, hi = line.min(axis=0)-580, line.max(axis=0)+580
    region = np.s_[np.searchsorted(n,lo[1]):np.searchsorted(n,hi[1]),
                   np.searchsorted(e,lo[0]):np.searchsorted(e,hi[0])]
    coords = np.stack([E[region], Nn[region]], -1)
    dist, k = cKDTree(line).query(coords)
    offset = coords-line[k]
    inland = side*(offset[...,0]*tangent[k,1]-offset[...,1]*tangent[k,0]) > 0
    along = k*6
    fade = smooth(np.minimum(along, len(line)*6-along)/300)*smooth((570-dist)/280)
    fade *= smooth((coast[region]-12)/80)
    # Keep the original grading at other roads and the tunnel mouth.
    for key, (other, _, _) in roads.items():
        if key != 'loop':
            fade *= smooth((other[region]-38)/145)
    crag = ridges[region]
    seam = fine[region]
    shoulder = np.maximum(0, dist-25)
    spur = np.clip(.69+.24*np.sin(along/148)+.15*np.sin(along/61)+crag*.55, .05, 1.35)
    # Inclined ledges alternate with near-vertical joints in the blasted face.
    # Offset the lip of each bench so the silhouette breaks at different
    # heights, with wide shelves where soil and conifers can accumulate.
    fault = 5*np.sin(along/23+seam*4)+9*seam+4*np.sin(along/57)
    run = shoulder+fault*smooth(shoulder/20)
    lower = (22+9*seam)*smooth((run-1)/14)
    middle = (33+11*seam)*smooth((run-30+fault*.45)/18)
    upper = (42+18*seam)*smooth((run-66-fault)/25)
    bench = lower+middle+upper+np.maximum(0,run-104)*.68
    bench += smooth(shoulder/23)*(6*crag+9*seam)
    ridge = np.minimum(bench, lift*spur*(.7+.3*smooth(shoulder/140)))
    fall = np.minimum(shoulder*(.68+.26*seam),drop*(.86+.12*np.sin(along/130)))
    old = height[region]
    target = np.where(inland, old+ridge, np.maximum(2.,old-fall))
    old += (target-old)*fade*smooth(shoulder/12)

# Loop samples are six metres apart. Negative indices wrap the start line.
coastal_cut(-870, 3480, -1, 164, 46)
coastal_cut(22260, 25620, 1, 185, 52)
say('coastal cuts')

# Coast: cliffs where the ground is high, beaches where it is low.
low = smooth((58-nd.gaussian_filter(height, 14))/40)
shore = np.where(coast > 0, 1, 0)
rise = np.maximum(0, coast)
bluff = np.minimum(height, 1.5 + rise*(.16*low + 1.55*(1-low)) + (1-low)*fine*9*smooth(rise/30))
sea = -2 + np.minimum(coast, 0)*(.05*low+.17*(1-low)); sea = np.maximum(sea, -48)
height = np.where(coast > 0, np.maximum(bluff, .4), sea)

# City and port ground.
town = smooth((E-120)/420)*smooth((5150-E)/500)*smooth((1750-Nn+.12*(E-2500))/500)*(coast > -30)*smooth((rd-150)/160)
quay = smooth((E-250)/120)*smooth((-1230-Nn)/60)*(coast > 0)
factory = smooth((E-4300)/400)*smooth((2300-Nn)/500)*smooth((Nn+1700)/300)*(coast > 20)
height = height*(1-town) + town*(19.5+1.1*fine)
height = height*(1-factory*.93) + factory*.93*(21+.012*(Nn+500)+.6*fine)
height = np.where(quay > 0, height*(1-quay)+quay*4.2, height)
bay = smooth((95+25*along-rd)/70)
gorge = smooth((210-rd)/150)
floor = np.where(along < .93, -7, -7+(along-.93)/.07*150)
height = np.where(rd < 420, np.minimum(height, floor + np.maximum(0, rd-60-20*along)*(1.05+.35*fine)), height)

# Earthworks. Kinds: 0 ground, 1 bridge, 2 tunnel, 3 sunken city street, 4 viaduct.
def grade(h, d, y, kind, halfwidth, lower):
    # The city trench has built walls, so clear the ground well behind them.
    out = np.maximum(0, d-halfwidth-np.where(kind == 3, 9, 0))
    steep = np.where(kind == 3, 14., 1.75)
    top = y-.75 + out*steep + np.minimum(out*.3, 7)*(kind != 3)*np.abs(fine)
    fill = y-.75 - np.maximum(0, out-3)/1.7
    if lower:
        gap = fill-h
        raise_ = np.where((kind == 0) | (kind == 3), 1-smooth((gap-13)/8), 0)*(d < halfwidth+45)
        h = h + np.maximum(0, gap)*raise_
    cap = np.where((kind == 2), 1e9, np.where((kind == 1) | (kind == 4), y-5.5+out*2.2, top))
    return np.minimum(h, cap)
for lower in (True, False):
    for name, (d, y, kind) in roads.items():
        height = grade(height, d, y, kind, 19.5 if name == 'loop' else 13.5, lower)
say('earthworks')

# Surface classes.
gy, gx = np.gradient(height, CELL)
slope = np.hypot(gx, gy)
soft = nd.gaussian_filter(height, 2)
curve = nd.gaussian_filter(height, 6)-height
patch = noise(190, 51, 4); broad = noise(900, 52, 4)
snow = smooth((soft+46*patch+60*broad-172)/105)*smooth((1.28+.35*patch-slope)/.45)
snow = np.clip(snow+smooth((soft-240)/80)*smooth(curve/4)*.5, 0, 1)*(slope < 1.9)
rock = np.clip(smooth((slope-.62-.18*patch)/.38)+smooth((soft-560)/260)*.55, 0, 1)
near = np.minimum.reduce([r[0]-(19.5 if k == 'loop' else 11) for k, r in roads.items()])
urban = np.clip(np.maximum.reduce([town, factory, quay*1.2]), 0, 1)
# A continuous coastal forest broken by small wind-exposed clearings. Trees
# reach the foot of the cut and the upper shore, but never the paved bench.
forest = smooth((1.27-slope)/.52)*smooth((715+85*broad-soft)/185)*smooth((height-3.5)/5)*(1-urban)
forest *= (.24+.76*smooth((broad*.44+patch*.46+.64)/.48))*smooth((near-5)/8)
opening = smooth((490-coast)/175)*smooth((-patch-.29)/.25)
forest *= 1-.82*opening
# Lower the canopy around the town, retaining wooded gaps between the blocks.
forest *= 1-.58*smooth((E+1500)/300)*smooth((1900-E)/300)*smooth((Nn-2000)/150)*smooth((2690-Nn)/40)*smooth((210-near)/90)
bayside = smooth((E+3350)/250)*smooth((-900-E)/250)*smooth((Nn-120)/120)*smooth((1050-Nn)/250)*(slope < .4)
forest *= 1-.72*bayside
beach = smooth((5.5-height)/3)*(coast > -60)*(slope < .5)

def shade(azimuth, altitude):
    """Soft terrain shadow by marching towards the sun (radians, from +east)."""
    s = height[::2, ::2]; m = s.shape[0]; lit = np.full(s.shape, 9., np.float32)
    dx, dy = np.cos(azimuth), np.sin(azimuth); step = CELL*2
    jj, ii = np.mgrid[0:m, 0:m].astype(np.float32)
    k = 1.5
    while k*step < 5200:
        z = nd.map_coordinates(s, [jj+dy*k, ii+dx*k], order=1, mode='nearest')
        lit = np.minimum(lit, (s+1.5+k*step*np.tan(altitude)-z)/(k*step)*26)
        k *= 1.13 if k > 9 else 1; k += 1 if k <= 9 else 0
    return np.clip(nd.zoom(np.clip(lit, -.2, 1), 2, order=1), 0, 1)
sun = json.loads(Path('artifacts/suns.json').read_text())
day, dusk = (shade(np.arctan2(v[1], v[0]), np.arcsin(v[2])) for v in (sun['day'], sun['sunset']))
sky = np.ones((N//2, N//2), np.float32)*0
for a in np.linspace(0, 2*np.pi, 12, endpoint=False):
    s = height[::2, ::2]; jj, ii = np.mgrid[0:N//2, 0:N//2].astype(np.float32); horizon = np.zeros_like(sky)
    for k in (1.5, 3, 6, 12, 25, 60):
        z = nd.map_coordinates(s, [jj+np.sin(a)*k, ii+np.cos(a)*k], order=1, mode='nearest')
        horizon = np.maximum(horizon, (z-s)/(k*CELL*2))
    sky += 1-horizon/np.sqrt(1+horizon**2)
sky = nd.zoom(sky/12, 2, order=1)
wet = np.clip(beach*.7+smooth((130-rd)/60)*.6, 0, 1)
say('light')

# A seven-metre terrain triangle can cross a banked shoulder even when
# the centreline is clear. Trim only the cells touching those shoulders.
east, north, deck = np.array(json.loads(Path('artifacts/edges.json').read_text())).T
col, row = (east-EAST)/CELL+N/2-.5, (north-NORTH)/CELL+N/2-.5
i, j = np.floor(col).astype(int), np.floor(row).astype(int)
u, v = col-i, row-j
a, b, c, d = height[j,i], height[j,i+1], height[j+1,i], height[j+1,i+1]
surface = a+(b-a)*u+(c-a)*v+np.maximum(0,u+v-1)*(a+d-b-c)
trim = surface > deck-.28
for di, dj in ((0,0), (1,0), (0,1), (1,1)):
    np.minimum.at(height, (j[trim]+dj, i[trim]+di), deck[trim]-.45)

out = Path('public/map'); out.mkdir(parents=True, exist_ok=True)
stored = np.clip((height-LOW)/(HIGH-LOW)*65535, 0, 65535).astype('<u2')
# Row-to-row deltas split into byte planes compress far better than raw samples.
delta = np.diff(stored.astype(np.int32), axis=1, prepend=0).astype(np.int32) & 65535
planes = np.concatenate([(delta & 255).astype(np.uint8).ravel(), (delta >> 8).astype(np.uint8).ravel()])
(out/'height.bin').write_bytes(gzip.compress(planes.tobytes(), 9, mtime=0))
image = lambda *c: Image.fromarray((np.clip(np.stack(c, -1), 0, 1)*255+.5).astype(np.uint8), 'RGB')
image(snow, forest, rock).save(out/'ground.webp', quality=90, method=4)
image(sky, day, dusk).save(out/'light.webp', quality=90, method=4)
image(urban, wet, np.clip(beach, 0, 1)).save(out/'extra.webp', quality=90, method=4)
np.save('artifacts/height.npy', height.astype(np.float32))
# Relief preview for review.
lx = np.clip(.55+.45*(-gx*.6+gy*-.35)/np.sqrt(1+slope**2)+.25*day-.1, 0, 1)
c = np.array([.33,.42,.22])*(1-rock[..., None])+np.array([.45,.42,.38])*rock[..., None]
c = c*(1-.45*forest[..., None]); c = c*(1-snow[..., None])+np.array([.93,.95,1])*snow[..., None]
c = np.where((height < 0)[..., None], np.array([.08,.3,.42])*(1+height[..., None]/60)+.05, c*lx[..., None]*1.3)
c = np.where((urban > .5)[..., None] & (height > 0)[..., None], .5*lx[..., None]*1.3, c)
for d, *_ in roads.values(): c = np.where((d < 14)[..., None], .12, c)
Image.fromarray((np.clip(c, 0, 1)[::-1]*255).astype(np.uint8)).resize((1024, 1024), Image.LANCZOS).save('artifacts/terrain.png')
say('done', 'height', f'{height.min():.0f}..{height.max():.0f}', {f.name: f'{f.stat().st_size/1e6:.1f} MB' for f in out.iterdir()})
