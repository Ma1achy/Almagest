# The other way to turn: the flat picture's tiles stay on a plane that keeps its direction until the view has turned by `a`, then all move once to a new plane. Texels used against the flat picture and how much coarser than the screen it gets.
import numpy as np
f=1298.; W,H=1512,945; st=9
X,Y=np.meshgrid((np.arange(st/2,W,st)-W/2)/f,(np.arange(st/2,H,st)-H/2)/f); X=X.ravel(); Y=Y.ravel(); D=np.stack([X,Y,-np.ones_like(X)],-1); e=1e-4
def co(M,dx,dy): n=(D+np.array([dx,dy,0]))@M.T; return n[:,:2]/-n[:,2:]
for a in (0,5,10,15,20,30):
    t=np.radians(a); out=[]
    for ax in (0,1):
        M=np.array([[np.cos(t),0,np.sin(t)],[0,1,0],[-np.sin(t),0,np.cos(t)]]) if ax==0 else np.array([[1,0,0],[0,np.cos(t),-np.sin(t)],[0,np.sin(t),np.cos(t)]])
        J=np.stack([(co(M,e,0)-co(M,0,0))/e,(co(M,0,e)-co(M,0,0))/e],-1); s=np.linalg.svd(J,compute_uv=False); out.append((s[:,0]*s[:,1],1/s[:,1]))
    print(f"turned {a:2d} deg: texels x{out[0][0].mean():.2f} sideways, x{out[1][0].mean():.2f} up; coarser than the screen: worst x{out[0][1].max():.2f}, share of picture over 1.1: {(out[0][1]>1.1).mean():.2f}")
NEW=[29,60,78,58,72,31.5,55.8]; F=sum(NEW)
R=dict(zip(("0.3 pc","1 pc","steady"),((.19,(2.8,2.1,1.7)),(.64,(9.2,6.9,5.7)),(2.0,(30.2,22.6,18.3)))))
for k,(en,re) in R.items(): print(k,"flat",[round(5.7+en+x,1) for x in re],"cube x1.5",[round(5.7+1.5*(en+x),1) for x in re],"cube, one fineness x2.7",[round(5.7+2.7*(en+x),1) for x in re])
for d in (.1,.5,1.5): c=F*d/60.2*1.25; print(d,"flat",round(5.7+c,1),"x1.5",round(5.7+1.5*c,1),"x2.7",round(5.7+2.7*c,1))
