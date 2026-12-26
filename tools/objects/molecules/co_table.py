"""CO table form and size on the real gas of the cloud edge (needs out/exact.npz from scene.py)."""

import numpy as np, scene as S, solve as so, sheets as s
z=np.load('out/exact.npz');F=z['F'].reshape(9,-1)[:,::7].astype(float);n,l,G,T,x,cp,co=F[:7];X=S.CAB*co*n;u=(l==0)&(X>1e-4);n,T,x,X=n[u],T[u],x[u],X[u]
col=X/(.9/S.PC*np.sqrt(n/1e3)+1/S.PC);ex=so.rotor_lines(T,n*x/2,col,S.E_,S.NU,S.A_,S.QR)[0][:,[0,2]]
for g,t1 in (((17,17,17),2.7),((25,25,25),2.7),((25,25,25),2.2),((33,33,33),2.2)):
    for enc in ('sqrt','log'):
        a=[np.linspace(.85,t1,g[0]),np.linspace(0,6.2,g[1]),np.linspace(11,18.5,g[2])];M=[10**q.ravel() for q in np.meshgrid(*a,indexing='ij')];t=np.maximum(so.rotor_lines(*M,S.E_,S.NU,S.A_,S.QR)[0][:,[0,2]],1e-60).reshape(*g,2)
        y=s.read(t,a,(np.log10(T),np.log10(n*x/2),np.log10(col)),enc,True);r=y/ex-1;w=ex*X[:,None];print(g,t1,enc,'bytes',np.prod(g)*8,'median',np.median(r,0).round(4),'p99',np.percentile(abs(r),99,0).round(4),'total',((r*w).sum(0)/w.sum(0)).round(4))
