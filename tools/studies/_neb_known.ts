const P='/src/';const h=await import(P+'makers/galaxy/scene/hii-clusters') as any,{spitzer}=await import(P+'makers/galaxy/physics/nebular/front') as any;
// name, Q49, R pc, hottest star Msun, observed [OIII]5007/Ha, [NII]6584/Ha (published, dereddened)
const K=[['Orion',.8,1.2,38,1.34,.131],['M20',.7,3.5,30,.206,.387],['M16',7,9,55,.28,.527],['Rosette',5,17,55,NaN,NaN],['NGC3603',150,8,120,1.88,.069]] as any;
for(const [n,q,R,m,o,nn] of K){let a=0,b=40;for(let i=0;i<40;i++){const c=(a+b)/2;if(1.4*spitzer(q*1e49,100,c)<R)a=c;else b=c;}
 // a cluster mass whose most massive star is m
 const M=50*(m/8)**1.35;const f=(x:number)=>x.toFixed(2);const r=h.lineMix({q:q*1e49,ageMyr:Math.min(a,3),logZ:0,massMsun:M,others:[]});
 console.log(n,'age for R',f(a),'log U',f(r.log10U),'ours O3',f(r.o3),'N2',f(r.n2),'S2',f(r.s2),'observed',o,nn);}
