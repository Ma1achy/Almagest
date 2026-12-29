"""parity.py <scene dir> <view> <blocks>: the CPU kernels against the renderer's own march of the captured frame (<view>.out, its mean of 16 phases:
the first at the 0.12 filter and through the 3 x 3 tent, as DustVolume.encodeUnits leaves it for phase one, the rest at 0.03). Differences in light and in display levels."""
import sys,subprocess,tempfile; from score import *
D,V,B=sys.argv[1:4]; bl=snap(B); f=os.path.join(tempfile.mkdtemp(),'p.f32')
subprocess.run([os.path.join(H,'build',os.environ.get('BIN','march')),D,V,'0',B,f,'a,x=.12','b,x=.03,j=1,ph=15'],check=True); k=json.load(open(os.path.join(H,'tone.json')))[V]; o=np.fromfile(f'{D}/{V}.out','f4').reshape(945,1512,4).astype('f8')
for (x,y,w,h),b in zip(bl,load(f,2,bl)):
    I=np.s_[1:-1,1:-1]; c=((tent(b[:,:,0,:4].astype('f8'))+15*b[:,:,1,:4].astype('f8'))/16)[I]; g=o[y:y+h,x:x+w][I]; r=abs(c/np.maximum(abs(g),1e-30)-1); e=abs(levels(c[...,1:],k)-levels(g[...,1:],k)).max(-1)
    print(f'{V} {x},{y} light CPU/GPU {" ".join("%.5f"%q for q in c[...,1:].sum((0,1))/g[...,1:].sum((0,1)))} | relative difference a pixel: median {np.median(r[...,1:]):.1e} p99 {np.percentile(r[...,1:],99):.1e} | levels: median {np.median(e):.3f} p99 {np.percentile(e,99):.3f} max {e.max():.2f}',flush=True)
