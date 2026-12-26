// The small runs behind nebula-physics.md. runs KIND OUT key=value ...   (see README.md)
//  pwn    an eighth of a pulsar nebula pushing a cooled shell through freely expanding ejecta, 3D
//  wind   an eighth of a hot bubble in a star's old slow wind (density ~ r^-2 out to rw, thin beyond), 3D, cooled shell
//  pn     the same in a slow wind denser at the equator, 2D (radius, height)
//  snr    a blast in lumpy gas with real cooling, 3D; units pc, km/s, H per cm^3
//  shell  one direction of the same blast, 1D
//  pillar ultraviolet light from the left onto lumpy gas, 2D or 3D; units pc, km/s, H per cm^3
#include "gas.hpp"
#include <map>
using std::string; static std::map<string, double> K; static double arg(const char* k, double d) { auto i = K.find(k); return i == K.end() ? d : i->second; }
static std::vector<float> field(const char* f, size_t n) { std::vector<float> v(n, 0.f); if (!f || !*f) return v; FILE* o = fopen(f, "rb"); if (!o || fread(v.data(), 4, n, o) != n) { fprintf(stderr, "no field %s\n", f); exit(1); } fclose(o); return v; }
static const double WALL0 = omp_get_wtime();

// Hot light gas blown in at the middle; dense gas cooled toward the floor. Gas counts as shell when little of it is marked.
// Freely expanding surroundings: in coordinates that expand with them (x = r / a, d tau = dt / a^2, rho' = a^3 rho,
// p' = a^5 p) a gamma = 5/3 gas obeys the ordinary equations with nothing moving, and power L becomes a^4 L.
static int bubble(const string& out, const char* fld, bool pwn, bool flat) {
  int N = arg("n", 128), M = flat ? N : 1; int NZ = arg("nz", N); Gas g(N, flat ? NZ : N, flat ? M : N, 1.f / N); (void)M; if (flat) g = Gas(N, NZ, 1, 1.f / N), g.alpha = 1;
  for (int d = 0; d < 3; d++) g.lo[d] = MIRROR;
  auto dl = field(fld, g.size()); double r0 = arg("r0", .2), rw = arg("rw", 9), out0 = arg("thin", .05), gq = arg("gq", 1), gb = arg("gb", 1), light = arg("light", 60), cold = arg("cold", .06), rend = arg("rend", .85), wind = arg("wind", 0);
  const float p0 = 1e-5f; g.floorP = 1e-9f;
  // Slow wind: density 1 at r = 1 at the equator, falling as r^-2; gq = pole / equator density; gb = how flat the thick belt is.
  auto law = [&](double c) { return 1 - (1 - gq) * (1 - std::exp(-2 * gb * c * c)) / (1 - std::exp(-2 * gb)); };
#pragma omp parallel for collapse(2)
  for (int k = 0; k < g.n[2]; k++) for (int j = 0; j < g.n[1]; j++) for (int i = 0; i < g.n[0]; i++) { size_t o = g.at(i, j, k); double x = g.pos(i), y = (j + .5) * g.dx, z = flat ? 0 : (k + .5) * g.dx, r = std::sqrt(x * x + y * y + z * z), c = (flat ? y : z) / r;
    double d = std::exp(dl[o]); if (!pwn) d *= r < rw ? law(c) / (r * r) : out0; bool in = r < r0; if (in) d = 1. / light; float vs = !pwn && !in ? wind : 0; g.set(o, d, vs * x / r, vs * y / r, vs * z / r, in ? .02f : p0 * (pwn ? 1 : float(d)), in ? d : 0); }
  // Source: a ball of 5 cells.
  std::vector<size_t> src; double vol = 0, rs = 5.01 * g.dx; std::vector<double> sv; for (int k = 0; k < std::min(6, g.n[2]); k++) for (int j = 0; j < 6; j++) for (int i = 0; i < 6; i++) { double x = g.pos(i), y = (j + .5) * g.dx, z = flat ? 0 : (k + .5) * g.dx; if (x * x + y * y + z * z < rs * rs) { double v = flat ? 2 * M_PI * x * g.dx * g.dx : g.dx * g.dx * g.dx; src.push_back(g.at(i, j, k)); vol += v; } }
  if (flat) vol *= 2; else vol *= 8;
  // Power: chosen so that the shell moves at about unit speed near r = 1 at a = 1. pwn: a = t (real), tau = 1 - 1/a.
  double L = arg("L", pwn ? .02 : 6), a = 1, real = 1; int shots = arg("shots", 6), shot = 0; double next = r0 * 1.15, lastV = 1, rold = r0, told = 0; double tmax = arg("wall", 1500), cut = arg("cut", 0.35);
  FILE* log = fopen((out + ".log").c_str(), "w");
  while (true) {
    float dt = g.dtMax(arg("cfl", .35)); if (g.step < 20) dt *= .2f; double power = L, da = 0;
    if (pwn) { da = a * a * dt; if (da > .02 * a) { dt = .02 / a; da = .02 * a; } power = L * std::pow(a + .5 * da, 4); }
    // Fresh wind at a speed `light^.5` times the shell's.
    double e = power * dt / vol, spec = 1.0 * light * lastV * lastV; for (size_t o : src) { float m = e / spec; g.q[RHO][o] += m; g.q[TR][o] += m; g.q[EN][o] += e; }
    g.advance(dt); a += da; real += da;
    // Swept gas cools to a fixed small share of the push behind the shell (sound speed cold x shell speed).
    float cs2 = cold * cold * lastV * lastV; double vsum = 0;
#pragma omp parallel for reduction(+ : vsum)
    for (size_t o = 0; o < g.size(); o++) { float w = g.q[TR][o] / g.q[RHO][o]; if (w < cut) { float p = g.pressure(o), pf = std::max(g.q[RHO][o] * cs2, g.floorP); if (p > pf) g.setPressure(o, pf + (p - pf) * (w / float(cut)) * .5f); } if (w > .5f) { double x = flat ? (int(o % g.n[0]) + .5) * g.dx * 2 * M_PI : 1; vsum += x; } }
    double V = vsum * (flat ? 2 * g.dx * g.dx : 8 * g.dx * g.dx * g.dx), R = std::cbrt(V / 4.18879); 
    if (g.t - told > 0 && R > rold * 1.02) { lastV = .5 * lastV + .5 * (R - rold) / (g.t - told); rold = R; told = g.t; fprintf(log, "%g %g %g %g\n", g.t, real, R, lastV); fflush(log); }
    double lim = flat ? 0 : 0; (void)lim; bool edge = false; for (int j = 0; j < g.n[1] && !edge; j++) for (int k = 0; k < g.n[2] && !edge; k++) if (g.q[TR][g.at(int(.97 * N), j, k)] > .5f * g.q[RHO][g.at(int(.97 * N), j, k)]) edge = true; if (!edge) for (int k = 0; k < g.n[2] && !edge; k++) for (int i = 0; i < N && !edge; i++) { size_t o = g.at(i, int(.97 * g.n[1]), k); if (g.q[TR][o] > .5f * g.q[RHO][o]) edge = true; }
    bool end = R > rend || edge || omp_get_wtime() - WALL0 > tmax;
    if (R > next || end) { g.save(out + "." + std::to_string(shot) + ".bin", {RHO, EN, TR, MX, MY, MZ}); printf("%s shot %d step %ld t %.4g real %.4g R %.3f V %.3g wall %.0f\n", out.c_str(), shot, g.step, g.t, real, R, lastV, omp_get_wtime() - WALL0); fflush(stdout); shot++; next = r0 * 1.15 * std::pow(rend / (r0 * 1.15), double(shot) / (shots - 1)); }
    if (end) break;
  }
  fclose(log); return 0;
}

