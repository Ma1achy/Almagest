const P='/src/';const h=await import(P+'makers/galaxy/scene/hii-clusters') as any;const {readFileSync}=await import('node:fs');
const D=process.env.LAB+'/tmp/bakeoff/nebulae/scratch/cpu/S24/';
console.log('region  Msun Q49 age R | hottest | log U | [OIII]/Ha [NII]/Ha  O++ share | the same if one cluster holds a half, a quarter of the mass');
for(const n of ['02a','07a','11a','16a','19a','21a']){const j=JSON.parse(readFileSync(D+n+'.json','utf8'));
 const at=(f:number)=>h.lineMix({q:j.q49*1e49,ageMyr:j.ageMyr,logZ:0,massMsun:j.massMsun,others:f<1?[{massMsun:j.massMsun*(1-f),ageMyr:12}]:[]});const m=at(1);
 console.log(n,j.massMsun.toFixed(0),j.q49.toFixed(1),j.ageMyr.toFixed(1),j.meanR.toFixed(0),'|',m.hot.toFixed(0),'|',m.log10U.toFixed(2),'|',m.o3.toFixed(2),m.n2.toFixed(2),m.mean.toFixed(2),'|',at(.5).o3.toFixed(2),at(.25).o3.toFixed(2));}
