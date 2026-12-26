const P='/src/';const S=await import(P+'makers/galaxy/spectra') as any,C=await import(P+'makers/galaxy/physics/cones') as any,H=await import(P+'makers/galaxy/scene/hii-clusters') as any,N=await import(P+'physics/nebular/lines').catch(()=>null) as any;
const {defaultSessionState}=await import('/src/session/renderer-session') as any;const st=defaultSessionState(256,256);const L=await import('/src/engine/camera/graph/looks') as any;const O=await import('/src/engine/camera/graph/observe') as any;
console.log(Object.keys(L),Object.keys(O).slice(0,40));
for(const set of [C.EYE_BANDS,C.EYE_HA_BANDS]){const obs={...st.obs,look:'signature',showAtRest:true,redshiftZ:0,bandIds:set};
 const g=S.nebularGroupLight(obs),rgb=(v:number[])=>{const X=C.CONE_XYZ.map((r:number[])=>r.reduce((a,b,i)=>a+b*v[i]!,0));const M=[[3.2406,-1.5372,-.4986],[-.9689,1.8758,.0415],[.0557,-.2040,1.0570]];const o=M.map(r=>r.reduce((a,b,i)=>a+b*X[i],0));const m=Math.max(...o);return o.map(x=>+(x/m).toFixed(2)).join(' ')+'  Y '+X[1].toPrecision(3);};
 const row=(i:number)=>[g[i],g[i+1],g[i+2]];console.log(set[0],'high',rgb(row(0)),'| mid',rgb(row(4)),'| low',rgb(row(8)),'| stars',rgb(row(12)));
 for(const [h,l] of [[1,1],[2,.5],[.2,1.5]])console.log('  mix',h,l,rgb([0,1,2].map(i=>g[i]*h+g[4+i]+g[8+i]*l)));}
const m=H.lineMix({q:1.38e52,ageMyr:1.34,logZ:0,massMsun:5e5,others:[]});console.log(m);
