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
fn knots14(p:vec2u)->u32{return 26u*area(extent())+8u*indexOf(p,extent());}
fn tiles()->vec2u{return (dims()+TILE-1u)/TILE;}
fn slot(p:vec2u)->u32{return 34u*area(extent())+16u*indexOf(p,tiles());}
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
 if(any(g.xy>=extent())){return;}
 let dst=coarse(g.xy,gen12());
 if(camera.state.x==2.){
   let old=readGuide(g.xy,1u-gen12());
   put(dst,old.lo);data12.pool[dst+4u]=old.z.x;return;
 }
 guiding=true;
 let xy=vec2f(g.xy)*2.+1.;
 let dir=axis11(xy);
 let eye=obs.screen_cfg.z*obs.cam_r2.xyz; // world points are offsets from the camera origin
 let len=length(dir);
 let shift=obs.screen_cfg.z;
 dv_fr=dv_froxel_range();
 world_direction=dir;
 var start=1e20;var end=-1e20;
 for(var s=0u;s<vt_frame.epoch.z;s++){
   let sy=vt_systems[s];let o=vt_to_local(s,eye);
   let d=vt_dir_to_local(s,dir);
   let inv=1./select(d,vec3f(1e-12),abs(d)<vec3f(1e-12));
   let a=(sy.aabb_lo.xyz-o)*inv;let b=(sy.aabb_hi.xyz-o)*inv;
   let lo=min(a,b);let hi=max(a,b);
   let t0=max(obs.reserved0.z,max(lo.x,max(lo.y,lo.z)));
   let t1=min(hi.x,min(hi.y,hi.z));
   if(t1>t0){start=min(start,t0);end=max(end,t1);}
 }
 var col:Column;
 if(end>start){
   var t=start;
   for(var j=1u;j<=5u;j++){
     let f=f32(j)/5.;
     let next=mix(start,end,f*f);
     let mid=.5*(t+next);
     let p=eye+mid*dir;
     let ds=len*(next-t);t=next;
     var span:VtSpan;
     for(var s=0u;s<vt_frame.epoch.z;s++){
       let root=vt_root_node(s,vt_to_local(s,p));
       if(root!=VT_NONE){span.sys[span.n]=s;span.node[span.n]=root;span.n++;}
     }
     let fp=max(.04*ds,4.*len*mid/obs.reserved0.y);
     let x=vt_sample(span,p,fp,VT_DUST);
     let k=dot(x.kappa,vec4f(1))+x.kappa_clumped+x.kappa_halo;
     let tau=k*ds*obs.flux_cfg.w;
     let rate=obs.k_ext_flags.xyz;
     let e=(star_emis(p,fp)+dv_froxel(xy,mid-shift)*k)*ds;
     let v=vec4f(tau,exp(-rate*(col.lo.x+col.hi.x))*dv_step_self(rate*tau)*e*(obs.flux_cfg.y/(len*len*len)));
     if(mid*len<4.2){col.lo+=v;col.z.x+=mid*tau;}else{col.hi+=v;col.z.y+=mid*tau;}
   }
 }
 let i=coarse(g.xy,gen12());
 put(i,col.lo+col.hi);data12.pool[i+4u]=col.z.x+col.z.y;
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
 let a=guideAt(uv,gen12());
 let b=guideAt(uv+vec2f(2,0),gen12());
 let c=guideAt(uv+vec2f(0,2),gen12());
 let v=a.lo+a.hi;
 let grad=max(abs(v-b.lo-b.hi),abs(v-c.lo-c.hi));
 smooth12=grad.x<.06 && grad.z<.1*abs(v.z)+1e-25;
 let r=trace11(vec3u(site,0),-1e20,1e20);
 let i=slot(g.xy);
 put(i,r.a);put(i+4u,r.b);
 put(i+8u,r.t);put(i+12u,vec4f(uv,a.lo.x,a.lo.z));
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
 var a=vec4f(0);var b=a;var blur14=a;var sharp=a;var wide=a;
 var mass=0.;var sum=0.;var ws=0.;var ww=0.;var closest=100.;
 for(var k=0;k<9;k++){
   let q=tile+vec2i(k%3-1,k/3-1);
   if(any(q<vec2i(0))||any(q>=vec2i(tiles()))){continue;}
   let i=slot(vec2u(q));let site=fetch12(i+12u);let v=fetch12(i+8u);
   let d2=dot(p-site.xy,p-site.xy)*64./f32(area(TILE));
   closest=min(closest,d2);
   let w=exp(-.03*d2);
   let edge=abs(guide.x-site.z)+abs(guide.z-site.w)/max(1e-10,guide.z+site.w);
   let sw=w/(1.+d2)*exp(-min(5.,edge));
   let bw=sqrt(w);
   blur14+=w*v;sharp+=sw*v;wide+=bw*v;sum+=w;ws+=sw;ww+=bw;
   let m=w*v.x;mass+=m;a+=m*fetch12(i);b+=m*fetch12(i+4u);
 }
 a/=max(1e-24,mass);b/=max(1e-24,mass);
 let ki=knots14(g.xy);put(ki,a);put(ki+4u,b);
 // Current Gaussian, edge-weighted sharp and broad spatial estimates.
 let x0=blur14/max(sum,1e-24);let x1=sharp/max(ws,1e-24);let x2=wide/max(ww,1e-24);
 let fallback=(dot(a+b,vec4f(1))-.5*(a.x+b.w))/7.+obs.screen_cfg.z;
 let z=select(fallback,col.z.x/max(1e-12,guide.x),guide.x>.001);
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
 /*NET*/
}
@compute @workgroup_size(8,8)
fn kernel14(@builtin(global_invocation_id) g:vec3u){
 if(any(g.xy>=dims())){return;}
 let q=vec2f(g.xy)*.5-.25;
 let ki=knots14(vec2u(0));
 write11(g.xy,bilerp14(q,ki),bilerp14(q,ki+4u),bilerp14(q,hist(vec2u(0),gen12())));
}
