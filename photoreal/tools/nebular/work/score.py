import sys,numpy as np,os,json,glob
sys.path.insert(0,__import__('os').environ['LAB']+'/tmp/bakeoff/nebulae/next/photoreal/tools/nebular/craft')
from tone import show,LUM
from PIL import Image,ImageDraw
from scipy.ndimage import gaussian_filter as G
os.chdir(__import__('os').environ['LAB']+'/tmp/bakeoff/nebulae/scratch/cpu')
L=lambda v:np.fromfile(f'W-{v}/00a.f32',np.float32).reshape(160,160,3).astype(float)
r=L('STEP=0.25');w=2*np.quantile(r@LUM,.995);m=(r@LUM).mean();out=[]
for p in glob.glob('W-*/00a.f32'):
    v=p[2:].split('/')[0];d=(L(v)-r)@LUM;out.append((json.load(open(p[:-3]+'json'))['steps'],v,d.std()/m,G(d,3).std()/m,d.mean()/m))
for o in sorted(out): print('%6.1f steps  %-20s rms %.3f smooth %.3f bias %+.3f'%o)
