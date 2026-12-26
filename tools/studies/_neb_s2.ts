// Why [S II] is too strong: M16 and M20 step by step. R pc, slit offset / R, hottest star Msun, measured N II, S II
const P='/src/';const h=await import(P+'makers/galaxy/scene/hii-clusters') as any,{spitzer}=await import(P+'makers/galaxy/physics/nebular/front') as any,{nebularLines}=await import(P+'makers/galaxy/physics/gas/nebula') as any,{params}=await import(P+'makers/galaxy/physics/data/params') as any;
for(const [n,q,R,m,b,N,S,SH] of [['M20',.7,3.5,30,.05,.387,.158,-.33],['M16',7,9,55,.06,.527,.178,-.25]] as any){
 let a=0,z=40;for(let i=0;i<40;i++){const c=(a+z)/2;if(1.4*spitzer(q*1e49,100,c)<R)a=c;else z=c;}
 const r=h.lineMix({q:q*1e49,ageMyr:Math.min(a,3),logZ:0,massMsun:50*(m/8)**1.35,others:[]});
 const at=(U:number)=>{const l=nebularLines({q:1,log10U:U,oh:params.solarOH,ageYr:1e6*Math.max(Math.min(a,3),.1),neCm3:10});return[l.NII6584/l.Ha,(l.SII6716+l.SII6731)/l.Ha];};
 const g=at(r.log10U),den=r.s2/(at(r.log10U)[1]!)/(1);
 // Hotter star in the grid: edge there; our balance's totals against the edge: N .11+.29e, S .075+.12e
 const E0=h.o3Edge?.(48000,r.log10U)??.05;const e=r.edge,fN=(.11+.29*e)/(.11+.29*E0),fS=(.075+.12*e)/(.075+.12*E0);
 // Central sight line over the whole region
 let c=[0,0],w=[0,0];for(let i=0;i<4000;i++){const x=(i+.5)/4000,s=1-x**3,H=h.highShare(s,x,1,e),L=[h.lowShare(s,H),h.rimShare(s)];for(const k of [0,1]){c[k]!+=L[k]!;w[k]!+=3*x*x*L[k]!;}}
 console.log(n,'U',r.log10U.toFixed(2),'edge',e.toFixed(2),'\n now (cool star = lower U): N',r.n2.toFixed(2),'S',r.s2.toFixed(2),'\n grid at its own U: N',g[0]!.toFixed(2),'S thin',g[1]!.toFixed(2),'\n + star temperature: N',(g[0]!*fN).toFixed(2),'S with density',(g[1]!*fS*.72/1.05).toFixed(3),'\n + measured S/H:',(g[1]!*fS*.72/1.05*10**SH).toFixed(3),'\n + central slit: N',(g[0]!*fN*c[0]!/w[0]!).toFixed(2),'S',(g[1]!*fS*.72/1.05*10**SH*c[1]!/w[1]!).toFixed(3),'\n measured N',N,'S',S);
}
