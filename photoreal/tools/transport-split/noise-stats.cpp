// Statistics of the dust noise alone, for the mean transmittance of an unresolved step (vt_dust_closure).
// For a filter footprint fp (units of the top period, noise frame): relative variance of the true mean over a length L about the filtered value,
//   V(fp, L) ~ 1 / (1/Vp + L/A):  Vp at a point, A the variance length. Seeds fixed; needs only the tables of any captured view.
#include "scene.hpp"
int main(int c,char**v){loadScene(v[1],v[2]);loadFrame(0);vt_load(0);auto P=u_dust_field;P.scale.z=0;P.scale.w=1;u_dust_field=P;double top=P.scale.x;uint sd=9;auto U=[&]{sd=sd*1664525u+1013904223u;return (sd>>8)*(1.f/16777216.f);};
 int N=c>3?atoi(v[3]):300;
 printf("fp/top     Vp       A/top   | V at L = 1/4 .. 64 filtered periods (2 fp), fit in brackets\n");
 for(int e=2;e<=12;e++){double fp=std::exp2(-e),fine=fp/16;const int K=4096;double h=fp/8;std::vector<double>S(9,0),W(9,0);double p2=0,pw=0;
  for(int n=0;n<N;n++){float3 o=(float3{U(),U(),U()}*200.f-100.f),d;float z=2*U()-1,a=6.2831853f*U(),r=::sqrtf(1-z*z);d=float3{r*::cosf(a),r*::sinf(a),z};static std::vector<double>F(K+1),G(K+1);F[0]=G[0]=0;
   for(int i=0;i<K;i++){float3 q=(o+d*(float)(i*h))*(float)top;auto pr=dust_pair(q,float2{(float)(fine*top),(float)(fp*top)});F[i+1]=F[i]+pr.x;G[i+1]=G[i]+pr.y;double x=pr.x-pr.y;p2+=x*x;pw+=pr.y*pr.y;}
   for(int k=0;k<9;k++){int m=4<<k;for(int i=0;i+m<=K;i+=m){double a=(F[i+m]-F[i])/m,b=(G[i+m]-G[i])/m;S[k]+=(a-b)*(a-b);W[k]+=b*b;}}}
  double Vp=p2/pw;double A=0;for(int k=6;k<9;k++){double L=(4<<k)*h;double V=S[k]/W[k];A+=1/((1/V-1/Vp)/L)/3;}
  printf("2^-%-2d  %8.4f %9.5f  |",e,Vp,A);for(int k=0;k<9;k++){double L=(4<<k)*h;printf(" %.3f(%.3f)",S[k]/W[k],1/(1/Vp+L/A));}printf("\n");}}
