// Planetary nebulae on the CPU: one family of parameters, one photon budget per direction.
//
// A nebula is gas on a star-centred grid (octahedral directions x radius). Its density comes from nested
// star-shaped shells; every direction then spends the star's ionising light on the gas it meets, so the layers
// (He II, [O III], hydrogen, [N II] and [S II]), the dark waists and the shadows behind knots follow from the
// density alone. Pictures integrate the grid's light along each line of sight, with dust in the neutral gas.
//
//   g++ -O3 -march=native -fopenmp -o pn pn.cpp
//   ./pn SEED OUT.f32 [size=1000] [dirs=512] [radii=256] [named]
//
// OUT: size x size x 5 floats (He II 4686, [O III] 5007+4959, H-beta, [N II] 6548+84, [S II]) relative to H-beta
// per recombination, then OUT.json with the parameters. Hash, noise and draws match src/photometric/physics/planetary.
#include <algorithm>
#include <cmath>
#include <cstdint>
#include <cstdio>
#include <cstdlib>
#include <cstring>
#include <string>
#include <vector>
using std::max; using std::min; using std::vector;
struct V { double x, y, z; };
static V operator+(V a, V b) { return {a.x + b.x, a.y + b.y, a.z + b.z}; }
static V operator-(V a, V b) { return {a.x - b.x, a.y - b.y, a.z - b.z}; }
static V operator*(V a, double s) { return {a.x * s, a.y * s, a.z * s}; }
static double dot(V a, V b) { return a.x * b.x + a.y * b.y + a.z * b.z; }
static V cross(V a, V b) { return {a.y * b.z - a.z * b.y, a.z * b.x - a.x * b.z, a.x * b.y - a.y * b.x}; }
static double len(V a) { return std::sqrt(dot(a, a)); }
static V unit(V a) { return a * (1 / max(len(a), 1e-30)); }
static double clamp01(double x) { return min(1.0, max(0.0, x)); }
static double sstep(double a, double b, double x) { double t = clamp01((x - a) / (b - a)); return t * t * (3 - 2 * t); }

// ---- random numbers and noise
static uint32_t mix(uint32_t h) { h ^= h >> 16; h *= 0x7feb352dU; h ^= h >> 15; h *= 0x846ca68bU; h ^= h >> 16; return h; }
static uint32_t hash3(int32_t x, int32_t y, int32_t z, uint32_t s) {
  return mix((uint32_t)x * 0x8da6b343U ^ (uint32_t)y * 0xd8163841U ^ (uint32_t)z * 0xcb1ab31fU ^ s * 0x9e3779b9U);
}
static double rnd(uint32_t seed, uint32_t k) { return (mix(mix(seed + 0x9e3779b9U) ^ k * 0x85ebca6bU) + 0.5) / 4294967296.0; }
static double gaussr(uint32_t seed, uint32_t k) { return std::sqrt(-2 * std::log(rnd(seed, k))) * std::cos(2 * M_PI * rnd(seed, k + 5000)); }
static const float GX[16] = {1, -1, 1, -1, 1, -1, 1, -1, 0, 0, 0, 0, 1, 0, -1, 0}, GY[16] = {1, 1, -1, -1, 0, 0, 0, 0, 1, -1, 1, -1, 1, -1, 1, -1}, GZ[16] = {0, 0, 0, 0, 1, 1, -1, -1, 1, 1, -1, -1, 0, 1, 0, -1};
static inline double grad(uint32_t h, double x, double y, double z) { h &= 15; return GX[h] * x + GY[h] * y + GZ[h] * z; }
// Gradient noise, about -1..1, rms 0.27 or so. The eight corners go through one vector loop.
static double noise(V p, uint32_t s) {
  double fx = std::floor(p.x), fy = std::floor(p.y), fz = std::floor(p.z);
  int32_t i = (int32_t)fx, j = (int32_t)fy, k = (int32_t)fz;
  double x = p.x - fx, y = p.y - fy, z = p.z - fz;
  auto f = [](double t) { return t * t * t * (t * (t * 6 - 15) + 10); };
  double u = f(x), v = f(y), w = f(z);
  uint32_t X[2] = {(uint32_t)i * 0x8da6b343U, (uint32_t)(i + 1) * 0x8da6b343U}, Y[2] = {(uint32_t)j * 0xd8163841U, (uint32_t)(j + 1) * 0xd8163841U}, Z[2] = {(uint32_t)k * 0xcb1ab31fU, (uint32_t)(k + 1) * 0xcb1ab31fU}, S = s * 0x9e3779b9U, h[8];
  #pragma omp simd
  for (int c = 0; c < 8; c++) h[c] = mix(X[c & 1] ^ Y[c >> 1 & 1] ^ Z[c >> 2] ^ S) & 15;
  double r[8];
  for (int c = 0; c < 8; c++) r[c] = GX[h[c]] * (x - (c & 1)) + GY[h[c]] * (y - (c >> 1 & 1)) + GZ[h[c]] * (z - (c >> 2));
  auto l = [](double a, double b, double t) { return a + (b - a) * t; };
  return l(l(l(r[0], r[1], u), l(r[2], r[3], u), v), l(l(r[4], r[5], u), l(r[6], r[7], u), v), w);
}
static double fbm(V p, uint32_t s, int oct, double gain = 0.5) {
  double a = 1, t = 0;
  for (int o = 0; o < oct; o++) { t += a * noise(p, s + 101 * o); p = p * 2.03 + V{17.1, 9.2, 5.7}; a *= gain; }
  return t;
}
// Folded noise: a net of thin threads, 0..1.
static double net(V p, uint32_t s, int oct) {
  double a = 1, t = 0, n = 0;
  for (int o = 0; o < oct; o++) { double r = 1 - min(1.0, 2.2 * std::fabs(noise(p, s + 131 * o))); t += a * r * r * r; n += a; p = p * 2.1 + V{3.3, 7.9, 1.3}; a *= 0.55; }
  return t / n;
}

