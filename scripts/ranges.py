"""Bake the outlying coastal ranges. Run from the project root with Python, NumPy, SciPy and Pillow."""
from pathlib import Path
import numpy as np
from scipy.ndimage import map_coordinates, gaussian_filter
from PIL import Image

OUT = Path('public/map')
rng = np.random.default_rng(75318)
# Constant angular spacing gives real parallax, a shared shore and no cube corners.
W, H = 4096, 640
angles = np.linspace(118, 466, W+1, dtype='f')
radii = np.linspace(6700, 14200, H+1, dtype='f')
theta = np.radians(angles)[None, :]
r = radii[:, None]
dx, dy = np.deg2rad(348 / W) * r, 7500/H
j, i = np.indices((H+1,W+1), dtype='f')


def smooth(a, b, x):
    q = np.clip((x-a)/(b-a), 0, 1)
    return q*q*(3-2*q)


def noise(x, y, size):
    grid = rng.normal(size=(int(H/size)+16, int(W/size)+16)).astype('f')
    return map_coordinates(grid, (y/size+6, x/size+6), order=3, mode='reflect')


def band(points):
    return np.interp(angles, *zip(*points)).astype('f')[None, :]


# A lower, broken headland runs in front of the main divide. Leave the
# western ocean open, with gaps between the islands to the east.
limit = band([(118,0),(137,25),(146,470),(154,1390),(161,1240),(171,2410),
              (182,1470),(193,2210),(207,1100),(224,530),(241,80),(250,0),
              (258,180),(268,660),(278,2130),(288,1360),(310,2420),(331,1710),
              (345,2260),(373,2120),(397,1780),(413,2530),(424,1550),(434,1990),
              (448,830),(457,90),(466,0)])
x = i + 14*noise(i,j,91) + 3*noise(i,j,34)
y = j + 18*noise(i,j,113) + 5*noise(i,j,32)
divide = 388 + 31*noise(x*1.2, j*0, 98)
crest = np.exp(-np.abs((y-divide)/174)**1.16)
near = np.exp(-np.abs((y-156)/85)**1.45)
detail = np.zeros_like(i)
weight = 1
# Folding the field makes narrow divides and tributary gullies, with
# successively less displacement at the foot of each gully.
for size, gain in [(90,510),(46,310),(23,177),(11,100),(5,49),(2.5,26),(1.3,12)]:
    ridges = 1-np.minimum(1, np.abs(noise(x*1.14,y*.76,size))*.66)
    detail += gain*(ridges-.54)*weight
    weight = np.clip(.43+ridges*.94, .3, 1.1)
ground = limit*(crest*.89+near*.20+.06)
h = ground + (detail+noise(x,y,57)*129)*(.38+.55*smooth(180,1100,ground))
h = np.maximum(-50, (h+60)*smooth(0,123,j)*smooth(H,H-69,j)*smooth(0,240,limit)-61)
h = np.clip(h,-50,3650).astype('f')
# The outermost rows sink below the water. Only geometry needs the coarse grid.
np.rint(h[::4,::4]*8).astype('<i2').tofile(OUT/'range.bin')
print('Highest summit',round(float(h.max())),flush=True)

# World-space surface normals (X west, Z north), slope-dependent snow
# retention, shadowed gullies and direct light from the two in-game suns.
st, ct = np.sin(theta), np.cos(theta)
dr, dt = np.gradient(h)
dr /= dy
dt /= dx
nx, nz = -dr*st-dt*ct, -dr*ct+dt*st
ny = 1/np.sqrt(nx*nx+1+nz*nz)
nx *= ny
nz *= ny
cavity = (gaussian_filter(h,3)-h)*.018 + (gaussian_filter(h,12)-h)*.004
sky = np.clip(.86-cavity*.22,.28,1)
frost = smooth(700,1190,h+noise(i,j,30)*83+cavity*201-110*nz)
snow = smooth(.34,.68,ny+cavity*.22+.13*frost)*frost
stone = .19+.065*noise(x,y,17)+.055*noise(x,y,3)
albedo = np.clip(stone,.095,.36)*(1-snow)+snow*.96


def light(sx, sy, sz):
    length = np.sqrt(sx*sx+sz*sz)
    direct = np.maximum(0, (nx*sx+ny*sy+nz*sz)/np.hypot(length,sy))
    # Ray march only at half resolution. Convert world offsets back to
    # the local tangent basis, including curvature over longer distances.
    s = np.s_[::2,::2]
    across = ((sx*ct-sz*st)/length)[:,::2]
    along = ((sx*st+sz*ct)/length)[:,::2]
    horizon = np.ones_like(direct[s])
    for distance in np.geomspace(24, 4200 if sy<.3 else 1700, 28):
        a, b = across*distance, r[::2]+along*distance
        cols = i[s]+np.arctan2(a,b)/np.deg2rad(348/W)
        rows = (np.hypot(a,b)-6700)/dy
        rise = map_coordinates(h,(rows,cols),order=1,mode='constant',cval=-60)-h[s]
        horizon = np.minimum(horizon, smooth(.06,-.08,rise/distance-sy/length))
    lit = map_coordinates(gaussian_filter(horizon,.62),(j*.5,i*.5),order=1)
    return .24*sky + .76*direct*lit


day = light(.62,.78,-.55)
dusk = light(.93,.2,-.3)
# Square-root encoding leaves extra precision in the dark moraine.
image = np.dstack([day,dusk,np.sqrt(albedo)])
Image.fromarray(np.uint8(np.clip(image[:-1,:-1],0,1)*255+.5)).save(OUT/'range.webp',quality=95,method=5)
