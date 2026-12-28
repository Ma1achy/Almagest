// Single functions of the old kernels at given points, for the port to be held against. The kernels themselves are untouched.
#include "look.cpp"
extern "C" {
void p_noise(int n, const f32 *p, u32 s, f32 *o) { for (int i = 0; i < n; i++) { V q = {p[3*i], p[3*i+1], p[3*i+2]}; Cell c = cells(q, s, .37f); o[7*i] = noise(q, s); o[7*i+1] = fbm(q, s, 4, .6f); o[7*i+2] = ridge(q, s, 2, .5f, 1.f); o[7*i+3] = c.e; o[7*i+4] = c.d; o[7*i+5] = c.id; o[7*i+6] = c.phase; } }
void p_surface(const Star *S, int n, const f32 *p, f32 foot, f32 *o) { for (int i = 0; i < n; i++) { V q = unit(V{p[3*i], p[3*i+1], p[3*i+2]}); f32 h = 0; V b = Bfield(*S, q); Surf a = surface(*S, q, foot, .8f, &h); f32 *r = o + 10*i; r[0] = b.x; r[1] = b.y; r[2] = b.z; r[3] = a.T; r[4] = a.fac; r[5] = a.um; r[6] = a.pen; r[7] = granules(*S, q, foot); r[8] = network(*S, q, .16f); r[9] = h; } }
}
