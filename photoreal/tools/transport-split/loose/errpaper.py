# Renewal by error: straight flight, uniform rate. Misplacement at angle a from the flight direction ~ travel x sin(a); a texel is renewed when travel*sin(a) reaches the limit, so its rate ~ sin(a) (floor: 64-frame cap). Mean of sin over the picture against its largest value.
import numpy as np
f=2596; x,y=np.meshgrid((np.arange(0,3024,8)+4-1512)/f,(np.arange(0,1890,8)+4-945)/f); d=np.stack([x,y,np.ones_like(x)],-1); d/=np.linalg.norm(d,axis=-1,keepdims=True)
for a in (0,15,30,45,60,90):
    t=np.radians(a); u=np.array([np.sin(t),0,np.cos(t)]); s=np.sqrt(np.maximum(1-(d@u)**2,0)); w=d[...,2]**-0.
    tiles=s[:s.shape[0]//16*16,:s.shape[1]//16*16].reshape(s.shape[0]//16,16,-1,16).max((1,3))
    print(f"flight {a:2d} deg from the view axis: largest sine {s.max():.2f}; cost against a limit on travel (sin 1): whole-copy renewal {s.max():.2f}, by 128 px tiles {tiles.mean():.2f}")
