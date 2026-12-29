# Tiles on fixed sky directions (faces of a cube) in place of a flat picture: how many texels a view needs when the store is nowhere coarser than the screen's own store texel (2x2 pixels), for a plain cube face and one at even steps of angle. 3024x1890, focal 2596.
import numpy as np
f=1298.; W,H=1512,945; st=9
x=(np.arange(st/2,W,st)-W/2)/f; y=(np.arange(st/2,H,st)-H/2)/f; X,Y=np.meshgrid(x,y); X=X.ravel(); Y=Y.ravel(); d=np.stack([X,Y,-np.ones_like(X)],-1)
rng=np.random.default_rng(1)
def orient():
    q=rng.normal(size=4); q/=np.linalg.norm(q); a,b,c,e=q
    return np.array([[1-2*(c*c+e*e),2*(b*c-e*a),2*(b*e+c*a)],[2*(b*c+e*a),1-2*(b*b+e*e),2*(c*e-b*a)],[2*(b*e-c*a),2*(c*e+b*a),1-2*(b*b+c*c)]])
def upright(): # a level camera, as when walking about: yaw any, pitch to 60 degrees, cube upright
    t,p=rng.uniform(0,2*np.pi),rng.uniform(-1,1); return np.array([[np.cos(t),0,np.sin(t)],[0,1,0],[-np.sin(t),0,np.cos(t)]])@np.array([[1,0,0],[0,np.cos(p),-np.sin(p)],[0,np.sin(p),np.cos(p)]])
def face(n):
    k=np.abs(n).argmax(-1); i=np.arange(len(n)); m=np.sign(n[i,k]); return k*2+(m>0),np.stack([n[i,(k+1)%3],n[i,(k+2)%3]],-1)/np.abs(n[i,k])[:,None]
def coords(M,dx,dy,kind,fid=None):
    n=(d+np.array([dx,dy,0]))@M.T
    if fid is None: fid,_=face(n)
    k=fid//2; i=np.arange(len(n)); uv=np.stack([n[i,(k+1)%3],n[i,(k+2)%3]],-1)/np.abs(n[i,k])[:,None]
    return fid,(np.arctan(uv) if kind else uv)
e=1e-4
res={}
for kind,name in ((0,"plain cube face"),(1,"even angles")):
    for how,O in (("any",orient),("level",upright)):
        need=[];area=[];keep=[]
        for _ in range(300):
            M=O(); fid,u0=coords(M,0,0,kind); _,ux=coords(M,e,0,kind,fid); _,uy=coords(M,0,e,kind,fid)
            a=(ux-u0)/e; b=(uy-u0)/e; J=np.stack([a,b],-1); s=np.linalg.svd(J,compute_uv=False); need.append(1/s[:,1]); area.append(s[:,0]*s[:,1]); keep.append(s[:,1])
        need=np.array(need); area=np.array(area); r=np.sqrt(X*X+Y*Y+1)
        g=need.max(); iso=(need/r**2).max() # store finest needed anywhere; only as fine as the screen's centre
        # each tile's own fineness: the need at that direction, whatever the turn, in steps
        def tot(q): return np.round([q.mean(),np.percentile(q.mean(1),99),q.mean(1).max()],2)
        print(f"{name:16s} {how:6s} one fineness for the face, nowhere coarser: x{g:.2f} at its middle, texels against the flat picture mean/p99/max",tot(area*g*g))
        gs=np.array([ (n.max()) for n in need]); print(" "*24,"fineness set by the view (new when it turns, so not usable, for scale)",tot(area*(gs**2)[:,None]))
        for step in (2**.5,2**.25):
            lv=step**np.ceil(np.log(need)/np.log(step)-1e-9); print(" "*24,f"tile by tile in steps of {step:.2f}, if remade when the need rises",tot(area*lv*lv))
        c=(need/r[None]**2*1.0); 
        # as fine as the middle of the screen in every direction: need where the view's own rise to its edge is not asked
        print(" "*24,"never coarser than the screen's MIDDLE",tot(area*iso*iso),f"x{iso:.2f}")
