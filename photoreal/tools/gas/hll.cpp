// Offline kernel for tools/gas/roberts-table.ts. Length L, speed c,
// column mean and crossing direction are positive unit conventions.
#include <algorithm>
#include <array>
#include <cmath>
#include <cstdio>
#include <thread>
#include <atomic>
#include <vector>
using namespace std;
constexpr int n=512;
using Row=array<double,n+1>;
struct Job { double mach, force, shear, omega; };
struct Result { double error, mass, peak, contrast, achieved; array<double,64> profile; };

// Block elimination for a periodic 3-component conservative field.
// Retain the coupling to cell 0 until the last substitution. This
// keeps each implicit relaxation step linear in the number of cells.
struct V { double d,x,y; };
V operator+(V a,V b){return {a.d+b.d,a.x+b.x,a.y+b.y};}
V operator-(V a,V b){return {a.d-b.d,a.x-b.x,a.y-b.y};}
V operator*(double a,V b){return {a*b.d,a*b.x,a*b.y};}
struct A { V a,b,c; };
constexpr A eye{{1,0,0},{0,1,0},{0,0,1}};
A operator+(A x,A y){return {x.a+y.a,x.b+y.b,x.c+y.c};}
A operator-(A x,A y){return {x.a-y.a,x.b-y.b,x.c-y.c};}
A operator*(double x,A y){return {x*y.a,x*y.b,x*y.c};}
V operator*(A x,V y){return y.d*x.a+y.x*x.b+y.y*x.c;}
A operator*(A x,A y){return {x*y.a,x*y.b,x*y.c};}
V cross(V x,V y){return {x.x*y.y-x.y*y.x,x.y*y.d-x.d*y.y,x.d*y.x-x.x*y.d};}
A inverse(A x){
  V a=cross(x.b,x.c),b=cross(x.c,x.a),c=cross(x.a,x.b);
  return (1/(a.d*x.a.d+a.x*x.a.x+a.y*x.a.y))*A{{a.d,b.d,c.d},{a.x,b.x,c.x},{a.y,b.y,c.y}};
}
using State=array<V,n>;
struct Block { A left,diag,right; V rhs; };
using System=array<Block,n>;

void cyclic(System &s,State &change){
  // Left becomes the dependence on cell 0.
  for(int i=1;i<n;i++){
    auto &b=s[i];
    if(i>1){
      auto &prev=s[i-1];
      b.diag=b.diag-b.left*prev.right;
      b.rhs=b.rhs-b.left*prev.rhs;
      b.left=A{}-b.left*prev.left;
    }
    auto t=inverse(b.diag);
    b.left=t*b.left;
    b.right=t*b.right;
    b.rhs=t*b.rhs;
  }
  auto &z=s[0],&end=s[n-1];
  end.left=end.left+end.right;
  for(int i=n-2;i>=1;--i){
    auto &b=s[i];
    b.rhs=b.rhs-b.right*s[i+1].rhs;
    b.left=b.left-b.right*s[i+1].left;
  }
  change[0]=inverse(z.diag-z.left*end.left-z.right*s[1].left)*(z.rhs-z.left*end.rhs-z.right*s[1].rhs);
  for(int i=1;i<n;i++)change[i]=s[i].rhs-s[i].left*change[0];
}

// HLL with wave speeds bounding both isothermal acoustic cones.
V flux(V a,V b){
  double u=a.x/a.d,v=b.x/b.d;
  double l=max(0.,1-min(u,v)),r=max(0.,1+max(u,v));
  auto f=(1/(l+r))*((r*(u+l))*a+(l*(v-r))*b);
  f.x+=(r*a.d+l*b.d)/(l+r);
  return f;
}
A source(Job j,double force){
  double v=(j.shear-2)*j.omega;
  return A{{0,force,-v*j.mach},{0,0,v},{0,2*j.omega,0}};
}
bool relax(Job j,const Row &g,State &q,int limit){
  System s; State delta;
  for(int iter=0;iter<limit;iter++){
    // A tiny backward-Euler diagonal selects the mass-preserving
    // solution despite the null mode of the steady continuity law.
    double error=0;
    for(int i=0;i<n;i++){
      auto src=(1./n)*source(j,g[i]);
      s[i].diag=1e-7*eye-src;
      s[i].rhs=src*q[i];
    }
    for(int i=0;i<n;i++){
      int k=(i+1)%n;
      auto a=q[i],b=q[k],f=flux(a,b);
      double h=1e-7*a.d,t=1e-7*b.d;
      A l=(1/h)*A{flux(a+h*eye.a,b)-f,flux(a+h*eye.b,b)-f,flux(a+h*eye.c,b)-f};
      A r=(1/t)*A{flux(a,b+t*eye.a)-f,flux(a,b+t*eye.b)-f,flux(a,b+t*eye.c)-f};
      s[i].diag=s[i].diag+l; s[i].right=r; s[i].rhs=s[i].rhs-f;
      s[k].diag=s[k].diag-r; s[k].left=A{}-l; s[k].rhs=s[k].rhs+f;
    }
    for(auto b:s) error=max(error,abs(b.rhs.d)+abs(b.rhs.x)+abs(b.rhs.y));
    if(error<1e-10){
      for(auto v:q)if(!(v.d>0 && abs(v.x)<100*v.d && abs(v.y)<100*v.d))return false;
      return true;
    }
    cyclic(s,delta);
    double weight=1;
    for(int i=0;i<n;i++){
      if(!isfinite(delta[i].d))return false;
      if(delta[i].d<0)weight=min(weight,-.75*q[i].d/delta[i].d);
    }
    if(weight<1e-6)return false;
    double sum=0;
    for(int i=0;i<n;i++){q[i]=q[i]+weight*delta[i];sum+=q[i].d;}
    for(auto &v:q)v=(n/sum)*v;
  }
  return false;
}

