"""m13: glow between regions. The same camera on the frozen build without and with the clumping fix. Place by rule: the point of the inner and middle disc
(4 to 7 kpc) farthest from any region with a front of its own, seen from 600 pc at 35 degrees, looking outwards."""
import json,math
B=__import__('os').environ['LAB']+'/tmp/bakeoff/nebulae/'; reg=list(json.load(open(B+'scratch/reg-g19.json')).values()); pc=reg[0]['pc']
def rot(q,v):
    x,y,z,w=q; t=[2*(y*v[2]-z*v[1]),2*(z*v[0]-x*v[2]),2*(x*v[1]-y*v[0])]; return [v[0]+w*t[0]+y*t[2]-z*t[1],v[1]+w*t[1]+z*t[0]-x*t[2],v[2]+w*t[2]+x*t[1]-y*t[0]]
inv=lambda q:[-q[0],-q[1],-q[2],q[3]]  # the engine keeps world to camera
print('back axis check',max(math.dist(rot(inv(r['quat']),[0,0,1]),r['d']) for r in reg))
best=max(((min(math.hypot(R*math.cos(a)/pc-r['at'][0],R*math.sin(a)/pc-r['at'][1])*pc-r['R'] for r in reg),R,a) for R in range(4000,7001,250) for a in (2*math.pi*i/120 for i in range(120))))
gap,R,a=best; print('gap pc',round(gap),'at kpc',R/1000,'angle',round(math.degrees(a)))
e=math.radians(35); out=[math.cos(a),math.sin(a),0]; f=[math.cos(e)*out[0],math.cos(e)*out[1],-math.sin(e)]
right=[f[1],-f[0],0]; n=math.hypot(*right); right=[x/n for x in right]; up=[right[1]*f[2]-right[2]*f[1],right[2]*f[0]-right[0]*f[2],right[0]*f[1]-right[1]*f[0]]; b=[-x for x in f]
M=[[right[i],up[i],b[i]] for i in range(3)]
K=[(1+M[0][0]-M[1][1]-M[2][2]),(1-M[0][0]+M[1][1]-M[2][2]),(1-M[0][0]-M[1][1]+M[2][2]),(1+M[0][0]+M[1][1]+M[2][2])]; i=K.index(max(K)); s=2*math.sqrt(K[i])
q=[[s/4,(M[0][1]+M[1][0])/s,(M[0][2]+M[2][0])/s,(M[2][1]-M[1][2])/s],[(M[0][1]+M[1][0])/s,s/4,(M[1][2]+M[2][1])/s,(M[0][2]-M[2][0])/s],[(M[0][2]+M[2][0])/s,(M[1][2]+M[2][1])/s,s/4,(M[1][0]-M[0][1])/s],[(M[2][1]-M[1][2])/s,(M[0][2]-M[2][0])/s,(M[1][0]-M[0][1])/s,s/4]][i]
print('camera check',math.dist(rot(q,[0,0,1]),b),math.dist(rot(q,[1,0,0]),right))
at=[R*out[0]/pc,R*out[1]/pc,0]; cam=dict(mode='fly',flyPos=[at[k]+b[k]*600/pc for k in range(3)],flyQuat=inv(q),flyBankRad=0,fovYDeg=50,flyVel=[0,0,0],nearClip=1e-5)
J=[dict(preset='milky_way',params=dict(gatheredClouds=True,liveEddies=True,regionHistory=True),root=f'{B}shoot/{g}/photoreal',width=1000,height=1000,settle=4000,id=f'between-{lab}',camera=cam,shots=[dict(id='e1',**{'raise':1}),dict(id='e6',**{'raise':6}),dict(id='e30',**{'raise':5})]) for lab,g in (('unfixed','g19'),('fixed','g21'))]
json.dump(J,open(B+'shots/m13.json','w'))