// ---- parameters
struct Lobe { V axis; double len, wide; };
struct Shell {
  double scale, a, b, twist, core = 1;      // surface: slow-wind law (a contrast, b opening) x scale, axis turning with radius
  V axis; vector<Lobe> lobes;
  double rim, rimH, body, thick, lean; // density of the bright rim, its thickness, the body behind it, where that ends (x of the surface), waist excess
  double fill;                     // gas inside the surface
};
struct Knot { V dir; double r, size, peak, tail; };
struct Nebula {
  uint32_t seed; std::string kind; double radiusPc, ageKyr;
  vector<Shell> shells;
  double warp, clump, threads, stretch, freq, fold;   // turbulence: displacement, log-density scatter, thread contrast, radial stretching, first frequency
  double lump;                                   // largest-scale density differences
  V ism; double ismPush;                         // direction of motion through the gas around, and how strongly it is felt
  double q, qHe, uLow, nitrogen, dust;           // photons over what the gas can use; share above 54.4 eV; where low ions take over
  double starK, qHe1, hot;                       // star's temperature (kK); share of its photons above 24.6 eV; [O III] over its strength at 11500 K
  double rays, edge, slope;                      // fine radial shadows beyond the rim; raggedness of the shells' ends; how the body thins outward
  double halo, ringAmp, ringStep, ringPhase, haloR;
  V lop;                                         // one-sided wind: ln density toward this side, which also stays closer in
  double torus, torusR, torusW; V torusAxis;     // ring of gas a partner threw off: peak density, radius, opening (cosine)
  vector<Knot> knots;
  V jet; double jetBend; vector<Knot> ansae; double jetLight;
  double star; V view, up; double rOut;
};
static V randDir(uint32_t s, uint32_t k) { double z = 2 * rnd(s, k) - 1, f = 2 * M_PI * rnd(s, k + 1), r = std::sqrt(max(0.0, 1 - z * z)); return {r * std::cos(f), r * std::sin(f), z}; }
static V rotate(V p, V k, double t) { double c = std::cos(t), s = std::sin(t); return p * c + cross(k, p) * s + k * (dot(k, p) * (1 - c)); }

// Share of a black body's hydrogen-ionising photons that lie above E eV.
static double photonsAbove(double E, double kK) {
  auto n = [&](double from) { double t = 0; for (int i = 0; i < 400; i++) { double a = from + (i + .5) * .06; t += a * a / (std::exp(a) - 1) * .06; } return t; };
  double kT = kK * 0.08617; return n(E / kT) / n(13.6 / kT);
}
static double p8(double x) { x *= x; x *= x; return x * x; }
static double surface(const Shell& s, V n) {
  double c = dot(n, s.axis);
  double g = 1 - s.a * (1 - std::exp(-2 * s.b * c * c)) / (1 - std::exp(-2 * s.b));
  double r = s.core * std::pow(g, -0.2);
  if (s.lobes.empty()) return s.scale * r;
  double sum = p8(r);
  for (auto& l : s.lobes) {
    double cl = dot(n, l.axis); if (cl <= 0) continue;
    double h = l.len / 2, q = (2 * cl / h) / (cl * cl / (h * h) + (1 - cl * cl) / (l.wide * l.wide));
    sum += p8(q);
  }
  return s.scale * std::pow(sum, 0.125);
}
static double shellGas(const Shell& s, double x, double soft, double uneven, double ragged, double slope) {
  if (x > 1) x = 1 + (x - 1) * ragged;
  // x = r / surface. Rim on the inner edge, a flatter body behind it that ends in a slightly raised front.
  double in = sstep(1 - soft, 1 + soft, x), end = 0.03 + 0.10 * slope + soft, out = 1 - sstep(s.thick * (1 - 1.6 * end), s.thick * (1 + end), x);
  double t = clamp01((x - 1) / max(s.thick - 1, 1e-6));
  return in * out * (s.rim * uneven * std::exp(-max(x - 1, 0.0) / s.rimH) + s.body * ((1 - slope) * (0.75 + 0.5 * t * t) + slope * 1.5 * std::pow(1 - 0.85 * t, 1.5))) + s.fill * (1 - in);
}
// The slow wind beyond the shells, with its rings; densest round the waist. wig: how far a ring wanders, eddy: its clumps.
static double wind(const Nebula& N, V d, double rr, double outer, double wig, double eddy) {
  const Shell& s = N.shells.back(); double cz = dot(d, s.axis);
  double eq = 1 - s.a * (1 - std::exp(-2 * s.b * cz * cz)) / (1 - std::exp(-2 * s.b));
  double c = 0.5 + 0.5 * std::cos(2 * M_PI * (rr / N.ringStep + N.ringPhase + wig)); c *= c;
  return N.halo * (0.25 + 0.75 * eq) * (s.scale * s.scale) / (rr * rr) * (1 + N.ringAmp * c * c) * sstep(0.95 * outer, 1.05 * outer, rr) * (1 - sstep(0.85 * N.haloR, N.haloR, rr)) * eddy;
}
static double gas(const Nebula& N, V n, double r) {
  V p = n * r;
  // Eddies push the gas about; the same field for every shell keeps them nested.
  V w{fbm(p * N.freq + V{1.7, 0, 0}, N.seed ^ 11, 4), fbm(p * N.freq + V{0, 5.1, 0}, N.seed ^ 12, 4), fbm(p * N.freq + V{0, 0, 8.3}, N.seed ^ 13, 4)};
  p = p + w * (N.warp * min(1.0, r * 2.5));
  double m = dot(unit(p), N.ism);
  V d = unit(p); double side = dot(d, N.lop), rr = len(p) * (1 + N.ismPush * m * std::fabs(m) * 0.5) * std::exp(0.35 * side);
  double rho = 0, outer = 0, uneven = std::exp(min(0.7, 2.6 * fbm(d * 1.9, N.seed ^ 17, 2)));
  double ragged = std::exp(N.edge * (1.5 * fbm(d * 3.1, N.seed ^ 18, 4, 0.6)));
  for (auto& s : N.shells) {
    V e = s.twist == 0 ? d : rotate(d, unit(cross(s.axis, V{0.36, 0.48, 0.8})), -s.twist * (rr / s.scale - 1));
    double R = surface(s, e), x = rr / R;
    double waist = std::pow(s.scale / R, s.lean);
    rho += waist * shellGas(s, x, 0.012 + 0.12 * s.rimH, uneven, ragged, N.slope);
    outer = max(outer, R * s.thick);
  }
  if (N.torus > 0) { double c = dot(d, N.torusAxis) / N.torusW, x = (rr / N.torusR - 1) / 0.17; rho += N.torus * std::exp(-c * c) * (x < 0 ? std::exp(-x * x) : std::pow(rr / N.torusR, -2.5) * (1 - sstep(1.4, 2.4, rr / N.torusR))); }
  rho *= std::exp(side);
  // Gas behind the rim keeps the rim's lumps as rays: it streamed out, or was lit, along straight lines from the star.
  if (N.rays > 0) { double y = sstep(1.0, 1.35, rr / max(outer / N.shells.back().thick, 1e-6)); if (y > 0) rho *= std::exp(N.rays * y * (2.4 * fbm(d * 13, N.seed ^ 19, 4, 0.75) - 0.1)); }
  // Clumps and threads, drawn out along the radius by the wind that made them.
  if (rho < 1e-5 && rr > outer) return wind(N, d, rr, outer, 0.25 * w.x, std::exp(1.2 * N.clump * w.y));
  // d r^e has e times fewer eddies along the radius than across it.
  // Folding the pattern by the same eddies draws round clumps out into threads.
  V k = (d + w * (0.35 * N.fold)) * (N.freq * 1.6 * std::pow(rr, N.stretch));
  double c = fbm(k, N.seed ^ 21, 7, 0.62);
  double t = N.threads > 0 ? net(k * 1.3 + V{4, 4, 4}, N.seed ^ 31, 3) : 0;
  double big = noise(d * 1.1 + V{rr * 0.5, 0, 0}, N.seed ^ 41);
  double f = std::exp(N.clump * 2.2 * c - 0.18 * N.clump * N.clump * 2 + N.lump * 2 * big) * (1 + N.threads * (3.2 * t - 0.7));
  rho *= max(f, 0.05) * (1 + 1.6 * N.ismPush * max(m, 0.0));
  if (rr > 0.6 * outer) rho += wind(N, d, rr, outer, 0.25 * w.x, std::exp(0.5 * c * N.clump));
  return rho;
}