static const double PC = 3.0857e18, MYR = .9778;   // one unit of time: pc / (km/s) in Myr
// Cooling and a warm floor at 1e4 K (0.5 of it in the still gas) for gas in units of H per cm^3 and km/s; mu 0.61, 1.4 m_H per H.
struct Cool { double Tfloor; double f(double T0, double n, double dt) const { double T = T0, left = dt * PC / 1e5; for (int s = 0; s < 60 && left > 0; s++) { double u = 1.5 * 2.3 * 1.380649e-16 * T, l = n * coolingRate(T); if (l <= 0) break; double h = std::min(left, .1 * u / l); T -= h * l / (1.5 * 2.3 * 1.380649e-16); left -= h; if (T < Tfloor) return Tfloor; } return T; } };
// p in H/cm^3 (km/s)^2 of 1.4 m_H: p = 2.3 n k T / (1.4 m_H 1e10).
static const double KT = 2.3 * 1.380649e-16 / (1.4 * 1.67356e-24 * 1e10);
static int blast(const string& out, const char* fld, bool one) {
  double E = arg("E", 1), n0 = arg("n0", 1), tsf = 44e-3 * std::pow(E, .22) * std::pow(n0, -.55), Rsf = 22.6 * std::pow(E, .29) * std::pow(n0, -.42), box = arg("box", 2) * Rsf, end = arg("end", 3) * tsf / MYR; int N = arg("n", one ? 4000 : 160);
  Gas g(one ? N : N, one ? 1 : N, one ? 1 : N, one ? box / N : 2 * box / N); auto dl = field(fld, g.size()); if (one) { g.alpha = 2; g.lo[0] = MIRROR; } g.floorP = 1e-6f; double T0 = arg("T0", 6000), r0 = std::max(one ? 12 * g.dx : 5.0 * g.dx, .02 * Rsf), ms = 0; Cool cool{T0};
  std::vector<uint8_t> in(g.size()); for (int k = 0; k < g.n[2]; k++) for (int j = 0; j < g.n[1]; j++) for (int i = 0; i < N; i++) { double x = one ? g.pos(i) : (i + .5) * g.dx - box, y = one ? 0 : (j + .5) * g.dx - box, z = one ? 0 : (k + .5) * g.dx - box, r = std::sqrt(x * x + y * y + z * z); size_t o = g.at(i, j, k); in[o] = r < r0; if (in[o]) ms += one ? 4 * M_PI * r * r * g.dx : std::pow(g.dx, 3); }
  // 1e51 erg over (1.4 m_H per cm^3 pc^3 (km/s)^2).
  double Eu = E * 1e51 / (1.4 * 1.67356e-24 * 1e10 * PC * PC * PC), e = Eu / ms;
#pragma omp parallel for
  for (size_t o = 0; o < g.size(); o++) { double n = n0 * std::exp(dl[o]); g.set(o, n, 0, 0, 0, in[o] ? e * 2 / 3 : n * KT * T0, in[o] ? n : 0); }
  std::vector<double> times; int S = arg("shots", 4); for (int i = 0; i < S; i++) times.push_back(end * std::pow(double(i + 1) / S, 1.5)); int shot = 0; std::vector<float> crossed(one ? 0 : g.size(), 0.f), lost(g.size(), 0.f);
  FILE* log = fopen((out + ".log").c_str(), "w"); double nl = 0;
  while (g.t < end) { float dt = std::min(g.dtMax(.35f), float(times[shot] - g.t) + 1e-9f); g.advance(dt); double lum = 0;
#pragma omp parallel for reduction(+ : lum)
    for (size_t o = 0; o < g.size(); o++) { double n = g.q[RHO][o], p = g.pressure(o), T = p / (KT * n); if (T > T0 * 1.001) { double T1 = cool.f(T, n, dt); if (T1 < T) { g.setPressure(o, T1 * KT * n); float el = 1.5 * n * KT * (T - T1); lost[o] = lost[o] * .9f + .1f * el / dt; double w = one ? 4 * M_PI * std::pow(g.pos(int(o)), 2) * g.dx : 1; lum += w * el / dt; } else lost[o] *= .9f; } else { lost[o] *= .9f; if (T < T0) g.setPressure(o, T0 * KT * n); } if (!one && crossed[o] == 0 && T > 3e4) crossed[o] = g.t; }
    if (one && g.t > nl) { nl = g.t + end / 400; int im = 0; double R = 0, mom = 0, mhot = 0; for (int i = N - 1; i > 0; i--) if (std::fabs(g.q[MX][i] / g.q[RHO][i]) > 3 && g.q[RHO][i] > 1.2 * n0) { R = g.pos(i); break; } for (int i = 0; i < N; i++) { if (g.q[RHO][i] > g.q[RHO][im]) im = i; double v = 4 * M_PI * g.pos(i) * g.pos(i) * g.dx; mom += v * g.q[MX][i]; if (g.pressure(i) / (KT * g.q[RHO][i]) > 1e5) mhot += v * g.q[RHO][i]; } fprintf(log, "%g %g %g %g %g %g %g\n", g.t * MYR * 1e3, R, g.q[RHO][im] / n0, g.pos(im), mom, mhot, lum); }
    if (g.t >= times[shot] - 1e-7) { if (!one) { auto keep = g.q[MZ]; auto k2 = g.q[MY]; g.q[MZ] = lost; g.q[MY] = crossed; g.save(out + "." + std::to_string(shot) + ".bin", {RHO, EN, TR, MY, MZ}); g.q[MZ] = keep; g.q[MY] = k2; } printf("%s shot %d step %ld t %.2f kyr wall %.0f\n", out.c_str(), shot, g.step, g.t * MYR * 1e3, omp_get_wtime() - WALL0); fflush(stdout); shot++; if (shot >= S) break; } }
  fclose(log); return 0;
}

