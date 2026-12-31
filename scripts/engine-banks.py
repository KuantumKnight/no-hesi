"""Build one engine bank per car from real recordings.

  python scripts/engine-banks.py <folder with the source clips> [car ...]

Each recording is followed by its own firing frequency, unwound to a constant
number of samples per six firings, and sorted by engine speed. The game then
reads the real sound at exactly the revs the car is doing. Sources, authors and
licenses are in assets/engine-sounds.json. Needs numpy, scipy and ffmpeg.
"""
import json,subprocess,sys
from pathlib import Path
import numpy as np
from scipy.io import wavfile
from scipy.ndimage import gaussian_filter1d
from scipy.signal import butter,resample_poly,sosfiltfilt,stft

RATE,CYCLE,KEEP,ROWS=48000,1600,6,34 # samples a second, per six firings, cycles and rows
# Rough (second, firing Hz) guides read off spectrograms. The tracker refines them.
CARS={
 'competition':dict(low=40,high=372,load=[
   ('g80',[(70.85,55),(71.45,68),(72.1,115),(72.65,182)]),('g80',[(72.85,165),(73.3,225),(73.85,292)]),
   ('m4c',[(6.9,150),(8.2,265),(9.45,355)]),('m4c',[(10.1,248),(12,315),(13.85,358)]),('m4c',[(14.2,278),(17,322),(19.75,358)])],
  lift=[('335345',[(156.25,333),(157.7,130)]),('335345',[(159.4,330),(160.9,120)]),('g80',[(9.0,165),(10.6,75)])]),
 'wing':dict(low=40,high=390,load=[
   ('m4gts',[(5.65,85),(5.78,140),(5.95,220),(6.1,285)]),('m4gts',[(6.75,235),(6.95,305),(7.15,362)]),('m4gts',[(8.3,235),(8.5,305),(8.72,365)]),
   ('m4gts',[(23.2,80),(24.0,150),(24.85,290)]),('m4gts',[(25.6,190),(26.95,292)])],
  lift=[('m4gts',[(12.7,355),(13.8,190),(15.2,75)]),('m4gts',[(8.85,345),(9.8,215)])]),
 'rx8':dict(low=28,high=306,clean=.8,load=[
   ('rx8',[(6.1,100),(6.2,125),(6.37,180)]),('rx8',[(15.65,178),(16.05,235),(16.55,278)]),('rx8',[(13.9,165),(14.2,208)]),('rx8',[(14.8,170),(15.1,208)])],
  lift=[('rx8',[(17.6,245),(18.4,200),(19.2,170),(19.95,130)]),('rx8',[(12.75,238),(13.85,160)]),('rx8',[(20.5,170),(22.0,170)])]),
 'supra':dict(low=40,high=380,clean=.6,whistle=[(19.2,2050),(20.0,2900),(20.6,3900),(21.4,5000),(22.0,6300),(22.5,8100),(22.9,9400),(23.6,10200),(24.4,10600),(25.4,10650)],load=[
   ('496171',[(18.4,185),(20.5,215),(22.6,290),(25.2,420)]),('496171',[(11.4,163),(17.8,180)]),('496171',[(2.8,112),(4.0,212)]),('496171',[(5.1,142),(7.0,215)])],
  lift=[('496171',[(25.6,395),(26.6,270),(28.0,150),(28.8,95)])]),
 '911':dict(low=36,high=378,load=[
   ('p992',[(13.35,68),(13.78,112),(14.0,145),(14.2,165),(14.6,190),(15.1,255),(15.45,300),(15.87,338)]),('p992',[(15.98,222),(16.8,275),(17.6,318)]),
   ('p992',[(24.7,288),(26.6,400)]),('p992',[(41.0,275),(42.7,385)])],
  lift=[('p992',[(27.7,375),(28.7,245)]),('772802',[(35.2,140),(36.3,45)]),('772802',[(39.4,160),(40.8,45)]),('772802',[(3.0,36),(7.4,36)])]),
}