// ---- draws
static Nebula draw(uint32_t seed) {
  Nebula N; N.seed = mix(seed * 2654435761U + 77); uint32_t S = N.seed; auto u = [&](int k) { return rnd(S, k); };
  auto lin = [&](int k, double a, double b) { return a + (b - a) * u(k); };
  // Radii even from 0 to 0.9 pc for a complete sample (expansion at a steady speed). The smallest are points.
  N.radiusPc = lin(1, 0.04, 0.9); N.ageKyr = N.radiusPc / 0.9 * 21;
  double old = clamp01((N.radiusPc - 0.1) / 0.6), c = u(2);
  V axis = randDir(S, 10);
  Shell m{}; m.axis = axis; m.scale = 1; m.twist = 0;
  // Shares: 17% round, 37% elliptical, 24% bipolar (Gaia, 2 kpc), the rest split between multipolar and irregular elliptical.
  N.kind = c < 0.19 ? "round" : c < 0.60 ? "elliptical" : c < 0.86 ? "bipolar" : "multipolar";
  m.a = N.kind == "round" ? lin(3, 0, 0.25) : N.kind == "elliptical" ? lin(3, 0.45, 0.93) : N.kind == "bipolar" ? 1 - std::pow(10, -lin(3, 1.6, 3.4)) : lin(3, 0.2, 0.8);
  m.b = N.kind == "bipolar" ? std::pow(10, lin(4, 0.0, 0.9)) : lin(4, 0.3, 1.5);
  if (N.kind == "multipolar" || (N.kind == "bipolar" && u(5) < 0.4)) {
    int pairs = N.kind == "bipolar" ? 1 : 2 + int(u(6) * 2.2);
    for (int i = 0; i < pairs; i++) {
      V a = i == 0 ? axis : unit(axis + randDir(S, 20 + 2 * i) * lin(30 + i, 0.6, 1.3));
      double L = N.kind == "bipolar" ? lin(33, 1.6, 2.6) : lin(33 + i, 1.5, 2.8), W = L * lin(36 + i, 0.15, 0.36);
      m.lobes.push_back({a, L, W}); if (N.kind != "multipolar" || i == 0 || u(160 + i) < 0.7) m.lobes.push_back({unit(a * -1 + randDir(S, 40 + i) * 0.05), L * lin(43 + i, 0.88, 1.1), W * lin(46 + i, 0.9, 1.1)});
    }
    if (N.kind == "bipolar") m.a = 0.5;
    m.core = N.kind == "bipolar" ? lin(7, 0.28, 0.55) : lin(7, 0.5, 0.95);
  }
  bool point = u(50) < 0.45 * (1 - 0.6 * old);
  if (point) m.twist = lin(51, 0.15, 0.6) * (u(52) < 0.5 ? -1 : 1);
  double thin = u(53);
  m.rim = lin(54, 1.2, 3.2); m.rimH = std::pow(10, lin(55, -1.25, -0.6)); m.body = lin(56, 0.25, 0.8); m.thick = 1 + lin(57, 0.25, 0.9);
  m.lean = N.kind == "bipolar" ? lin(58, 1.4, 2.2) : lin(58, 0.8, 2.2);
  m.fill = std::pow(10, lin(59, -2, -0.6));
  // A steady fast wind sweeps the slow one into a thin clean shell with little behind it.
  if (N.kind != "bipolar" && N.kind != "multipolar" && u(164) < 0.28) { m.body = lin(165, 0.02, 0.14); m.rimH = lin(166, 0.035, 0.09); m.thick = 1 + lin(167, 0.12, 0.35); m.fill = std::pow(10, lin(168, -2.5, -1.2)); }
  double unitR = 1; // the main surface's pole-free scale
  if (u(60) < 0.45) { // an inner, younger bubble with its own axis
    Shell i{}; i.axis = unit(axis + randDir(S, 61) * 0.35); i.scale = lin(63, 0.35, 0.62); i.a = lin(64, 0.3, 0.95); i.b = lin(65, 0.4, 2);
    i.rim = lin(66, 1.4, 3.2); i.rimH = lin(67, 0.03, 0.09); i.body = 0.3; i.thick = 1 + lin(68, 0.1, 0.3); i.lean = 1; i.fill = m.fill * 0.5; i.twist = m.twist * 0.6;
    m.fill = max(m.fill, 0.14); N.shells.push_back(i);
  }
  N.shells.push_back(m);
  if (N.kind != "bipolar" && u(70) < 0.4) { // the ionised older envelope, rounder and fainter
    Shell o{}; o.axis = axis; o.scale = m.thick * lin(71, 0.9, 1.05) * std::pow(1 - min(m.a, 0.9), -0.12); o.a = m.a * 0.5; o.b = m.b;
    o.rim = 0; o.rimH = 1; o.body = lin(72, 0.1, 0.28); o.thick = lin(73, 1.15, 1.6); o.lean = 0.6; o.fill = 0.8 * o.body; N.shells.push_back(o);
  }
  N.freq = lin(80, 1.6, 3.2) / unitR; N.warp = lin(81, 0.03, 0.14) * (0.6 + 0.6 * old); N.clump = lin(82, 0.24, 0.62) + 0.3 * old * u(78); N.stretch = u(79) < 0.6 ? lin(83, 0.6, 1.1) : lin(83, 0.12, 0.6);
  N.threads = u(84) < 0.62 ? lin(85, 0.2, 0.9) : 0; N.lump = lin(86, 0.15, 0.6);
  N.fold = lin(77, 0.2, 1.2);
  N.ism = randDir(S, 87); // Ram pressure of the star's own motion, stronger once the shell has thinned: log-normal in speed and density.
  N.ismPush = min(1.15, std::pow(N.radiusPc / 0.9, 1.5) * 0.42 * std::exp(1.0 * max(-2.0, min(2.0, gaussr(S, 89)))));
  N.lop = randDir(S, 170) * (0.26 * std::exp(0.8 * max(-2.0, min(2.0, gaussr(S, 172)))));
  // One nebula in five has a close pair inside; most strong waists and some others keep the ring they threw off.
  N.torus = u(173) < (N.kind == "bipolar" ? 0.45 : N.kind == "multipolar" ? 0.3 : 0.12) ? lin(174, 1.5, 5) : 0; N.torusR = (N.kind == "bipolar" ? m.core : 1) * lin(175, 0.45, 0.95); N.torusW = lin(176, 0.1, 0.3); N.torusAxis = unit(axis + randDir(S, 177) * 0.15);
  N.q = std::pow(10, lin(90, -0.45, 0.45));
  // The star heats from 30 kK as its nebula grows, the heavier the faster, to 90-220 kK, and cools a little as it fades [A: tracks of Miller Bertolami 2016 in outline].
  { double top = 90 * std::pow(10, 0.38 * std::pow(u(91), 1.6)), rise = lin(178, 0.05, 0.40), x = N.radiusPc / rise; N.starK = (28 + (top - 28) * sstep(0, 1, x)) * (1 - 0.2 * clamp01((N.radiusPc - 0.5) / 0.4)); }
  N.qHe1 = photonsAbove(24.6, N.starK); N.qHe = photonsAbove(54.4, N.starK);
  { double te = min(13800.0, 7500 + 35 * N.starK); N.hot = std::exp(-28800 * (1 / te - 1 / 11500.0)); }
  N.rays = u(179) < 0.4 ? 0.12 + 0.7 * u(180) * u(180) : 0; N.edge = lin(181, 0.05, 0.4); N.slope = 0.85 * u(182) * u(182); N.uLow = std::pow(10, lin(92, -1.25, -0.05));
  N.nitrogen = N.kind == "bipolar" ? lin(93, 1.2, 3.5) : lin(93, 0.6, 1.6); N.dust = N.kind == "bipolar" ? lin(94, 1.2, 5) : lin(94, 0.1, 1.0);
  N.halo = 0.035 * std::pow(10, lin(95, -0.4, 0.4)); N.ringAmp = u(96) < 0.35 ? lin(97, 0.5, 1.4) : 0; N.ringStep = lin(98, 0.12, 0.25); N.ringPhase = u(99);
  double top = 0, reach = 0; // reach: with the tail that the gas streaming past draws out
  for (int i = 0; i < 4000; i++) { V d = randDir(S, 20000 + 2 * i); double m = dot(d, N.ism), k = (1 + N.ismPush * m * std::fabs(m) * 0.5) * std::exp(0.35 * dot(d, N.lop)); for (auto& s : N.shells) { double r = surface(s, d) * s.thick; top = max(top, r); reach = max(reach, r / k); } }
  N.haloR = top * lin(100, 1.8, 3.2);
  // Dense globules with tails: only once the front has had time to break up.
  int count = int((0.12 + old) * std::pow(10, lin(101, 2.0, 4.1)));
  double flat = lin(102, 0.5, 4), knotSize = 0.0026 * std::pow(10, 0.45 * u(103)), knotTail = 0.04 * std::pow(10, 0.7 * u(104));
  for (int i = 0; i < count; i++) {
    V d = randDir(S, 30000 + 8 * i); double cz = dot(d, axis);
    if (rnd(S, 30002 + 8 * i) > std::exp(-flat * cz * cz) * sstep(-0.25, 0.35, fbm(d * 2.2, S ^ 61, 3))) continue;
    double x = 0.88 + 0.75 * std::pow(rnd(S, 30003 + 8 * i), 1.6);
    N.knots.push_back({d, surface(m, d) * x, knotSize * std::pow(10, 0.55 * rnd(S, 30004 + 8 * i) * rnd(S, 30007 + 8 * i)), 0.3 + 1.4 * rnd(S, 30005 + 8 * i) * rnd(S, 30005 + 8 * i), knotTail * (0.4 + 1.2 * rnd(S, 30006 + 8 * i))});
  }
  N.jetLight = 0;
  if (u(110) < 0.33) { // ansae: paired low-ion knots, sometimes joined to the shell by a thin jet
    N.jet = unit(axis + randDir(S, 111) * 0.25); N.jetBend = lin(113, -0.35, 0.35); N.jetLight = u(114) < 0.5 ? lin(115, 0.5, 2) : 0;
    int n = 1 + int(u(116) * 2.5);
    for (int i = 0; i < n; i++) for (int sg = -1; sg <= 1; sg += 2) {
      double r = max(1.0, surface(m, N.jet)) * (m.thick * lin(117, 0.95, 1.3) + 0.22 * i) * lin(120 + 2 * i + (sg > 0), 0.96, 1.04);
      V d = rotate(N.jet, unit(cross(N.jet, V{0.6, 0, 0.8})), N.jetBend * (r - 1)) * sg;
      N.ansae.push_back({d, r, lin(130 + 2 * i + (sg > 0), 0.035, 0.07), lin(140, 1.6, 4), 0});
    }
  }
  N.star = lin(150, 0.6, 1.4) * std::pow(10, -0.9 * old);
  V z = randDir(S, 151); N.view = z; N.up = unit(cross(z, std::fabs(z.z) < 0.9 ? V{0, 0, 1} : V{1, 0, 0}));
  N.up = rotate(N.up, z, 2 * M_PI * u(153));
  N.rOut = 1.08 * reach; for (auto& a : N.ansae) N.rOut = max(N.rOut, (a.r + 3 * a.size) * 1.03);
  N.haloR = max(N.haloR, 1.1 * N.rOut);
  return N;
}

