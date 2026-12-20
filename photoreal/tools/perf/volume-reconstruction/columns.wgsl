// Reduced-grid guide, recurrent state and extinction knots. One dense invocation per sparse tile.
struct Data12 { moved:atomic<u32>, nearUsed:atomic<u32>, farUsed:atomic<u32>, traced:atomic<u32>, pool:array<f32> }
@group(3) @binding(1) var<storage,read_write> data12:Data12;
struct Column { lo:vec4f, hi:vec4f, z:vec2f }
fn dims()->vec2u{return textureDimensions(out_t);}
fn extent()->vec2u{return (dims()+1u)/2u;}
fn area(d:vec2u)->u32{return d.x*d.y;}
fn indexOf(p:vec2u,d:vec2u)->u32{return p.x+d.x*p.y;}
fn hist(p:vec2u,gen:u32)->u32{return 8u*(indexOf(p,extent())+gen*area(extent()));}
fn coarse(p:vec2u,gen:u32)->u32{return 16u*area(extent())+5u*(indexOf(p,extent())+gen*area(extent()));}
fn column15(p:vec2u)->u32{return 26u*area(extent())+12u*indexOf(p,dims());}
fn tiles()->vec2u{return (dims()+TILE-1u)/TILE;}
fn slot(p:vec2u)->u32{return column15(vec2u(0))+12u*area(dims())+8u*indexOf(p,tiles());}
fn put(i:u32,v:vec4f){data12.pool[i]=v.x;data12.pool[i+1u]=v.y;data12.pool[i+2u]=v.z;data12.pool[i+3u]=v.w;}
fn fetch12(i:u32)->vec4f{return vec4f(data12.pool[i],data12.pool[i+1u],data12.pool[i+2u],data12.pool[i+3u]);}
// camera.state = validity (0 reset, 1 moving, 2 identical guide inputs),
// sampling phase, translation magnitude, write generation. Never alias the
// previous generation. Invalidate on cuts and scene or lighting changes.
fn gen12()->u32{return u32(camera.state.w);}
fn readGuide(p:vec2u,gen:u32)->Column{
 let i=coarse(p,gen);
 return Column(fetch12(i),vec4f(0),vec2f(data12.pool[i+4u],0));
}
@compute @workgroup_size(8,8)
fn guide12(@builtin(global_invocation_id) g:vec3u){
 if(any(g.xy>=dims())){return;}
 guiding=true;
 let r=trace11(g,-1e20,1e20);
 let i=column15(g.xy);
 put(i,r.a);put(i+4u,r.b);put(i+8u,r.t);
 if(all(g.xy%2u==vec2u(0))){
   let dst=coarse(g.xy/2u,gen12());
   put(dst,r.t);
   let z=(dot(r.a+r.b,vec4f(1))-.5*(r.a.x+r.b.w))/7.+obs.screen_cfg.z;
   data12.pool[dst+4u]=z*r.t.x;
 }
}
fn mixCol(a:Column,b:Column,t:f32)->Column{return Column(mix(a.lo,b.lo,t),mix(a.hi,b.hi,t),mix(a.z,b.z,t));}
fn guideAt(p:vec2f,gen:u32)->Column{
 let q=clamp(.5*p-.5,vec2f(0),vec2f(extent()-1u));
 let a=vec2u(q);let b=min(a+1u,extent()-1u);let f=fract(q);
 return mixCol(mixCol(readGuide(a,gen),readGuide(vec2u(b.x,a.y),gen),f.x),
               mixCol(readGuide(vec2u(a.x,b.y),gen),readGuide(b,gen),f.x),f.y);
}
@compute @workgroup_size(16,2)
fn main(@builtin(global_invocation_id) g:vec3u){
 if(any(g.xy>=tiles())){return;}
 let tile=g.xy;
 let j=u32(camera.state.y);
 if((vt_frame.epoch.w & VT_FLAG_COUNT)!=0u){atomicAdd(&data12.traced,1u);}
 let k=dv_blue_index(tile,0u);
 let rank=(u_blue[k/8u][(k/2u)%4u]>>(16u*(k%2u)))&4095u;
 let phase=(j*5u+rank/(4096u/area(TILE)))%area(TILE);
 let site=min(dims()-1u,tile*TILE+vec2u(phase%8u,phase/8u));
 let uv=vec2f(site)+.5;
 let i=column15(site);
 let a=fetch12(i);let b=fetch12(i+4u);let t=fetch12(i+8u);
 let depth=array<f32,8>(a.x,a.y,a.z,a.w,b.x,b.y,b.z,b.w);
 dv_fr=dv_froxel_range();
 // Four equal optical intervals per seventh. Normalize to a unit
 // source function so the destination can apply its own path integral.
 var light=vec3f(0);var weight=vec3f(0);
 if(t.x>0.){
   let dt=t.x/28.;
   for(var j=0u;j<28u;j++){
     let k=j/4u;
     let z=mix(depth[k],depth[k+1u],(f32(j%4u)+.5)*.25);
     let w=exp(-obs.k_ext_flags.xyz*(dt*(f32(j)+.5)));
     light+=w*dv_froxel(uv,z);weight+=w;
   }
   if((vt_frame.epoch.w & VT_FLAG_COUNT)!=0u){atomicAdd(&vt_stats.samples,28u);}
 }
 let dst=slot(tile);
 put(dst,vec4f(t.x,light/max(weight,vec3f(1e-24))*obs.flux_cfg.y));
 put(dst+4u,vec4f(uv,t.x,t.z));
}
fn response(p:vec2f,tau:f32)->vec3f{
 let len=length(axis11(p));
 return dv_step_self(obs.k_ext_flags.xyz*tau)*tau/(len*len*len);
}
fn bilerp14(p:vec2f,base:u32)->vec4f{
 let q=clamp(p,vec2f(0),vec2f(extent()-1u));
 let a=vec2u(q);let b=min(a+1u,extent()-1u);let f=fract(q);
 let i=base+8u*indexOf(a,extent());let dx=8u*(b.x-a.x);let dy=8u*extent().x*(b.y-a.y);
 return mix(mix(fetch12(i),fetch12(i+dx),f.x),mix(fetch12(i+dy),fetch12(i+dx+dy),f.x),f.y);
}
@compute @workgroup_size(8,8)
fn resolve11(@builtin(global_invocation_id) g:vec3u){
 if(any(g.xy>=extent())){return;}
 let p=vec2f(g.xy)*2.+1.;
 let tile=vec2i((g.xy*2u)/TILE);
 let col=readGuide(g.xy,gen12());let guide=col.lo;
 var blur14=vec4f(0);var sharp=blur14;var wide=blur14;
 var sum=0.;var ws=0.;var ww=0.;var closest=100.;
 for(var k=0;k<9;k++){
   let q=tile+vec2i(k%3-1,k/3-1);
   if(any(q<vec2i(0))||any(q>=vec2i(tiles()))){continue;}
   let i=slot(vec2u(q));let site=fetch12(i+4u);let v=fetch12(i);
   let d2=dot(p-site.xy,p-site.xy)*64./f32(area(TILE));
   closest=min(closest,d2);
   let w=select(0.,exp(-.03*d2),v.x>0.);
   let edge=abs(guide.x-site.z)+abs(guide.z-site.w)/max(1e-10,guide.z+site.w);
   let sw=w/(1.+d2)*exp(-min(5.,edge));
   let bw=sqrt(w);
   blur14+=w*v;sharp+=sw*v;wide+=bw*v;sum+=w;ws+=sw;ww+=bw;
 }
 // Current Gaussian, edge-weighted sharp and broad spatial estimates.
 let x0=blur14/max(sum,1e-24);let x1=sharp/max(ws,1e-24);let x2=wide/max(ww,1e-24);
 let z=col.z.x/max(1e-12,guide.x);
 // Use the guide centroid for both state vectors. No direction-only reuse.
 let rel=camera_eye_world_3d(obs)-camera.eye.xyz+axis11(p)*z;
 let old=project11(rel);let uv=old*.5-.5;
 let valid=camera.state.x>0. && z>0. && dot(rel,camera.r2.xyz)<0. && all(uv>=vec2f(0)) && all(uv<=vec2f(extent()-1u));
 let prev=guideAt(old,1u-gen12()).lo;
 let dt=abs(guide.x-prev.x);let dl=abs(guide.z-prev.z)/max(1e-10,guide.z+prev.z);
 let conf=select(0.,exp(-.4*dt-dl),valid);
 let mv=select(vec2f(0),.5*(old-p),valid);
 let meta14=vec4f(mv,conf,min(1.,closest/32.));
 let src=hist(vec2u(0),1u-gen12());
 let last=bilerp14(uv,src);let hidden=bilerp14(uv,src+4u);
 let scale=max(1e-10,x0.z+x1.z+x2.z);
 // The predictor mixes the three current columns and the warped last output.
 let f0=clamp(vec4f(guide.x*.25,x0.x*.25,(guide.z-x0.z)/scale,(x1.z-x2.z)/scale),vec4f(-2),vec4f(2));
 let f1=vec4f(meta14.w,min(1.,length(mv)*.125),conf,f32(TILE.y)*.125);
 let f2=conf*clamp(vec4f(last.x-x0.x,(last.z-x0.z)/scale,log(1.+last.z)*.2,log(1.+x0.z)*.2),vec4f(-2),vec4f(2));
 let f3=conf*hidden;
 let dst=hist(g.xy,gen12());
 if(DUMP && all(g.xy>=vec2u(312,196)) && all(g.xy<vec2u(440,276))){
   let o=20u*area(dims())+24u*indexOf(g.xy-vec2u(312,196),vec2u(128,80));
   put(o,guide);put(o+4u,meta14);put(o+8u,x0);put(o+12u,x1);put(o+16u,x2);
   put(o+20u,vec4f(0,response(p,guide.x)));
 }
 /*NET*/
}
@compute @workgroup_size(8,8)
fn kernel14(@builtin(global_invocation_id) g:vec3u){
 if(any(g.xy>=dims())){return;}
 let q=vec2f(g.xy)*.5-.25;
 let i=column15(g.xy);
 let v=fetch12(i+8u);
 let light=bilerp14(q,hist(vec2u(0),gen12())).yzw;
 write11(g.xy,fetch12(i),fetch12(i+4u),v+vec4f(0,light*response(vec2f(g.xy)+.5,v.x)));
}
