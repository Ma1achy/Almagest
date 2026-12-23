// Two generations of full-grid residuals and half-linear-size guide.
// Each column stores V optical depth and the observed three-band contribution.
struct Data12 { moved:atomic<u32>, nearUsed:atomic<u32>, farUsed:atomic<u32>, traced:atomic<u32>, pool:array<f32> }
@group(3) @binding(1) var<storage,read_write> data12:Data12;
struct Column { lo:vec4f, hi:vec4f, z:vec2f }
fn dims()->vec2u{return textureDimensions(out_t);}
fn extent()->vec2u{return (dims()+1u)/2u;}
fn area(d:vec2u)->u32{return d.x*d.y;}
fn indexOf(p:vec2u,d:vec2u)->u32{return p.x+d.x*p.y;}
fn hist(p:vec2u,gen:u32)->u32{return 8u*(indexOf(p,dims())+gen*area(dims()));}
fn coarse(p:vec2u,gen:u32)->u32{return 16u*area(dims())+10u*(indexOf(p,extent())+gen*area(extent()));}
fn slot(p:vec2u)->u32{return 16u*area(dims())+20u*area(extent())+20u*indexOf(p,(dims()+SIDE-1u)/SIDE);}
fn put(i:u32,v:vec4f){data12.pool[i]=v.x;data12.pool[i+1u]=v.y;data12.pool[i+2u]=v.z;data12.pool[i+3u]=v.w;}
fn fetch12(i:u32)->vec4f{return vec4f(data12.pool[i],data12.pool[i+1u],data12.pool[i+2u],data12.pool[i+3u]);}
fn gen12()->u32{return u32(camera.state.w);}
fn readGuide(p:vec2u,gen:u32)->Column{
 let i=coarse(p,gen);
 return Column(fetch12(i),fetch12(i+4u),vec2f(data12.pool[i+8u],data12.pool[i+9u]));
}
@compute @workgroup_size(8,8)
fn guide12(@builtin(global_invocation_id) g:vec3u){
 if(any(g.xy>=extent())){return;}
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
   for(var j=1u;j<=12u;j++){
     let f=f32(j)/12.;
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
 put(i,col.lo);put(i+4u,col.hi);data12.pool[i+8u]=col.z.x;data12.pool[i+9u]=col.z.y;
}
fn mixCol(a:Column,b:Column,t:f32)->Column{return Column(mix(a.lo,b.lo,t),mix(a.hi,b.hi,t),mix(a.z,b.z,t));}
fn guideAt(p:vec2f,gen:u32)->Column{
 let q=clamp(.5*p-.5,vec2f(0),vec2f(extent()-1u));
 let a=vec2u(q);let b=min(a+1u,extent()-1u);let f=fract(q);
 return mixCol(mixCol(readGuide(a,gen),readGuide(vec2u(b.x,a.y),gen),f.x),
               mixCol(readGuide(vec2u(a.x,b.y),gen),readGuide(b,gen),f.x),f.y);
}
// Rotate one donor among four 4x4 tiles. Only move its ray on a variance contrast.
fn variance(p:vec2u)->f32{
 var mean=vec2f(0);var sq=mean;
 for(var j=0u;j<4u;j++){
   let k=hist(p*SIDE+vec2u(j%2u,j/2u)*(SIDE-1u),1u-gen12());
   let a=fetch12(k)+fetch12(k+4u);
   let v=vec2f(a.x,log(1.+abs(a.z)*1e10)*sign(a.z));
   mean+=v;sq+=v*v;
 }
 return dot(max(sq-.25*mean*mean,vec2f(0)),vec2f(1,.03));
}
@compute @workgroup_size(16,2)
fn main(@builtin(global_invocation_id) g:vec3u){
 let tiles=(dims()+SIDE-1u)/SIDE;
 if(any(g.xy>=tiles)){return;}
 var tile=g.xy;
 let block=tile/2u*2u;
 let j=u32(camera.state.y);
 var extra=0u;
 if(ADAPT && (!ANCHOR || u_acc.jit.w==1.) && camera.state.x>0. && all((block+2u)*SIDE<=dims()) && all(tile%2u==vec2u(j%2u,(j/2u)%2u))){
   var best=variance(tile)*2.+.01;
   for(var k=0u;k<4u;k++){
     let other=block+vec2u(k%2u,k/2u);
     let score=variance(other);
     if(score>best){tile=other;best=score;extra=7u;}
   }
 }
 if((vt_frame.epoch.w & VT_FLAG_COUNT)!=0u){
   atomicAdd(&data12.traced,1u);
   if(extra>0u){atomicAdd(&data12.moved,1u);}
 }
 let k=dv_blue_index(tile,0u);
 let rank=(u_blue[k/8u][(k/2u)%4u]>>(16u*(k%2u)))&4095u;
 let phase=(j*5u+rank/(4096u/(SIDE*SIDE))+extra)%(SIDE*SIDE);
 let site=min(dims()-1u,tile*SIDE+vec2u(phase%SIDE,phase/SIDE));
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
 put(i+8u,front12-a.lo);put(i+12u,r.t-front12-a.hi);
 put(i+16u,vec4f(uv,r.t.x,f32(extra)));
}
fn residualAt(p:vec2f,layer:u32)->vec4f{
 let q=clamp(p-.5,vec2f(0),vec2f(dims()-1u));
 let a=vec2u(q);let b=min(a+1u,dims()-1u);let f=fract(q);let gen=1u-gen12();
 return mix(mix(fetch12(hist(a,gen)+layer),fetch12(hist(vec2u(b.x,a.y),gen)+layer),f.x),
            mix(fetch12(hist(vec2u(a.x,b.y),gen)+layer),fetch12(hist(b,gen)+layer),f.x),f.y);
}
fn rectify(p:vec2f,z:f32,layer:u32,cur:vec4f,col:Column,blend:f32)->vec4f{
 if(camera.state.x==0. || z<=0.){return cur;}
 let rel=camera_eye_world_3d(obs)-camera.eye.xyz+axis11(p)*z;
 let old=project11(rel);
 if(any(old<vec2f(0))||any(old>=vec2f(dims()))||dot(rel,camera.r2.xyz)>=0.){return cur;}
 let prev=guideAt(old,1u-gen12());
 let a=select(col.lo,col.hi,layer!=0u);
 let b=select(prev.lo,prev.hi,layer!=0u);
 let dt=abs(a.x-b.x)+select(0.,abs(col.lo.x-prev.lo.x),layer!=0u);
 let dl=abs(a.z-b.z)/max(1e-24,a.z+b.z);
 let conf=exp(-2.*dt-3.*dl);
 if((vt_frame.epoch.w & VT_FLAG_COUNT)!=0u && blend*conf>.25){
   if(layer==0u){atomicAdd(&data12.nearUsed,1u);}else{atomicAdd(&data12.farUsed,1u);}
 }
 return mix(cur,residualAt(old,layer),blend*conf);
}
@compute @workgroup_size(8,8)
fn resolve11(@builtin(global_invocation_id) g:vec3u){
 if(any(g.xy>=dims())){return;}
 let p=vec2f(g.xy)+.5;
 let tile=vec2i(g.xy/SIDE);
 let col=guideAt(p,gen12());
 var a=vec4f(0);var b=a;var l=a;var h=a;var mass=0.;var sum=0.;var closest=100.;
 for(var k=0;k<9;k++){
   let q=tile+vec2i(k%3-1,k/3-1);
   if(any(q<vec2i(0))||any(q>=vec2i((dims()+SIDE-1u)/SIDE))){continue;}
   let i=slot(vec2u(q));
   let r=fetch12(i+16u);
   let d2=dot(p-r.xy,p-r.xy);
   closest=min(closest,d2);
   // Sharper interpolation favours sampled sites, with a finite support fallback.
   let w=select(exp(-.105*d2*(16./f32(SIDE*SIDE))),exp(-.16*d2)/(.025+d2),ANCHOR);
   l+=fetch12(i+8u)*w;h+=fetch12(i+12u)*w;sum+=w;
   let m=w*r.z;mass+=m;a+=m*fetch12(i);b+=m*fetch12(i+4u);
 }
 l/=sum;h/=sum;a/=max(mass,1e-24);b/=max(mass,1e-24);
 let fallback=(dot(a+b,vec4f(1))-.5*(a.x+b.w))/7.+obs.screen_cfg.z;
 let z=select(fallback,(col.z.x+col.z.y)/max(1e-12,col.lo.x+col.hi.x),col.lo.x+col.hi.x>.001);
 let depths=select(vec2f(z),col.z/max(vec2f(1e-12),vec2f(col.lo.x,col.hi.x)),vec2f(col.lo.x,col.hi.x)>vec2f(select(1e30,.001,SPLIT)));
 var weight=select(.78-.26*exp(-closest),0.,u_acc.jit.w<1.);
 if(ANCHOR){
   weight=.93*(1.-exp(-.56*closest));
   // In a hold each site receives one direct update every 16 phases.
   if(u_acc.jit.w<1. && camera.state.x>0.){
     weight=0.;
     if(closest>0.){
       let k=hist(g.xy,1u-gen12());l=fetch12(k);h=fetch12(k+4u);
     }
   }
 }
 if(weight>0.){
   l=rectify(p,depths.x,0u,l,col,weight);
   h=rectify(p,depths.y,4u,h,col,weight);
 }
 let i=hist(g.xy,gen12());put(i,l);put(i+4u,h);
 write11(g.xy,a,b,max(vec4f(0),col.lo+col.hi+l+h));
}