// ---- grid
static V octDir(double u, double v) { double fx = 2 * u - 1, fy = 2 * v - 1, z = 1 - std::fabs(fx) - std::fabs(fy); if (z < 0) { double x = fx; fx = (1 - std::fabs(fy)) * (x >= 0 ? 1 : -1); fy = (1 - std::fabs(x)) * (fy >= 0 ? 1 : -1); } return unit({fx, fy, z}); }
static void octUv(V d, double& u, double& v) { double s = 1 / (std::fabs(d.x) + std::fabs(d.y) + std::fabs(d.z)), x = d.x * s, y = d.y * s; if (d.z < 0) { double a = x; x = (1 - std::fabs(y)) * (a >= 0 ? 1 : -1); y = (1 - std::fabs(a)) * (y >= 0 ? 1 : -1); } u = .5 * x + .5; v = .5 * y + .5; }
static const int CH = 6; // He II, [O III], H-beta, [N II], [S II], dust
static const double POW = 1.3;
struct Grid {
  int n, m; double R; vector<float> a, end;
  float* at(int i, int j, int k) { return &a[(size_t)CH * (((size_t)j * n + i) * m + k)]; }
  size_t wrap(int i, int j) const { if (i < 0) { i = -1 - i; j = n - 1 - j; } else if (i >= n) { i = 2 * n - 1 - i; j = n - 1 - j; } if (j < 0) { j = -1 - j; i = n - 1 - i; } else if (j >= n) { j = 2 * n - 1 - j; i = n - 1 - i; } return (size_t)j * n + i; }
};
struct Lines { double he, o3, hb, n2, s2, dust, use, useHe; };
// Light of gas of density rho at r, with shares s and sHe of the star's photons left.
static Lines shine(const Nebula& N, double rho, double r, double s, double sHe, double sHe1, double unitU) {
  double U = s * unitU / (max(rho, 1e-6) * r * r);
  double ion = U / (U + 0.012 * N.uLow), helium = sHe1 / (sHe1 + 0.05), low = 1 - helium / (1 + std::pow(U / (0.25 * N.uLow), -1.8)), he = sHe / (sHe + 0.05);
  double em = rho * rho * ion;
  Lines L; L.he = em * he * 0.9; L.hb = em; L.o3 = em * 13 * N.hot * (1 - low) * (1 - 0.62 * he); L.n2 = em * 5.5 * std::pow(N.hot, 0.75) * N.nitrogen * low * ion; L.s2 = em * 1.6 * low * low * ion;
  L.dust = N.dust * rho * (0.06 + 0.94 * (1 - ion)); return L;
}
static Grid fill(const Nebula& N, int n, int m) {
  Grid G; G.n = n; G.m = m; G.R = N.rOut; G.a.assign((size_t)n * n * m * CH, 0); G.end.assign((size_t)n * n * 3, 0);
  vector<float> rho((size_t)n * n * m), S((size_t)n * n * m), H((size_t)n * n * m), H1((size_t)n * n * m);
  auto rad = [&](double k) { return N.rOut * std::pow(k / m, POW); };
  #pragma omp parallel for schedule(dynamic, 4)
  for (int j = 0; j < n; j++) for (int i = 0; i < n; i++) { V d = octDir((i + .5) / n, (j + .5) / n); float* o = &rho[((size_t)j * n + i) * m]; for (int k = 0; k < m; k++) o[k] = gas(N, d, rad(k + .5)); }
  // Knots, ansae and jets go straight onto the grid. A globule's ablated gas trails it, thickest at the shadow's edge.
  auto stamp = [&](const Knot& K, bool round) {
    double reach = 3.2 * K.size / K.r, u, v; octUv(K.dir, u, v); int w = int(reach * n * 0.75) + 2, ci = int(u * n), cj = int(v * n);
    for (int dj = -w; dj <= w; dj++) for (int di = -w; di <= w; di++) {
      int ii = ci + di, jj = cj + dj; if (ii < -n / 2 || jj < -n / 2 || ii >= n * 3 / 2 || jj >= n * 3 / 2) continue;
      size_t c = G.wrap(ii, jj); V d = octDir((c % n + .5) / n, (c / n + .5) / n); double th = len(d - K.dir) * K.r / K.size; if (th > 3.2) continue;
      auto lumps = [&](double r) { return round ? std::exp(2.2 * fbm(d * (K.r * 0.8 / K.size) + V{0, 0, (r - K.r) * 0.8 / K.size}, N.seed ^ 71, 3)) : 1; };
      float* o = &rho[c * m];
      for (int k = 0; k < m; k++) {
        double r = rad(k + .5), z = (r - K.r) / K.size; if (z < -3.2) continue; if (z > 3.2 && (round || r > K.r + K.tail)) break;
        double g = K.peak * std::exp(-0.5 * (th * th + z * z)) * lumps(r);
        if (!round && z > 0) { double t = (r - K.r) / K.tail, e = (th - 1.1 - 0.5 * t) / 0.45; g += 0.16 * K.peak * std::exp(-0.5 * e * e) * std::pow(max(0.0, 1 - t), 1.5) * (1 - std::exp(-z)); }
        o[k] += g;
      }
    }
  };
  // Globules on the grid only shade what lies behind them; what shows of them is drawn at the picture's own scale (main).
  for (auto& K : N.knots) if (K.size * n > 2.5) stamp(Knot{K.dir, K.r, K.size, 3 * K.peak, 0.02}, false);
  for (auto& K : N.ansae) stamp(K, true);
  if (N.jetLight > 0 && N.ansae.size() > 1) {
    #pragma omp parallel for schedule(dynamic, 8)
    for (int j = 0; j < n; j++) for (int i = 0; i < n; i++) { V d = octDir((i + .5) / n, (j + .5) / n); float* o = &rho[((size_t)j * n + i) * m]; if (std::fabs(dot(d, N.jet)) < 0.7) continue;
      for (int k = 0; k < m; k++) { double r = rad(k + .5), sg = dot(d, N.jet) > 0 ? 1 : -1; if (r < 0.3 || r > N.ansae[sg > 0 ? 1 : 0].r) continue;
        V a = rotate(N.jet, unit(cross(N.jet, V{0.6, 0, 0.8})), N.jetBend * (r - 1)) * sg; double q = len(d - a) * r / 0.022; if (q < 4) o[k] += N.jetLight * 0.6 * std::exp(-0.5 * q * q) * (1 + 0.8 * noise(V{r * 14, sg * 3, 0}, N.seed ^ 72)); } }
  }
  // The star's light: photons a full sphere of this gas could use set the scale; N.q is the share it gets.
  double need = 0, wsum = 0;
  #pragma omp parallel for reduction(+ : need, wsum)
  for (int j = 0; j < n; j++) for (int i = 0; i < n; i++) { V o{2 * (i + .5) / n - 1, 2 * (j + .5) / n - 1, 0}; double z = 1 - std::fabs(o.x) - std::fabs(o.y); double fx = o.x, fy = o.y; if (z < 0) { fx = 1 - std::fabs(o.y); fy = 1 - std::fabs(o.x); }
    double w = std::pow(fx * fx + fy * fy + z * z, -1.5), t = 0; float* p = &rho[((size_t)j * n + i) * m]; for (int k = 0; k < m; k++) { double r = rad(k + .5); t += (double)min(p[k], 4.0f) * min(p[k], 4.0f) * r * r * (rad(k + 1) - rad(k)); } need += w * t; wsum += w; }
  need /= wsum; double Q = need * N.q, QH = need * N.q * N.qHe, Q1 = need * N.q * N.qHe1;
  #pragma omp parallel for schedule(dynamic, 8)
  for (int c = 0; c < n * n; c++) { double s = Q, h = QH, g = Q1; float* p = &rho[(size_t)c * m]; for (int k = 0; k < m; k++) { double r = rad(k + .5), use = (double)p[k] * p[k] * r * r * (rad(k + 1) - rad(k)); double s1 = s * std::exp(-use / max(s, 1e-9 * Q)), h1 = h * std::exp(-0.55 * use / max(h, 1e-9 * Q)), g1 = g * std::exp(-0.12 * use / max(g, 1e-9 * Q)); H1[(size_t)c * m + k] = .5 * (g + g1) / Q1; g = g1;
      S[(size_t)c * m + k] = .5 * (s + s1) / Q; H[(size_t)c * m + k] = .5 * (h + h1) / QH; s = s1; h = h1; } G.end[3 * c] = s / Q; G.end[3 * c + 1] = h / QH; G.end[3 * c + 2] = g / Q1; }
  // Light from the glowing gas itself reaches into shadows: a share of the mean over neighbouring directions.
  int bl = max(1, n / 48);
  vector<float> B(S.size()), T(S.size());
  #pragma omp parallel for
  for (int j = 0; j < n; j++) for (int i = 0; i < n; i++) for (int k = 0; k < m; k++) { float t = 0; for (int d = -bl; d <= bl; d += max(1, bl / 4)) t += S[G.wrap(i + d, j) * m + k]; T[((size_t)j * n + i) * m + k] = t / (2 * (bl / max(1, bl / 4)) + 1); }
  #pragma omp parallel for
  for (int j = 0; j < n; j++) for (int i = 0; i < n; i++) for (int k = 0; k < m; k++) { float t = 0; for (int d = -bl; d <= bl; d += max(1, bl / 4)) t += T[G.wrap(i, j + d) * m + k]; B[((size_t)j * n + i) * m + k] = t / (2 * (bl / max(1, bl / 4)) + 1); }
  #pragma omp parallel for
  for (int c = 0; c < n * n; c++) for (int k = 0; k < m; k++) { size_t q = (size_t)c * m + k; double r = rad(k + .5); double s = 0.88 * S[q] + 0.12 * B[q];
    Lines L = shine(N, rho[q], r, s, H[q], H1[q], N.q); float* o = &G.a[CH * q]; o[0] = L.he; o[1] = L.o3; o[2] = L.hb; o[3] = L.n2; o[4] = L.s2; o[5] = L.dust; }
  return G;
}

