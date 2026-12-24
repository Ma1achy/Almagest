// Capture the march's inputs for the CPU harness. args: views [[scene, pose, survey|null, frames]]
const put=async(n,u8)=>{let b='';const C=3<<18;for(let o=0,k=0;o<u8.length;o+=C,k++){const s=u8.subarray(o,o+C);b='';for(let j=0;j<s.length;j+=32768)b+=String.fromCharCode.apply(null,s.subarray(j,j+32768));await window.__put(n,btoa(b),k)}}
const BPP={rgba32float:16,rgba16float:8,r16float:2,r32float:4,rgba8unorm:4}
async function buf(b,max){const z=Math.min(b.size,max??b.size),r=dev.createBuffer({size:z,usage:9}),e=dev.createCommandEncoder();e.copyBufferToBuffer(b,0,r,0,z);Q.submit([e.finish()]);await r.mapAsync(1);const a=new Uint8Array(r.getMappedRange()).slice();r.destroy();return a}
async function tex(t){const p=BPP[t.format];if(!p)throw Error(t.format+' '+t.label);const parts=[],dims=[]
 for(let m=0;m<t.mipLevelCount;m++){const w=Math.max(1,t.width>>m),h=Math.max(1,t.height>>m),z=t.dimension==='3d'?Math.max(1,t.depthOrArrayLayers>>m):t.depthOrArrayLayers,pi=Math.ceil(w*p/256)*256
  const r=dev.createBuffer({size:pi*h*z,usage:9}),e=dev.createCommandEncoder();e.copyTextureToBuffer({texture:t,mipLevel:m},{buffer:r,bytesPerRow:pi,rowsPerImage:h},[w,h,z]);Q.submit([e.finish()]);await r.mapAsync(1)
  const a=new Uint8Array(r.getMappedRange()),o=new Uint8Array(w*p*h*z);for(let y=0;y<h*z;y++)o.set(a.subarray(y*pi,y*pi+w*p),y*w*p);r.destroy();parts.push(o);dims.push([w,h,z])}
 const n=parts.reduce((s,x)=>s+x.length,0),o=new Uint8Array(n);let k=0;for(const x of parts){o.set(x,k);k+=x.length}
 return{a:o,meta:{format:t.format,dims,layers:t.dimension!=='3d'}}}
const hash=a=>{let h=0;const u=new Uint32Array(a.buffer,0,a.byteLength>>2);for(let i=0;i<u.length;i++)h=Math.imul(h^u[i],16777619);return h>>>0}
for(const[S,first,survey,N]of args.views){
 const T=survey?`${S}_${survey}`:S,st=await scene(S,survey);st.obs.exposureProgram='Auto'
 v.setCamera(st.flight[first]);await settle(st,st.flight[first]);await d.whenBuilt();for(let i=0;i<30;i++){frame(st,st.flight[first]);await idle()}
 const meta={scene:S,survey,pose:first,frames:[],tex:{}}
 for(let i=0;i<N;i++){
  d.lastMarch='';const px=frameAndGrab(st,st.flight[first+i]);await idle()
  const g=d.marchBgs[0].__e,vg=d.vt.bindGroup().__e,f={acc:d.accFrames,bands:d.bandCount,vtv:d.vt.version}
  for(const[k,n]of[[0,'obs'],[1,'clips'],[26,'acc']])await put(`${T}.${i}.${n}`,await buf(g.get(k).buffer))
  await put(`${T}.${i}.systems`,await buf(vg.get(0).buffer));await put(`${T}.${i}.frame`,await buf(vg.get(6).buffer))
  let x=await tex(g.get(32).__tex);meta.tex.froxel=x.meta;await put(`${T}.${i}.froxel`,x.a)
  for(const[k,n]of[[1,'nodes'],[2,'prims'],[3,'tables']]){const a=await buf(vg.get(k).buffer);f[n]=hash(a);if(!i)await put(`${T}.${n}`,a);else if(f[n]!==meta.frames[0][n]){log('changed',T,n,i);await put(`${T}.${i}.${n}`,a)}}
  if(!i){for(const[k,n]of[[6,'sed'],[10,'peak'],[31,'blue']])await put(`${T}.${n}`,await buf(g.get(k).buffer))
   for(const[k,n,b]of[[20,'star',g],[8,'c1',vg],[16,'lut',vg],[22,'gas',vg]]){x=await tex(b.get(k).__tex);meta.tex[n]=x.meta;await put(`${T}.${n}`,x.a)}
   const o=await tex(d.mean[2]);meta.tex.out=o.meta;await put(`${T}.out`,o.a);await put(`${T}.rgba`,new Uint8Array(px.buffer))}
  meta.frames.push(f)}
 await put(`${T}.meta.json`,new TextEncoder().encode(JSON.stringify(meta)));log('dumped',T,meta)
}
