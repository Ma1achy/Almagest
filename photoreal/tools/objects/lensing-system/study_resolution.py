import numpy as np, math, study_sky as Z, storedsky as K, scene as S, path as P, json
W,H=240,150;cam=S.camera(Z.EYE,Z.LOOK,fov=60,w=W,h=H);v=Z.gal();L=P.Lenses().add(P.hole(Z.EYE+Z.LOOK*60,1.,(0,0,0.)))
t,_=K.direct(*cam,4,*L.arrays(),np.array(v),1.,P.FAST,1.3);r={}
for k in (1,2,3):
    N=int(k*math.pi/2/cam[2]);im,cl,c,u,ft=K.Sky(Z.EYE,v,N,q=1.3).picture(cam,L,v,sharp=0.,q=1.3);r['texels_per_pixel_side_%d'%k]=dict(all=Z.err(im,t,cl!=2),away=Z.err(im,t,(cl!=2)&(ft[...,1]<3*k)))
json.dump(r,open('results/sky_resolution.json','w'),indent=1);print(r)
