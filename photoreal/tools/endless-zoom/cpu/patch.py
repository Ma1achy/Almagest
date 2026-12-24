"""patch.py SKY.cpp OUT.cpp: one-world's CPU sky with the endless zoom's march (docs/endless-zoom.md, section 3).

Kept as a patch, so that the galaxy, its stars and its nebulae are one-world's to the letter. What changes:
 1 a view may carry an aim: distance D along the axis, the galaxy point there and its noise anchor, both made in doubles;
 2 the last stretch, from D - near to the far edge, is marched about that origin (offset * D + direction * s);
 3 its steps grow away from the target on both sides, not from the eye, or a far target would be marched too coarsely;
 4 the stretch before it is marched for a coarse grid of rays and read between them: light, depth and depth knots;
 5 counts of steps for both, and the column of the foreground alone (FORE=1) for the structure function.
"""
import sys
s = open(sys.argv[1]).read()
def r(a, b, n=1):
    global s
    if s.count(a) != n: raise SystemExit(f'{s.count(a)} x {a[:90]}')
    s = s.replace(a, b)
# the anchor rows change from stretch to stretch, so every worker needs its own tables
r('T=shared<float4>(tb.size()/4);', 'T=(float4*)aligned_alloc(64,(tb.size()*4+63)/64*64);')
r('VtSystem*sy=shared<VtSystem>(1);', 'VtSystem*sy=(VtSystem*)aligned_alloc(64,(sizeof(VtSystem)+63)/64*64);memset((void*)sy,0,sizeof(VtSystem));')
r('sy->local_from_view[3]=eye;', '''sy->local_from_view[3]=eye;
  const bool aimed=q.count("aim")>0;const float D=aimed?g("aim"):0,NEAR=aimed?g("near"):0;const int FG=aimed?(int)g("fore"):0;const float3 aimAt=aimed?float3{g("aimAt"),g("aimAt",1),g("aimAt",2)}:eye;
  vector<float>an2;if(aimed)an2=rf(N+".aim.f32");const float3 eye0=eye;const int AR=12+(int)g("anchorRow");
  // one stretch's origin: the smooth fields' point, the noise's anchor
  auto origin=[&](bool target){sy->local_from_view[3]=target?aimAt:eye0;const auto&A=target?an2:an;memcpy((void*)(T+AR),A.data(),A.size()*4);vt_loaded=0xffffffffu;vt_load(0);};''')
r('auto march=[&](float3 dir,float jit,float*tk,float&steps){', '''// SLAB=a:b: only what lies a to b parsecs behind the target, with nothing in front (near_far.py)
  float SLAB[2]={0,0};if(getenv("SLAB"))sscanf(getenv("SLAB"),"%f:%f",SLAB,SLAB+1);
  // part 0: the whole ray from the eye; 1: up to D - NEAR; 2: from there on, about the target. ox, oy: offsets in the tangent plane
  auto march=[&](float3 dir,float jit,float*tk,float&steps,int part,float ox,float oy,const float*from,float*to){
   const float B=part==2?D:0;const float3 eye=part==2?aimAt+rt*(ox*D)+up*(oy*D):eye0;const float3 lat=part==2?rt*(ox*D)+up*(oy*D):float3{0,0,0};''')
