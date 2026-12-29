"""clip-score.py <gpu out dir> <id...>: clip.js frames against the fine march, frame by frame. Error in display levels, and how much the error
changes from one frame to the next (crawl and flicker; a still error field does not count). Writes, per clip, the frame-to-frame change map and a strip."""
import json; from score import *
D=sys.argv[1]+'/'
for id in sys.argv[2:]:
    J=json.load(open(f'{D}planes/clip-{id}.json')); N=J['frames']; _,_,w,h=J['crop']; rd=lambda n:np.fromfile(f'{D}planes/clip-{id}-{n}.rgb','u1').reshape(N,h,w,3).astype('f4'); T=rd('fine'); rows=[]
    print(f'{id}: the scene itself changes by {abs(np.diff(T,axis=0)).max(-1).mean():.2f} levels a frame')
    for n in J['arms']:
        if n=='fine': continue
        a=rd(n); E=a-T; e=abs(E).max(-1); c=abs(np.diff(E,axis=0)).max(-1); s=E[:,:h//4*4,:w//4*4].reshape(N,h//4,4,w//4,4,3).mean((2,4)); c4=abs(np.diff(s,axis=0)).max(-1)
        print(f'  {n:8s} error med {np.median(e):4.1f} p99 {np.percentile(e,99):5.1f} | change a frame: mean {c.mean():5.2f} p99 {np.percentile(c,99):5.1f} >4 {(c>4).mean()*100:5.2f}% | over 4x4 px: mean {c4.mean():5.2f} p99 {np.percentile(c4,99):4.1f}',flush=True)
        rows.append(np.concatenate([a[0],np.repeat((c.mean(0)*20).clip(0,255)[...,None],3,2)],1)); png(f'{D}images/clip-{id}-{n}.png',rows[-1])