def read(folder,name):
  f=next(p for p in Path(folder).iterdir() if p.stem==name)
  raw=subprocess.run(['ffmpeg','-loglevel','fatal','-i',str(f),'-ac','1','-ar',str(RATE),'-f','f32le','-'],capture_output=True).stdout
  return np.frombuffer(raw,'<f4').astype(float)

def track(x,guide,tol=.08):
  """Follow the firing line near the guide, using its first two harmonics."""
  gt,gf=np.array(guide,float).T
  a=max(0,gt[0]-.3);z=resample_poly(x[int(a*RATE):int((gt[-1]+.3)*RATE)],1,8);q=RATE/8
  n,hop=int(q*.09),int(q*.01)
  f,t,Z=stft(z,q,nperseg=n,noverlap=n-hop,nfft=16384);A=np.log(abs(Z)+1e-7);t=t+a
  m=(t>=gt[0])&(t<=gt[-1]);t=t[m];A=A[:,m]
  r=np.linspace(1-tol,1+tol,71);g=np.interp(t,gt,gf)
  C=np.array([sum(A[np.round(g[i]*r*h/f[1]).astype(int),i] for h in (1,2)) for i in range(len(t))])
  D=C.copy();back=np.zeros(C.shape,int);k0=np.arange(71)
  for i in range(1,len(D)):
    best=np.full(71,-1e9)
    for d in range(-4,5):
      j=k0-d;ok=(j>=0)&(j<71);v=np.where(ok,D[i-1][j.clip(0,70)]-.35*abs(d),-1e9)
      w=v>best;best[w]=v[w];back[i][w]=j[w]
    D[i]+=best
  k=int(D[-1].argmax());path=[k]
  for i in range(len(D)-1,0,-1):k=back[i][k];path.append(k)
  return t,gaussian_filter1d(g*r[np.array(path[::-1])],3)

def quiet(x,line):
  """Take a turbo's tone out of an engine recording. The game spins its own, since
  a real turbo does not slow down with every gear change."""
  lt,lf=np.array(line,float).T;a,b=int(lt[0]*RATE),int(lt[-1]*RATE);z=x[a:b]
  f,t,Z=stft(z,RATE,nperseg=2048,noverlap=1792,nfft=8192);A=abs(Z);t=t+lt[0]
  g=np.interp(t,lt,lf);peak=[f[(k:=np.flatnonzero(abs(f-c)<max(180,.07*c)))[A[k,i].argmax()]] for i,c in enumerate(g)]
  from scipy.ndimage import median_filter
  F=gaussian_filter1d(median_filter(peak,9),2);low=butter(3,170,fs=RATE,output='sos');n=np.arange(len(z))/RATE+lt[0];out=z.copy()
  for h in (1,2):
    if h*F.max()>RATE*.47 and h>1:continue
    e=np.exp(-2j*np.pi*np.cumsum(np.interp(n,t,F*h))/RATE);out-=2*(sosfiltfilt(low,out*e)*np.conj(e)).real
  y=x.copy();y[a:b]=out;return y

def unwind(x,t,F):
  """Resample to CYCLE samples per six firings. Returns cycles and their Hz."""
  n=np.arange(int(t[0]*RATE),int(t[-1]*RATE));f=np.interp(n/RATE,t,F)
  phase=np.cumsum(f)/RATE/6;count=int(phase[-1])
  # Idle is read several samples at a time. Oversample, then filter down, so
  # nothing above the new rate folds back as a false tone.
  at=np.interp(np.arange(count*CYCLE*4)/CYCLE/4,phase,n)
  i=at.astype(int);u=at-i
  p=[x[(i+k).clip(0,len(x)-1)] for k in (-1,0,1,2)]
  y=p[1]+.5*u*(p[2]-p[0]+u*(2*p[0]-5*p[1]+4*p[2]-p[3]+u*(3*(p[1]-p[2])+p[3]-p[0])))
  y=resample_poly(y,1,4)
  return y.reshape(count,CYCLE),np.interp(at[CYCLE*2::CYCLE*4],n,f)