// Light falls along +x. Photons are counted: each cell uses what ionising its neutral gas and holding it ionised take.
static int pillar(const string& out, const char* fld) {
  int nx = arg("n", 384), ny = arg("ny", nx / 2), nz = arg("nz", 1); double box = arg("box", 4), n0 = arg("n0", 1000), F = arg("F", 1e10), ci = 11.4, cn = arg("cn", .6), end = arg("end", .5) / MYR; Gas g(nx, ny, nz, box / nx); auto dl = field(fld, g.size());
  g.lo[1] = g.hi[1] = g.lo[2] = g.hi[2] = LOOP; g.lo[0] = OPEN; g.gamma = 1.05f; g.floorP = 1e-3f; double gap = arg("gap", .15) * box, thin = arg("thin", 0.01); const double aB = 2.6e-13, dxcm = g.dx * PC;
#pragma omp parallel for collapse(2)
  for (int k = 0; k < nz; k++) for (int j = 0; j < ny; j++) for (int i = 0; i < nx; i++) { size_t o = g.at(i, j, k); double x = g.pos(i), n = n0 * std::exp(dl[o]) * (x > gap ? 1 : thin); g.set(o, n, 0, 0, 0, n * cn * cn, 0); }
  int S = arg("shots", 5), shot = 0;
  while (true) { float dt = .42f * g.dx / (.42f * g.dx / g.dtMax(.42f) + 1.1f * float(ci)); /* gas lit in this step is not yet warm */ double secs = dt * PC / 1e5;
#pragma omp parallel for collapse(2)
    for (int k = 0; k < nz; k++) for (int j = 0; j < ny; j++) { double f = F; for (int i = 0; i < nx; i++) { size_t o = g.at(i, j, k); double n = g.q[RHO][o], x = std::min(1.f, std::max(0.f, g.q[TR][o] / g.q[RHO][o])); double want = (1 - x) * n * dxcm / secs + aB * n * n * dxcm; if (want <= f) { x = 1; f -= want; } else { double hold = aB * n * n * x * x * dxcm; double z = f - hold; x = std::min(1., std::max(0., x + z * secs / (n * dxcm))); f = 0; } g.q[TR][o] = x * n; double c2 = cn * cn + (ci * ci - cn * cn) * x; g.setPressure(o, n * c2); } }
    g.advance(dt); if (g.t >= end * (shot + 1) / S) { g.save(out + "." + std::to_string(shot) + ".bin", {RHO, MX, MY, TR}); printf("%s shot %d step %ld t %.3f Myr wall %.0f\n", out.c_str(), shot, g.step, g.t * MYR, omp_get_wtime() - WALL0); fflush(stdout); if (++shot >= S) break; } if (omp_get_wtime() - WALL0 > arg("wall", 1500)) break; }
  return 0;
}
int main(int c, char** v) { if (c < 3) return 1; string kind = v[1], out = v[2], fld; for (int i = 3; i < c; i++) { string s = v[i]; size_t e = s.find('='); if (s.substr(0, e) == "field") fld = s.substr(e + 1); else K[s.substr(0, e)] = atof(s.c_str() + e + 1); }
  if (kind == "pwn") return bubble(out, fld.c_str(), true, false); if (kind == "wind") return bubble(out, fld.c_str(), false, false); if (kind == "pn") return bubble(out, fld.c_str(), false, true);
  if (kind == "snr") return blast(out, fld.c_str(), false); if (kind == "shell") return blast(out, fld.c_str(), true); if (kind == "pillar") return pillar(out, fld.c_str()); return 1; }
