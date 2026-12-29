import sys,json,re,numpy as np
s=open('nf/photoreal/tools/milky-way/near-clouds.py').read(); exec(s[s.index('import json'):s.index('def read_map')])
path=sys.argv[1]
f=open(path,'rb')
def skip():   # one FITS header
    while True:
        b=f.read(2880)
        if any(b[i:i+80].startswith(b'END     ') for i in range(0,2880,80)): return
skip(); skip(); start=f.tell(); f.seek(0,2); size=f.tell(); n=12*256**2; sh=min(516,(size-start)//(4*n)); D=np.memmap(path,'>f4','r',start,(sh,n)); edge=69*(1250/69)**(np.arange(517)/516); print('shells',sh,'to',round(edge[sh]),'pc')
a=np.array(json.load(open('hl.json'))); src=open('hl.py').read(); exec(src[:src.index("a=np.array")]); sf=sfd(a[:,0],a[:,1])
L,B=np.radians(a[:,0]),np.radians(a[:,1]); q=np.zeros(len(a)); off=np.radians(np.linspace(-1.5,1.5,4))
pts=[(l+x,b+y) for x in off for y in off for l,b in[(L,B)]]; pix=np.array([nest(256,np.cos(b)*np.cos(l),np.cos(b)*np.sin(l),np.sin(b)) for l,b in pts])
for i in range(sh): q+=np.asarray(D[i])[pix].mean(0)*(edge[i+1]-edge[i])*TAU_V
near=a[:,2:5].sum(1)
for b in range(-30,31,2):
    m=a[:,1]==b
    if abs(b)>=6: print('%+3d SFD %.2f | source map 69-%d pc %.2f, ours < 420 pc %.2f, ratio %.2f | ours beyond %.2f, SFD less source %.2f'%(b,np.nanmean(sf[m]),edge[sh],q[m].mean(),near[m].mean(),near[m].mean()/q[m].mean(),(a[m,2:].sum(1)-near[m]).mean(),np.nanmean(sf[m])-q[m].mean()))
