namespace w{static inline float3 cross(float3 a,float3 b){return float3{a.y*b.z-a.z*b.y,a.z*b.x-a.x*b.z,a.x*b.y-a.y*b.x};}static inline float3 normalize(float3 a){return a/::sqrtf(a.x*a.x+a.y*a.y+a.z*a.z);}}
#include "sun.gen.hpp"
#include <cstdio>
#include <string>
#include <sstream>
#include <fstream>
using namespace w;
int main(int,char**v){std::ifstream f(v[1]);std::string l,k;std::vector<float4>P;struct Q{std::string k;std::vector<float>x;};std::vector<Q>q;while(std::getline(f,l)){std::istringstream s(l);s>>k;std::vector<float>x;double a;while(s>>a)x.push_back(a);if(k=="pole")P.push_back(float4{x[0],x[1],x[2],x[3]});else q.push_back({k,x});}
 for(auto&a:q)if(a.k=="star"){auto&x=a.x;sun.m=float3{x[1],x[2],x[3]};sun.rss=x[4];sun.seed=x[5];sun.t=x[6];sun.mm=x[7];sun.gran=x[8];sun.gran_rms=x[9];sun.gran_life=x[10];sun.super_=x[11];sun.t0=x[12];sun.tu=x[13];sun.tp=x[14];sun.bpeak=x[15];sun.qnet=x[16];}
 sun.poles=P.size();sun_poles=P.data();
 for(auto&a:q){auto&x=a.x;float3 p{x[0],x[1],x[2]};if(a.k=="noise"){auto c=sn_cells(p,77u,.37f);printf("noise %g %g %g %g %g %g %g\n",sn_noise(p,77u),sn_fbm(p,77u,4u,.6f),sn_ridge(p,77u,2u,.5f,1.f),c.e,c.d,c.id,c.phase);}
  if(a.k=="surface"){float3 n=normalize(p);auto b=sn_field(n);auto s=sun_surface(n,x[3]);printf("surface %.8g %.8g %.8g %.8g %.8g %.8g %.8g %.8g %.8g %.8g\n",b.x,b.y,b.z,s.t,s.fac,s.um,s.pen,sn_granules(n,x[3]).x,sn_network(n,.16f),s.relief);}}}
