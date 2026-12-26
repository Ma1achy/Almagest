// O III of five regions taken apart: grid at the edge's U, at its own U, star, density
const P='/src/';const N=await import(P+'makers/galaxy/physics/gas/nebula') as any,h=await import(P+'makers/galaxy/scene/hii-clusters') as any,{spitzer}=await import(P+'makers/galaxy/physics/nebular/front') as any;
for(const [n,q,R,m,ne,o] of [['Orion',.8,1.2,38,8900,1.34],['M20',.7,3.5,30,270,.206],['M16',7,9,55,1120,.28],['NGC3603',150,8,120,5150,1.88]] as any){
 let a=0,b=40;for(let i=0;i<40;i++){const c=(a+b)/2;if(1.4*spitzer(q*1e49,100,c)<R)a=c;else b=c;}
 const age=Math.min(a,3),r=h.lineMix({q:q*1e49,ageMyr:age,logZ:0,massMsun:50*(m/8)**1.35,others:[]}),g=(U:number,z=0)=>{const l=N.nebularLines({q:1,log10U:U,oh:8.69+z,ageYr:1e6*Math.max(age,.1),neCm3:100});return l.OIII5007/l.Ha;};
 let lo=-5,hi=0;for(let i=0;i<40;i++){const x=(lo+hi)/2;if(N.gridLogU(x)<r.log10U)lo=x;else hi=x;}
 const own=g(r.log10U),d=N.denseO3(r.n);console.log(n,'edge U',lo.toFixed(2),'grid U',r.log10U.toFixed(2),'| grid at edge U',g(lo).toFixed(2),'own U',own.toFixed(2),'our n',r.n.toFixed(0),'measured n',ne,'density x',(r.n?d:1).toFixed(2),'at measured n x',N.denseO3(ne).toFixed(2),'star x',(r.o3/own/d).toFixed(2),'=',r.o3.toFixed(2),'| at -.15 dex O',(r.o3*g(r.log10U,-.15)/own).toFixed(2),'| measured (slit)',o);}