def align(y,ref):
  """Rotate a run of cycles so its waveform lines up with the reference."""
  s=np.fft.irfft(np.fft.rfft(ref)*np.conj(np.fft.rfft(y.mean(0))),CYCLE)
  return int(s.argmax())

def bank(folder,spec,parts):
  runs=[];high=butter(4,42,'hp',fs=RATE,output='sos')
  for name,guide in parts:
    x=sosfiltfilt(high,read(folder,name))
    if 'whistle' in spec:x=quiet(x,spec['whistle'])
    t,F=track(x,guide);y,hz=unwind(x,t,F)
    runs.append((y,hz));print('  ',name,f'{F[0]:.0f}-{F[-1]:.0f} Hz',len(hz),'cycles')
  grid=np.geomspace(spec['low'],spec['high'],ROWS);out=[];ref=None
  low=min(h.min() for _,h in runs);high=max(h.max() for _,h in runs);clean=spec.get('clean',.35)
  # Start in the middle, where every recording is strong, and line up outwards.
  order=sorted(range(ROWS),key=lambda i:abs(i-ROWS*.62));rows={};refs={}
  for i in order:
    want=float(np.clip(grid[i],low,high));best=None
    for y,hz in runs:
      if len(hz)<KEEP+2:continue
      for a in range(len(hz)-KEEP-1):
        d=abs(np.log(hz[a:a+KEEP+2].mean()/want))+.25*np.ptp(np.log(hz[a:a+KEEP+2]))
        if best is None or d<best[0]:best=(d,y,a)
    d,y,a=best;flat=y[a:a+KEEP+2].reshape(-1)
    near=refs.get(i+1,refs.get(i-1))
    if near is not None:
      s=align(y[a:a+KEEP+2],near);shift=(CYCLE-s)%CYCLE
      flat=y.reshape(-1)[a*CYCLE+shift:][:(KEEP+2)*CYCLE]
      if len(flat)<(KEEP+2)*CYCLE:flat=np.roll(y[a:a+KEEP+2].reshape(-1),-shift)
    g=flat.reshape(KEEP+2,CYCLE)
    # Averaging neighbors keeps what repeats with the engine and drops wind,
    # road and crowd. A little of each real cycle stays, so it never sounds canned.
    k=np.exp(-.5*(np.subtract.outer(range(KEEP+2),range(KEEP+2))/1.6)**2);k/=k.sum(1,keepdims=True)
    g=clean*(k@g)+(1-clean)*g
    g=g-g.mean();g=g/np.sqrt((g**2).mean());refs[i]=g.mean(0);rows[i]=g
  return grid,np.concatenate([rows[i].reshape(-1) for i in range(ROWS)])

if __name__=='__main__':
  folder,only=sys.argv[1],sys.argv[2:]
  target=Path('public/sound/engines');target.mkdir(parents=True,exist_ok=True)
  meta=Path('src/engineBanks.json');data=json.loads(meta.read_text()) if meta.exists() else {}
  for car,spec in CARS.items():
    if only and car not in only:continue
    print(car);a=bank(folder,spec,spec['load']);b=bank(folder,spec,spec['lift'])
    pcm=np.tanh(np.concatenate([a[1],b[1]])*.19/.9)*.9
    tmp=target/(car+'.wav');wavfile.write(tmp,RATE,(pcm*32767).astype('<i2'))
    subprocess.run(['ffmpeg','-loglevel','error','-y','-i',str(tmp),'-c:a','libmp3lame','-b:a','128k',str(target/(car+'.mp3'))],check=True);tmp.unlink()
    data[car]={'low':spec['low'],'high':spec['high']}
  data['layout']={'cycle':CYCLE,'keep':KEEP+2,'rows':ROWS}
  meta.write_text(json.dumps(data,indent=2)+'\n')