r('ray.o=float3{0,0,0};ray.d=dir;ray.t0=0;', 'ray.o=lat;ray.d=dir;ray.t0=0;')
r('ray.fp0=0;', 'ray.fp0=fpr*B;')
r('float tv=0;int kn=0;auto knots=[&](float t,float tv){float x=t<=0?-1:', 'float tv=0;int kn=0;if(from){for(int c=0;c<4;c++)em[c]=from[c];tv=from[4];tr=w::exp(-w::min(OPT[0]*tv,mk4f(60.f)));while(kn<KN&&expf(kn0+(kn1-kn0)*kn/(KN-1))<=D-NEAR){tk[kn]=from[5+kn];kn++;}}auto knots=[&](float t,float tv){t+=B;float x=t<=0?-1:')
r('float ta=0,tb_=1e9;', 'float ta=part==2?-NEAR:0,tb_=part==1?D-NEAR:1e9;if(part==2&&SLAB[1]>SLAB[0]){ta=std::max(ta,SLAB[0]/PC);tb_=SLAB[1]/PC;em=float4{0,0,0,0};tr=float4{1,1,1,1};tv=0;}')
r('if(tb_<=ta){while(kn<KN)tk[kn++]=0;return em;}', 'if(tb_<=ta){while(kn<KN)tk[kn++]=tv;if(to){for(int c=0;c<4;c++)to[c]=em[c];to[4]=tv;}return em;}')
r('R=p[17]+4*fpr*std::max(b,0.f);if(d2<R*R&&b+R>0)', 'R=p[17]+4*fpr*std::max(b+B,0.f);if(d2<R*R&&b+R>ta)')
r('s1=tb_;int cnt=0;', 's1=tb_;const float te=t+B;const float hop=std::max(te*.35f,20/PC);int cnt=0;')
r('if(list[i].first>std::max(t*1.35f,t+20/PC)){', 'if(list[i].first>t+hop){')
r('float R=p[17]+4*fpr*t;', 'float R=p[17]+4*fpr*te;')
r('s1=std::min(s1,std::max(t*1.35f,t+20/PC));', 's1=std::min(s1,t+hop);')
r('float fp=fpr*t,st=std::max(std::min(std::max(.07f*t,.5f/PC)', 'float fp=fpr*(t+B),st=std::max(std::min(std::max(.07f*(part==2?fabsf(t):t),.5f/PC)')
r('float tm=t+jit*dt;float3 at=dir*tm,p=eye+at;', 'float tm=t+jit*dt;float3 at=lat+dir*tm,p=(part==2?aimAt:eye0)+at;')
r('leftOf(sl.y,limit*tm*tm)', 'leftOf(sl.y,limit*(tm+B)*(tm+B))')
r('while(kn<KN)tk[kn++]=tv;return em;};', '''while(kn<KN)tk[kn++]=tv;if(to){for(int c=0;c<4;c++)to[c]=em[c];to[4]=tv;}return em;};
  // the foreground of a narrow view, on a coarse grid that reaches the picture's edges; several rays a node hold its mean
  constexpr int FN=5+KN;float*fore=nullptr,*fst=nullptr;if(FG){fore=shared<float>((size_t)FG*FG*FN);fst=shared<float>(FG*FG);par(FG*FG,[&](int id){origin(false);int fx=id%FG,fy=id/FG;float acc[FN]={0},st=0;const int M=8;
    for(int m=0;m<M;m++){float u=FG>1?(fx+fr(m*.7548777f+.5f)-.5f)/(FG-1)-.5f:fr(m*.7548777f+.5f)-.5f,v=FG>1?(fy+fr(m*.5698403f+.5f)-.5f)/(FG-1)-.5f:fr(m*.5698403f+.5f)-.5f,ox=u*W*k,oy=-v*H*k,tk[KN],to[5];float3 d=normalize(fw+rt*ox+up*oy);march(d,(m+.5f)/M,tk,st,1,ox,oy,nullptr,to);for(int j=0;j<5;j++)acc[j]+=to[j]/M;for(int j=0;j<KN;j++)acc[5+j]+=tk[j]/M;}
    memcpy(fore+(size_t)id*FN,acc,sizeof acc);fst[id]=st/M;});
   double a=0,b=0,c=0;for(int i=0;i<FG*FG;i++){a+=fore[(size_t)i*FN+4];b+=fore[(size_t)i*FN+4]*fore[(size_t)i*FN+4];c+=fst[i];}a/=FG*FG;b/=FG*FG;fprintf(stderr,"%s: foreground %d rays x 8, %.0f steps a ray, depth %.4f +- %.5f, %.1f s\\n",N.c_str(),FG*FG,c/(FG*FG),a,sqrt(std::max(0.,b-a*a)),now()-t1);}
  if(getenv("FORE")){std::ofstream(N+".fore.f32",std::ios::binary).write((char*)fore,(size_t)FG*FG*FN*4);continue;}''')
r('par(h,[&](int y){vt_loaded=0xffffffffu;vt_load(0);for(', 'par(h,[&](int y){origin(aimed);for(')
r('float3 d=normalize(fw+rt*((x+jx-.5f*W/sub)*kl)-up*((y+jy-.5f*H/sub)*kl));e+=march(d,ja,tk,s);', '''float ox=(x+jx-.5f*W/sub)*kl,oy=-(y+jy-.5f*H/sub)*kl;float3 d=normalize(fw+rt*ox+up*oy);
     if(!aimed)e+=march(d,ja,tk,s,0,0,0,nullptr,nullptr);else{float F[FN];float u=FG>1?std::min(std::max((x+jx)/w*(FG-1),0.f),FG-1.001f):0,v=FG>1?std::min(std::max((y+jy)/h*(FG-1),0.f),FG-1.001f):0;int i0=(int)u,j0=(int)v,i1=FG>1?i0+1:0,j1=FG>1?j0+1:0;float a1=u-i0,b1=v-j0;
      for(int m=0;m<FN;m++)F[m]=(fore[(j0*FG+i0)*FN+m]*(1-a1)+fore[(j0*FG+i1)*FN+m]*a1)*(1-b1)+(fore[(j1*FG+i0)*FN+m]*(1-a1)+fore[(j1*FG+i1)*FN+m]*a1)*b1;e+=march(d,ja,tk,s,2,ox,oy,F,nullptr);}''')
# light without stars and the dust's depth knots, at the rays' own size: stars are drawn live over them, a point at every zoom
r('if(q.count("tau")){', 'std::ofstream(N+".gas.f32",std::ios::binary).write((char*)img,(size_t)w*h*16);if(true){')
open(sys.argv[2], 'w').write(s)