static const int SL = 24;   // depths at which dust in front of a globule is known
int main(int c, char** v) {
  if (c == 3 && !strcmp(v[1], "probe")) { // densities at fixed places, for the twin's test
    Nebula N = draw(strtoul(v[2], 0, 10)); printf("[%s, %.9g, %.9g", v[2], N.radiusPc, N.rOut);
    for (int i = 0; i < 12; i++) printf(", %.9g", gas(N, randDir(9, 2 * i), 0.15 + 0.17 * i)); printf("]\n"); return 0;
  }
  if (c < 3) return 1;
  uint32_t seed = strtoul(v[1], 0, 10); int size = c > 3 ? atoi(v[3]) : 1000, n = c > 4 ? atoi(v[4]) : 512, m = c > 5 ? atoi(v[5]) : 256;
  Nebula N = draw(seed);
  Grid G = fill(N, n, m);
  // Frame: the shells' own extent on the sky.
  V x = N.up, y = cross(N.view, x), z = N.view; double ext = 0;
  for (int i = 0; i < 4000; i++) { V d = randDir(5, 2 * i); for (auto& s : N.shells) if (s.body > 0.09 || s.rim > 0) { V p = d * (surface(s, d) * s.thick); ext = max(ext, max(std::fabs(dot(p, x)), std::fabs(dot(p, y)))); } }
  for (auto& a : N.ansae) { V p = a.dir * a.r; ext = max(ext, max(std::fabs(dot(p, x)), std::fabs(dot(p, y)))); }
  double half = 1.16 * ext * (1 + 0.55 * N.ismPush), px = 2 * half / size;
  vector<float> img((size_t)size * size * 5), slab((size_t)size * size * SL);
  #pragma omp parallel for schedule(dynamic, 8)
  for (int j = 0; j < size; j++) { vector<float> f(CH); for (int i = 0; i < size; i++) {
    double X = -half + (i + .5) * px, Y = half - (j + .5) * px, b2 = X * X + Y * Y; double sum[5] = {0}, tau = 0;
    double Z = std::sqrt(max(0.0, N.haloR * N.haloR - b2)), zg = std::sqrt(max(0.0, G.R * G.R - b2)); double t = -Z; int done = 0; double jit = (hash3(i, j, 3, seed) >> 8) / 16777216.0; bool first = true;
    if (Z > 0) while (t < Z) {
      bool in = std::fabs(t) < zg; double dt = in ? 0.0055 * G.R : 0.025 * G.R; if (!in && t < -zg) dt = min(dt, -zg - t + 1e-6);
      if (first) { dt *= jit; first = false; if (dt <= 0) dt = 1e-4; }
      V p = x * X + y * Y + z * (t + .5 * dt); double r = len(p); V d = unit(p); double uu, vv; octUv(d, uu, vv);
      double fx = uu * n - .5, fy = vv * n - .5; int i0 = (int)std::floor(fx), j0 = (int)std::floor(fy); fx -= i0; fy -= j0; double e[CH] = {0};
      if (r < G.R) {
        double fk = std::pow(r / G.R, 1 / POW) * m - .5; int k0 = (int)std::floor(fk); fk -= k0; int ka = max(0, min(m - 1, k0)), kb = max(0, min(m - 1, k0 + 1));
        for (int q = 0; q < 4; q++) { double w = ((q & 1) ? fx : 1 - fx) * ((q >> 1) ? fy : 1 - fy); const float* o = &G.a[CH * m * G.wrap(i0 + (q & 1), j0 + (q >> 1))]; for (int h = 0; h < CH; h++) e[h] += w * ((1 - fk) * o[CH * ka + h] + fk * o[CH * kb + h]); }
      } else {
        double s = 0, h = 0, g = 0; for (int q = 0; q < 4; q++) { double w = ((q & 1) ? fx : 1 - fx) * ((q >> 1) ? fy : 1 - fy); size_t o = G.wrap(i0 + (q & 1), j0 + (q >> 1)); s += w * G.end[3 * o]; h += w * G.end[3 * o + 1]; g += w * G.end[3 * o + 2]; }
        double e0 = noise(d * 3 + V{r, 0, 0}, N.seed ^ 51), m1 = 1 + .5 * N.ismPush * dot(d, N.ism);
        Lines L = shine(N, wind(N, d, r * m1, 0.5 * G.R, 0.3 * e0, std::exp(0.8 * e0)), r, .9 * s + .02, h, g, N.q); e[0] = L.he; e[1] = L.o3; e[2] = L.hb; e[3] = L.n2; e[4] = L.s2; e[5] = L.dust;
      }
      double a = std::exp(-tau), dk = e[5] * dt; for (int h = 0; h < 5; h++) sum[h] += e[h] * dt * a * (dk > 1e-6 ? (1 - std::exp(-dk)) / dk : 1); tau += dk; t += dt;
      if (t < zg) { int q = min(SL - 1, max(0, int((t / G.R + 1) * .5 * SL))); for (; done < q; done++) slab[((size_t)j * size + i) * SL + done] = tau; }
    }
    for (; done < SL; done++) slab[((size_t)j * size + i) * SL + done] = tau;
    for (int h = 0; h < 5; h++) img[((size_t)j * size + i) * 5 + h] = sum[h];
  } }
  // Globules: a dense neutral ball with a bright skin of ionised gas on the star's side, and a tail in its shadow lit from its
  // edges. The ball hides what lies behind it. Skins shine in H-alpha and [N II], thinly in [O III].
  double skin = 0; { vector<float> y(size * size); for (int i = 0; i < size * size; i++) y[i] = img[(size_t)5 * i + 2]; auto mid = y.begin() + y.size() * 9 / 10; std::nth_element(y.begin(), mid, y.end()); skin = *mid; }
  for (auto& K : N.knots) {
    V P = K.dir * K.r; double X = dot(P, x), Y = dot(P, y), Zp = dot(P, z), rp = std::sqrt(X * X + Y * Y), sn = rp / K.r, cs = -Zp / K.r;  // cs > 0: the lit side is turned away from us
    double ux = X / max(rp, 1e-9), uy = Y / max(rp, 1e-9), s0 = max(K.size, 0.55 * px), keep = (K.size / s0) * (K.size / s0), tail = K.tail * sn, R = 3 * s0 + tail;
    int i0 = max(0, int((X + half - R) / px)), i1 = min(size - 1, int((X + half + R) / px)), j0 = max(0, int((half - Y - R) / px)), j1 = min(size - 1, int((half - Y + R) / px));
    int ci = min(size - 1, max(0, int((X + half) / px))), cj = min(size - 1, max(0, int((half - Y) / px))), q = min(SL - 1, max(0, int((Zp / G.R + 1) * .5 * SL)));
    double front = std::exp(-slab[((size_t)cj * size + ci) * SL + q]), behind = clamp01(.5 - .5 * Zp / 1.2), lit = K.peak * skin * std::pow(max(K.r, 0.3), -1.0) * front * keep;
    for (int j = j0; j <= j1; j++) for (int i = i0; i <= i1; i++) {
      double a = -half + (i + .5) * px - X, b = half - (j + .5) * px - Y, al = (a * ux + b * uy) / s0, ac = std::fabs(a * uy - b * ux) / s0, rr = std::sqrt(al * al + ac * ac);
      double cap = std::exp(-0.5 * (rr - 1) * (rr - 1) / 0.12) * (0.12 + 0.88 * clamp01(0.5 - 0.62 * sn * al / max(rr, .3))) + 0.35 * max(0.0, -cs) * std::exp(-0.5 * rr * rr);
      double t = al * s0 / max(tail, 1e-9), wide = 1 + 0.5 * clamp01(t), body = al > 0 && t < 1 ? std::pow(1 - t, 1.3) * (1 - std::exp(-al)) : 0, edge = body * 0.22 * std::exp(-0.5 * std::pow((ac - 0.9 * wide) / 0.35, 2));
      double hide = keep * (0.8 * std::exp(-0.5 * std::pow(rr / 0.85, 4)) + 0.25 * body * std::exp(-0.5 * std::pow(ac / wide, 4))) * behind;
      float* o = &img[((size_t)j * size + i) * 5]; double e = lit * (cap + edge);
      o[0] *= 1 - hide; o[1] *= 1 - hide; o[2] *= 1 - hide; o[3] *= 1 - hide; o[4] *= 1 - hide;
      o[1] += 0.8 * e * N.hot; o[2] += e; o[3] += 5.0 * N.nitrogen * e; o[4] += 1.2 * e;
    }
  }
  FILE* o = fopen(v[2], "wb"); fwrite(img.data(), 4, img.size(), o); fclose(o);
  o = fopen((std::string(v[2]) + ".json").c_str(), "w");
  fprintf(o, "{\"seed\":%u,\"kind\":\"%s\",\"radiusPc\":%.3f,\"shells\":%zu,\"knots\":%zu,\"ansae\":%zu,\"twist\":%.2f,\"a\":%.4f,\"b\":%.2f,\"q\":%.2f,\"qHe\":%.3f,\"uLow\":%.2f,\"threads\":%.2f,\"clump\":%.2f,\"stretch\":%.2f,\"warp\":%.2f,\"ism\":%.2f,\"ring\":%.2f,\"dust\":%.2f,\"fill\":%.3f,\"lobes\":%zu,\"star\":%.2f,\"half\":%.3f,\"starK\":%.0f,\"rays\":%.2f,\"torus\":%.2f,\"av\":%.2f}\n",
    seed, N.kind.c_str(), N.radiusPc, N.shells.size(), N.knots.size(), N.ansae.size(), N.shells.back().twist, N.shells[N.shells.size() > 1 && N.shells[0].scale < .7 ? 1 : 0].a, N.shells[0].b, N.q, N.qHe, N.uLow, N.threads, N.clump, N.stretch, N.warp, N.ismPush, N.ringAmp, N.dust, N.shells[0].fill, N.shells[0].lobes.size() + N.shells.back().lobes.size(), N.star, half, N.starK, N.rays, N.torus, 0.8 * std::exp(0.8 * max(-2.0, min(1.8, gaussr(N.seed, 183)))));
  fclose(o); return 0;
}
