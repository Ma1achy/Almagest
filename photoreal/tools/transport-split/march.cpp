// Runs the production march kernels (dust-volume-march.wgsl, transpiled) on captured scenes.
// march <scene dir> <view> <frame> <x:y:w:h;...> <out.f32> <setting...>      setting: name[,x=filter][,y=step scale][,j=first phase][,ph=phases][,w0..w7=walk parameters]
// out: per setting, per texel: tau r g b, then the counters below. Blocks snap to 16 x 2 tiles. NP=processes (default 1).
#include "scene.hpp"
#include <unistd.h>
#include <sys/mman.h>
#include <sys/wait.h>
static double halton(int i,int b){double f=1,r=0;for(;i>0;i/=b){f/=b;r+=f*(i%b);}return r;}
struct Set{std::string name;float x=.12f,y=1;int j=0,ph=1;float w[8]={};bool raw=false;int still=0;float cw=0;};
static Set parse(char*s){Set e;std::istringstream f(s);std::string k;std::getline(f,e.name,',');while(std::getline(f,k,',')){auto p=k.find('=');std::string a=k.substr(0,p);float v=atof(k.c_str()+p+1);if(a=="x")e.x=v;else if(a=="y")e.y=v;else if(a=="j")e.j=v;else if(a=="ph")e.ph=v;else if(a=="cw")e.cw=v;else if(a=="still")e.still=v;else if(a=="raw")e.raw=true;else if(a[0]=='w')e.w[a[1]-'0']=v;else{fprintf(stderr,"setting? %s\n",k.c_str());exit(1);}}return e;}
struct Px{Img*t;};static const int NC=8;
static void counts(double*c){long v[NC]={N_gamer_noise,N_stellar_emissivity,N_vt_gas_direct_with_heights,N_l_froxel,N_ks_interval,N_dust_shear,N_gamer_phi,N_vt_gas_at};for(int i=0;i<NC;i++)c[i]=v[i];}
int main(int c,char**v){if(c<7)return 1;loadScene(v[1],v[2]);loadFrame(atoi(v[3]));std::vector<std::array<int,4>>bl;{std::istringstream s(v[4]);std::string b;while(std::getline(s,b,';')){std::array<int,4>q;sscanf(b.c_str(),"%d:%d:%d:%d",&q[0],&q[1],&q[2],&q[3]);q[0]=q[0]/16*16;q[1]=q[1]/8*8;q[2]=(q[2]+15)/16*16;q[3]=(q[3]+1)/2*2;bl.push_back(q);}}
 std::vector<Set>es;for(int i=6;i<c;i++)es.push_back(parse(v[i]));const int SQ=getenv("SQ")?atoi(getenv("SQ")):0; /* mean squared light (1) or mean log light and mean T (2) in place of counters 4-6 */ size_t NP=getenv("NP")?atoi(getenv("NP")):1;
 int gx=(W2+15)/16,gy=(H2+1)/2;uint stride=gx*gy;band=uint4{0,(uint)H2,stride,(uint)W2};ks.data=(uint*)mmap(0,(size_t)(778*(size_t)stride)*4,3,MAP_PRIVATE|MAP_ANON|MAP_NORESERVE,-1,0);
 for(Img*t:{&out_a,&out_b,&out_d,&out_t,&prev_a,&prev_b,&prev_t}){t->w=W2;t->h=H2;t->p=(float4*)mmap(0,(size_t)W2*H2*16,3,MAP_PRIVATE|MAP_ANON|MAP_NORESERVE,-1,0);}
 struct T{int tx,ty;size_t o;int w;};std::vector<T>ts;size_t R=0;for(auto&b:bl){for(int y=0;y<b[3];y+=2)for(int x=0;x<b[2];x+=16)ts.push_back({(b[0]+x)/16,(b[1]+y)/2,R+(size_t)y*b[2]+x,b[2]});R+=(size_t)b[2]*b[3];}
 const size_t F=4+NC,NE=es.size();float*o=(float*)mmap(0,R*NE*F*4+64,3,MAP_SHARED|MAP_ANON,-1,0);std::vector<pid_t>kids;DvAcc base=u_acc;
 for(size_t p=0;p<NP;p++){pid_t k=NP>1?fork():0;if(k){kids.push_back(k);continue;}
  for(size_t i=p;i<ts.size();i+=NP){const T&t=ts[i];int row=t.ty/4*4;
   for(size_t e=0;e<NE;e++){const Set&s=es[e];std::vector<double>acc(32*F,0);
    for(int h=0;h<s.ph;h++){u_acc=base;if(!s.raw){int n=(s.j+h)+1;u_acc.jit=float4{(float)halton(n,5),(float)halton(s.still?s.still:n,2),(float)halton(s.still?s.still:n,3),1};u_acc.cfg.x=s.x;u_acc.cfg.y=s.y;u_acc.cfg.w=s.cw;}
     WALK_SET
     auto run=[&](auto f,int tx,int ty,auto&&each){for(int k=1;k<=32;k++){int li=k%32;reset_private();vt_loaded=0xFFFFFFFFu;f(tx,ty,li);each(li);}};
     int cls=0;for(int r=row;r<std::min(row+4,gy);r++){for(int li=31;li>=0;li--){if(li%8!=t.tx%8)continue;reset_private();vt_loaded=0xFFFFFFFFu;ks_classify(uint3{(uint)(t.tx/8),(uint)r,0},uint3{(uint)(li%8),(uint)(li/8),0},(uint)li);}if(r==t.ty)cls=ks.data[r*gx+t.tx];}
     reset_private();vt_loaded=0xFFFFFFFFu;ks_tail(uint3{(uint)t.tx,(uint)(row/4),0});
     for(int q=0;q<4;q++)ks.data[(1+q)*stride]=t.ty*gx+t.tx;
     for(int li=0;li<32;li++){int x=t.tx*16+li%16,y=t.ty*2+li/16;if(x<W2&&y<H2)out_t.p[(size_t)y*W2+x]=mk4f(0.f);}
     double c0[NC],c1[NC],cp[NC];counts(c0);
     run([&](int,int,int li){uint3 wg{0,0,0},l{(uint)li%16,(uint)li/16,0};if(cls==1)ks_light(wg,l,li);else if(cls==2)ks_dense1(wg,l,li);else if(cls==3)ks_denseN(wg,l,li);else if(cls==4)ks_prim(wg,l,li);},0,0,
      [&](int li){counts(c1);memcpy(cp,c0,sizeof cp);int x=t.tx*16+li%16,y=t.ty*2+li/16;if(x>=W2||y>=H2)return;float4 q=out_t.p[(size_t)y*W2+x];double*a=&acc[li*F];a[0]+=q.x;a[1]+=q.y;a[2]+=q.z;a[3]+=q.w;for(int m=0;m<NC;m++){a[4+m]+=c1[m]-c0[m];c0[m]=c1[m];}
       if(SQ){float l[3]={q.y,q.z,q.w};for(int m=0;m<3;m++)a[8+m]+=SQ==1?(double)l[m]*l[m]:std::log(std::max(l[m],1e-30f));for(int m=4;m<7;m++)a[4+m]-=c1[m]-cp[m];}});}
    for(int li=0;li<32;li++)for(size_t m=0;m<F;m++)o[((t.o+(li/16)*t.w+li%16)*NE+e)*F+m]=acc[li*F+m]/s.ph;}}
  if(NP>1)_exit(0);}
 for(pid_t k:kids){int st;waitpid(k,&st,0);if(st){fprintf(stderr,"worker failed %d\n",st);return 3;}}
 FILE*w=fopen(v[5],"wb");fwrite(o,4,R*NE*F,w);fclose(w);return 0;}
