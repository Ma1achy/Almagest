// Run independently of the browser suite, using the generator's flux.
// A uniform upstream flow hits a reflecting wall. In the shock frame
// the product of the two isothermal velocities is c². Neither the
// downstream density nor the shock velocity is a boundary condition.
#define main generator_main
#include "hll.cpp"
#undef main

int main() {
  constexpr double mach=8;
  const V inflow{1,mach,0};
  State q;
  q.fill(inflow);
  double dt=.4/(n*(mach+1));
  for(int iter=0;iter<4000;iter++){
    V incoming=flux(inflow,q[0]);
    for(int i=0;i<n;i++){
      V next=i+1<n?q[i+1]:V{q[i].d,-q[i].x,0};
      V outgoing=flux(q[i],next);
      q[i]=q[i]+(n*dt)*(incoming-outgoing);
      incoming=outgoing;
    }
  }
  double expected=pow((mach+sqrt(mach*mach+4))/2,2);
  double jump=q[n-6].d/q[0].d;
  printf("M=%g jump=%g expected=%g\n",mach,jump,expected);
  return abs(jump/expected-1)<.1?0:1;
}
