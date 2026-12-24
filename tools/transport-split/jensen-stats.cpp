// One dust sample p for a step of length L (noise filtered to x L) against the noise's true mean m over the step.
//   w = 1 - E[m^2] / E[p^2]: attenuating by y + w y^2 / 2 instead of y = tau p makes the mean transmittance right to second order.
// Then the mean transmittance at smooth depths tau: true | one sample | corrected by w. jensen-stats <scene dir> <view> [lines]
#include "scene.hpp"
int main(int c,char**v){loadScene(v[1],v[2]);loadFrame(0);vt_load(0);auto P=u_dust_field;P.scale.z=0;P.scale.w=1;u_dust_field=P;double top=P.scale.x;uint sd=9;auto U=[&]{sd=sd*1664525u+1013904223u;return (sd>>8)*(1.f/16777216.f);};
 int N=c>3?atoi(v[3]):4000;const double T[5]={.25,.5,1,2,4};
 for(double x:{.03,.12,.5,1.})for(double l:{.03,.06,.125,.25,.5,1.,2.,4.}){double L=l,m2=0,p2=0,m1=0,p1=0,cv=0;std::vector<double>ms,ps;const int K=128;double fine=std::min(L/K,x*L);
  for(int n=0;n<N;n++){float3 o=(float3{U(),U(),U()}*200.f-100.f),d;float z=2*U()-1,a=6.2831853f*U(),r=::sqrtf(1-z*z);d=float3{r*::cosf(a),r*::sinf(a),z};double m=0;for(int i=0;i<K;i++)m+=dust_pair((o+d*(float)((i+.5)/K*L))*(float)top,float2{(float)(fine*top),(float)(fine*top)}).x;m/=K;
   double p=dust_pair((o+d*(float)(U()*L))*(float)top,float2{(float)(x*L*top),(float)(x*L*top)}).x;m2+=m*m;p2+=p*p;cv+=(p-m)*(p-m);ms.push_back(m);ps.push_back(p);}
  double w=1-m2/p2;printf("filter %.2f L %.3f  w %.3f  rms(p-m)^2 %.2f |",x,L,w,cv/N);for(double t:T){double a=0,b=0,e=0;for(int i=0;i<N;i++){a+=std::exp(-t*ms[i]);double y=t*ps[i];b+=std::exp(-y);e+=std::exp(-(y+w*y*y/2));}printf(" %g: %.3f %.3f %.3f |",t,a/N,b/N,e/N);}printf("\n");fflush(stdout);}}
