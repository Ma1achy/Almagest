# How far content is misplaced when a copy's inverse distance is rounded again at each move, texels (store texel 2 px, focal 1298). 8 bits (the light's has 7), one move every .14 of the shell's radius, read up to .07 off.
import numpy as np
r=np.random.default_rng(0); N=200000; R=1.; y0=1/r.uniform(1,2.2,N)
TOP=2.
for bits in (7,8,10,11):
    q=2**bits-1
    for again in (True,False):
        s=1/y0; X=r.uniform(-.5,.5,N)*s; out=[]; true=np.stack([X,np.sqrt(np.maximum(s*s-X*X,1e-6))],-1); p=true.copy(); eye=0.
        for m in range(8):
            v=p-[eye,0]; d=np.hypot(*v.T); y=np.round(np.clip(1/d,0,TOP)/TOP*q)*TOP/q if (again or m==0) else 1/d; p=v/d[:,None]/np.maximum(y,1e-3)[:,None]+[eye,0]
            t=true-[eye+.07,0]; a=p-[eye+.07,0]; out.append(1298*np.sqrt(np.mean((a[:,0]/a[:,1]-t[:,0]/t[:,1])**2))); eye+=.14
        print(bits,"bits, rounded",("at every move" if again else "once          "),"rms texels after 0..7 moves",np.round(out,2))