Result solve(Job j, State &warm, double &previous) {
  // Kim & Ostriker 2002 astro-ph/0111398 §2.1, (1) continuity,
  // (2) momentum without B or gas gravity, (5) isothermal pressure.
  // Footnote 1: dy=0 eliminates y advection including -q Omega x.
  // Thus ax=2 Omega v - dPhi/dx, ay=(q-2) Omega (vx-M).
  // (6) Phi=-F cos(2 pi x). Advect total normal momentum across
  // shocks, since primitive velocity does not conserve the jump.
  State q,base,rate;
  Row g;
  for(int i=0;i<n;i++){
    q[i]={1,j.mach,0};
    g[i]=-2*acos(-1.)*j.force*sin(2*acos(-1.)*(i+.5)/n);
  }
  base=q;
  // Walk a single force sequence per worker. Extrapolate the
  // conservative variables from the last two accepted Newton roots.
  double at=previous,step=j.force-at,last=0;
  if(at>0)q=warm;
  State older=q;
  Row part;
  for(int attempt=0;attempt<192 && at<j.force;attempt++){
    double target=min(j.force,at+step);
    for(int i=0;i<n;i++)part[i]=g[i]*(target/j.force);
    State trial=q;
    if(last>0)for(int i=0;i<n;i++){
      auto v=q[i]+((target-at)/last)*(q[i]-older[i]);
      if(v.d>0)trial[i]=v;
    }
    if(relax(j,part,trial,24)){
      older=q; q=trial; last=target-at; at=target; step*=1.5;
    }else step*=.5;
    if(step<1e-8*j.force)break;
  }
  if(at<j.force){
    State trial=base;
    if(relax(j,g,trial,22)){q=trial;at=j.force;}
  }
  State candidate=q;
  double achieved=at/j.force;
  for(int i=0;i<n;i++)g[i]*=achieved;
  // Verify the stationary solution by evolving one crossing at CFL .4.
  // Evaluate the time-dependent finite-volume operator independently.
  base=q;
  double time=0;
  while(time<1/j.mach){
    double speed=1;
    V prev=flux(q[n-1],q[0]);
    for(int i=0;i<n;i++){
      auto next=flux(q[i],q[(i+1)%n]);
      rate[i]=n*(prev-next)+source(j,g[i])*q[i];
      prev=next;
      speed=max(speed,1+abs(q[i].x/q[i].d));
    }
    double dt=min(.4/(speed*n),1/j.mach-time);
    for(int i=0;i<n;i++)q[i]=q[i]+dt*rate[i];
    if(!(dt>0) || speed>1000) {
      q=base;
      break;
    }
    time+=dt;
  }
  Result out{};
  if(time<1/j.mach) out.error=1;
  out.achieved=achieved;
  for(auto v:q)if(!(v.d>0 && v.d<=n)){out.error=1;q=base;break;}
  for(int i=0;i<n;i++){
    out.error=max(out.error,abs(q[i].d-base[i].d));
    out.mass+=q[i].d/n;
    out.profile[i/8]+=q[i].d/8;
  }
  auto bounds=minmax_element(out.profile.begin(),out.profile.end());
  out.peak=distance(out.profile.begin(),bounds.second);
  out.contrast=*bounds.second / *bounds.first;
  // An algebraic root can be dynamically unstable. Backtrack from
  // that branch and rerun the independent crossing before accepting it.
  if(out.error>=1e-6 && at>previous){
    Job retry=j;
    retry.force=(previous+at)/2;
    if(at-previous<1e-7*j.force)retry.force=previous;
    if(retry.force>0 && retry.force<j.force){
      auto safe=solve(retry,warm,previous);
      safe.achieved=previous/j.force;
      return safe;
    }
  }
  warm=candidate; previous=at;
  return out;
}
int main(){
  vector<Job> jobs; Job j;
  while(scanf("%lf%lf%lf%lf",&j.mach,&j.force,&j.shear,&j.omega)==4)jobs.push_back(j);
  vector<Result> results(jobs.size());
  atomic<size_t> next{0};
  vector<thread> workers;
  for(int t=0;t<7;t++)workers.emplace_back([&]{
    while(true){
      size_t k=next++; if(k>=jobs.size()/12)return;
      double previous=0;
      State warm{};
      for(int f=0;f<12;f++){
        size_t i=(k/54*12+f)*54+k%54;
        auto saved=warm;
        double start=previous;
        results[i]=solve(jobs[i],warm,previous);
        // Re-evaluating g*(F_last/F_target) can destabilise a marginal
        // root through roundoff alone. Reuse the exact verified crossing.
        if(f && results[i].error>=1e-6 && results[i-54].error<1e-6){
          warm=saved; previous=start;
          results[i]=results[i-54];
          results[i].achieved=start/jobs[i].force;
        }
      }
    }
  });
  for(auto &worker:workers)worker.join();
  fwrite(results.data(),sizeof(Result),results.size(),stdout);
  return 0;
}
