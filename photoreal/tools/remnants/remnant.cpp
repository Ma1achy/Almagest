// Remnants, pulsar nebulae and wind bubbles as folded sheets (docs/objects/dying-stars.md section 3 A, B, D).
//   remnant gas.bin out.f32 class seed px [N zoom cx cy]     class: old ia cc pwn wind
// Writes px x px x 3 floats: H-alpha with [N II] [S II]; [O III]; smooth synchrotron light.
#include "sheet.h"
#include <string>
struct Rng { uint32_t s; float operator()() { s = s * 747796405u + 2891336453u; uint32_t w = ((s >> ((s >> 28) + 4)) ^ s) * 277803737u; return ((w >> 22) ^ w) / 4294967296.f; }
  float in(float a, float b) { return a + (b - a) * (*this)(); } float gauss() { return std::sqrt(-2 * std::log(std::max(1e-9f, (*this)()))) * std::cos(6.2831853f * (*this)()); } };
struct Sheet { Map m; float lead, thick; };   // channels: radius, Ha light per solid angle, [O III], lag of the Ha layer
static int N = 896;
static std::vector<V3> dirs; static float texel;
static float fbm(V3 p, int oct, float gain = 0.5f) { float s = 0, a = 1, t = 0; for (int o = 0; o < oct; o++) { s += a * Gas::noise(p.x + 7.1f * o, p.y + 3.7f * o, p.z + 1.3f * o); t += a * a; a *= gain; p = p * 2.03f; } return s / (0.27f * std::sqrt(t)); }

struct Front { Map R; std::vector<float> n, v; float mean; };
// Carries a front from r0 to about Rf (pc) through the gas at c0 (kpc).
static Front carry(const Gas& gas, const double* c0, float Rf, float r0, float soft, V3 axis, float stretch, float depth, Rng& rnd) {
  auto dens = [&](V3 p, float fp) { return std::pow(gas.at(c0[0] + p.x * 1e-3, c0[1] + p.y * 1e-3, c0[2] + p.z * 1e-3, fp * 1e-3f) + 0.02f, soft); };
  double lm = 0; for (int i = 0; i < 6000; i++) lm += std::log(dens(octDir(rnd(), rnd()) * (Rf * std::cbrt(rnd())), 0.02f * Rf)); float mean = std::exp(lm / 6000);
  const int steps = 56, h = N / 2; float hw = std::sqrt(4 * 3.14159265f) / h;
  Front F{Map(N, 1), std::vector<float>(size_t(N) * N), std::vector<float>(size_t(N) * N), 0}; Map& M = F.R;
  for (auto& x : M.a) x = r0;
  Map G(h, 1), T(N, 1), O(N, 1);
  for (int s = 0; s < steps; s++) {
    float r = r0 * std::pow(Rf / r0, (s + .5f) / steps), step = r * std::log(Rf / r0) / steps; M.wrap();
    // The gas has no detail below its footprint, so half the map's grid is enough for it.
#pragma omp parallel for schedule(dynamic, 8)
    for (int j = 0; j < h; j++) for (int i = 0; i < h; i++) { V3 d = octDir((i + .5f) / h, (j + .5f) / h); float R0 = 0.25f * (*M.at(2 * i, 2 * j) + *M.at(2 * i + 1, 2 * j) + *M.at(2 * i, 2 * j + 1) + *M.at(2 * i + 1, 2 * j + 1));
      *G.at(i, j) = std::log(dens(d * R0, hw * R0) / mean); }
    G.wrap();
#pragma omp parallel for schedule(dynamic, 8)
    for (int j = 0; j < N; j++) for (int i = 0; i < N; i++) {
      size_t t = size_t(j) * N + i; float g; G.read(dirs[t], &g); float R0 = *M.at(i, j), al = dot(dirs[t], axis);
      float eq = std::exp(-0.5f * clampf(g, -3.2f, 3.6f)) * (1 + stretch * (1.5f * al * al - 0.5f)), k = 1 - std::exp(-step / (depth * R0));
      F.n[t] = s ? F.n[t] + k * (g - F.n[t]) : g; F.v[t] = s ? F.v[t] + k * (eq - F.v[t]) : 1;
      *T.at(i, j) = std::max(0.02f, F.v[t]) * step;
    }
    T.wrap();
#pragma omp parallel for schedule(dynamic, 8)
    for (int j = 0; j < N; j++) for (int i = 0; i < N; i++) {
      V3 d = dirs[size_t(j) * N + i]; float best = 0; const int K = 4;
      for (int b = -K; b <= K; b++) for (int a = -K; a <= K; a++) {
        float R1 = *M.at(i + a, j + b), g = *T.at(i + a, j + b), th2; int p = i + a, q = j + b;
        if (p >= 0 && q >= 0 && p < N && q < N) { V3 e = dirs[size_t(q) * N + p] - d; th2 = dot(e, e); } else th2 = (a * a + b * b) * texel * texel;
        best = std::max(best, R1 + g - R1 * R1 * th2 / (2 * g));
      }
      *O.at(i, j) = best;
    }
    std::swap(M.a, O.a); M.blur(0, 0.6f);
  }
  double q = 0, w = 0; for (int j = 0; j < N; j++) for (int i = 0; i < N; i++) { q += *M.at(i, j); w++; } F.mean = q / w;
  return F;
}
// Wrinkles of measured slope: amplitude about 0.05 of the wavelength at every scale (Raymond+2020), bulges round and
// creases sharp, drawn out along the field.
static float wrinkle(V3 d, V3 field, float along, float top, float slope, float off, int oct, float* gather = nullptr) {
  V3 p = d + field * (dot(d, field) * (along - 1)); float s = 0, lam = top;
  // gather: a cooled shell is thin and heavy, so its gas slides into the creases (Vishniac's instability).
  float c = 0, cw = 0, a = 1;
  for (int o = 0; o < oct; o++) { V3 q = p * (1 / lam); float n = Gas::noise(q.x + off + 5.3f * o, q.y + 2.9f * o, q.z - 1.7f * o) / 0.27f; s += slope * lam * (0.75f * n + 0.45f * (std::fabs(n) - 0.8f)); lam *= 0.52f;
    if (gather && o < 4) { c += a * std::exp(-0.5f * n * n / 0.02f) / 0.14f; cw += a; a *= 0.8f; } }
  if (gather) *gather = c / cw;
  return s;
}
struct Cell { float edge, bright; };
// Distance to the nearest cell edge and a brightness of that edge's own (0..1).
static Cell cells(V3 p) {
  float cx = std::floor(p.x), cy = std::floor(p.y), cz = std::floor(p.z), f1 = 1e9, f2 = 1e9; uint32_t h1 = 0, h2 = 0;
  auto H = [](int x, int y, int z) { uint32_t h = uint32_t(x) * 0x8da6b343u + uint32_t(y) * 0xd8163841u + uint32_t(z) * 0xcb1ab31fu; h = (h ^ (h >> 16)) * 0x7feb352du; h = (h ^ (h >> 15)) * 0x846ca68bu; return h ^ (h >> 16); };
  for (int k = -1; k <= 1; k++) for (int j = -1; j <= 1; j++) for (int i = -1; i <= 1; i++) {
    uint32_t h = H(int(cx) + i, int(cy) + j, int(cz) + k); float x = cx + i + (h & 1023) / 1023.f - p.x, y = cy + j + ((h >> 10) & 1023) / 1023.f - p.y, z = cz + k + ((h >> 20) & 1023) / 1023.f - p.z, q = x * x + y * y + z * z;
    if (q < f1) { f2 = f1; h2 = h1; f1 = q; h1 = h; } else if (q < f2) { f2 = q; h2 = h; }
  }
  uint32_t e = (h1 ^ h2) * 0x9E3779B1u; return {std::sqrt(f2) - std::sqrt(f1), (e >> 12) / 1048575.f};
}
// Angle from the nearest thread: the lines on which a smooth field passes zero run long and never stop short.
static float thread(V3 d, float scale, V3 seed) {
  auto g = [&](V3 e) { V3 q = e * scale + seed; q = q + V3{Gas::noise(q.x * 2.3f, q.y * 2.3f, q.z * 2.3f), Gas::noise(q.x * 2.3f + 5, q.y * 2.3f, q.z * 2.3f + 3), Gas::noise(q.x * 2.3f, q.y * 2.3f + 8, q.z * 2.3f + 6)} * 0.55f; return fbm(q, 2, 0.30f); };
  V3 u = norm(cross(d, std::fabs(d.x) < 0.7f ? V3{1, 0, 0} : V3{0, 1, 0})), v = cross(d, u); const float e = 0.004f; float c = g(d), a = (g(d + u * e) - c) / e, b = (g(d + v * e) - c) / e;
  return std::fabs(c) / std::max(std::sqrt(a * a + b * b), 0.8f * scale);
}
// The value below which a share f of the directions lies.
static float quantile(std::vector<float> v, float f) { size_t k = std::min(v.size() - 1, size_t(f * v.size())); std::nth_element(v.begin(), v.begin() + k, v.end()); return v[k]; }
static float solid(int i, int j) { float x = 2 * (i + .5f) / N - 1, y = 2 * (j + .5f) / N - 1, z = 1 - std::fabs(x) - std::fabs(y); if (z < 0) { float a = 1 - std::fabs(y), b = 1 - std::fabs(x); x = a; y = b; } return std::pow(x * x + y * y + z * z, -1.5f); }

int main(int argc, char** argv) {
  Gas gas; if (argc < 6 || !gas.load(argv[1])) return 1;
  std::string cls = argv[3]; int seed = atoi(argv[4]), W = atoi(argv[5]); if (argc > 6) N = atoi(argv[6]);
  float zoom = argc > 7 ? atof(argv[7]) : 1, cx = argc > 8 ? atof(argv[8]) : 0, cy = argc > 9 ? atof(argv[9]) : 0;
  Rng rnd{uint32_t(seed) * 7919u + 17u}; for (int i = 0; i < 8; i++) rnd();
  texel = std::sqrt(4 * 3.14159265f) / N; dirs.resize(size_t(N) * N);
#pragma omp parallel for
  for (int j = 0; j < N; j++) for (int i = 0; i < N; i++) dirs[size_t(j) * N + i] = octDir((i + .5f) / N, (j + .5f) / N);
  float th = 6.2831853f * rnd(), rg = 5 + 5 * rnd(); double c0[3] = {rg * std::cos(th), rg * std::sin(th), 0.1 * (rnd() - 0.5)};
  V3 field = norm({rnd.gauss(), rnd.gauss(), 0.5f * rnd.gauss()}), axis = norm({rnd.gauss(), rnd.gauss(), rnd.gauss()}); float off = 100 * rnd();
  std::vector<Sheet> S; float Rf = 1, synR = 0; V3 synA{1, 0, 0}; float synQ = 1;
  auto fill = [&](float lead, float thick, auto fn) { S.push_back({Map(N, 4), lead, thick}); Map& m = S.back().m;
#pragma omp parallel for schedule(dynamic, 8)
    for (int j = 0; j < N; j++) for (int i = 0; i < N; i++) fn(size_t(j) * N + i, dirs[size_t(j) * N + i], i, j, m.at(i, j));
    m.wrap(); return S.size() - 1; };
  if (cls == "old") {
    // Log-normal density (factor 5 [R16], raised: optical remnants sit in dense gas) and energy; caught near shell formation.
    float n0 = std::exp(std::log(1.0f) + 0.9f * clampf(rnd.gauss(), -1.5f, 1.8f)), E = std::exp(std::log(0.6f) + 0.6f * clampf(rnd.gauss(), -1.5f, 1.5f));
    float tsf = 44 * std::pow(E, .22f) * std::pow(n0, -.55f), Rsf = 22.6f * std::pow(E, .29f) * std::pow(n0, -.42f), a = std::exp(rnd.in(-1.1f, 0.7f)), t = tsf * a;
    Rf = Rsf * std::pow(a, a > 1 ? 2 / 7.f : 0.4f); float v0 = (a > 1 ? 2 / 7.f : 0.4f) * Rf / t * 978, soft = rnd.in(0.35f, 0.7f), along = rnd.in(0.18f, 0.7f), slope = rnd.in(0.035f, 0.085f), top = rnd.in(0.3f, 0.6f);
    Front F = carry(gas, c0, Rf, 0.25f * Rf, soft, axis, 0, 0.06f, rnd);
    float more = 0.85f / soft, heapy = rnd.in(0.45f, 0.85f);   // the light follows the gas itself, not the smoother gas that sets the speed
    // Column still short of cooling, as a share of the shell: the 30-70 % of directions with the densest gas shine.
    fprintf(stderr, "old %d: n0 %.2f E51 %.2f t %.1f kyr (%.2f of shell time) R %.1f pc v %.0f km/s soft %.2f slope %.3f\n", seed, n0, E, t, a, F.mean, v0, soft, slope);
    V3 lop = norm({rnd.gauss(), rnd.gauss(), rnd.gauss()});
    // Only the denser part of the surroundings cools in time [A]: 15-60 % of the directions, more for older ones.
    float cover = clampf(0.30f + 0.18f * std::log(a) + 0.12f * rnd.gauss(), 0.12f, 0.6f); std::vector<float> X(size_t(N) * N);
    auto depth = [&](size_t k, V3 d) { float g = more * F.n[k] + 0.7f * dot(d, lop); return std::log10(std::exp(g)) - 4.2f * std::log10(F.v[k]); };
    for (size_t k = 0; k < X.size(); k++) X[k] = depth(k, dirs[k]);
    float cut = quantile(X, 1 - cover); fprintf(stderr, "  %.0f%% of directions cooling\n", 100 * cover);
    fill(0.0008f * F.mean, 0, [&](size_t k, V3 d, int i, int j, float* o) {
      float R = *F.R.at(i, j), g = more * F.n[k] + 0.7f * dot(d, lop), v7 = v0 * F.v[k] / 100, n = n0 * std::exp(clampf(g, -4, 3));
      float heap; R *= 1 + wrinkle(d, field, along, top, slope, off, 7, &heap);
      V3 st = d + field * (dot(d, field) * (along - 1)); st = st + V3{fbm(d * 2.f, 3), fbm(d * 2.f + V3{4, 4, 1}, 3), fbm(d * 2.f + V3{8, 1, 4}, 3)} * 0.10f;
      // The two layers cool over different depths, so they remember different gas: each has patches of its own.
      float x0 = 0.8f * (depth(k, d) - cut), x = x0 + 0.4f * fbm(st * 1.6f + V3{off, 0, 0}, 4, 0.5f), y = x0 + 0.4f * fbm(st * 1.7f + V3{off, 30, 0}, 4, 0.5f);
      float streak = (1 - heapy + heapy * heap) * std::exp(0.45f * fbm(st * 2.5f + V3{off, 60, 0}, 4, 0.55f)), streak2 = (1 - 0.6f * heapy + 0.6f * heapy * heap) * std::exp(0.45f * fbm(st * 2.5f + V3{off, 90, 0}, 4, 0.55f));
      float hb = 7.44e-6f * std::pow(v7, 2.41f) * n * R * R, thin = 0.05f * n * v7 * 7.44e-6f * R * R * smooth(1.8f, 2.5f, v7);
      o[0] = R; o[1] = 3 * hb * streak * smooth(0.0f, 0.9f, x) + thin;
      o[2] = 3.6f * hb * streak2 * smooth(-0.1f, 0.7f, y) * smooth(0.8f, 1.2f, v7) * (1 - 0.8f * smooth(0.8f, 1.6f, y));
      // Hydrogen shines where the gas has cooled, behind the oxygen: further behind where the shock slowed long ago.
      o[3] = R * (0.001f + 0.006f * smooth(0.3f, 1.6f, x) + 0.35f * wrinkle(d, field, along, 0.06f, 0.05f, off + 40, 3));
    });
  } else if (cls == "ia") {
    float n0 = std::exp(rnd.in(std::log(0.04f), std::log(0.6f))), t = rnd.in(0.4f, 1.6f), E = 1, ve = std::sqrt(10 / 3.f / 1.4f / 1.989f) * 1e4f;
    float a = ve * t / 978, b = 5 * std::pow(E / n0, .2f) * std::pow(t, .4f); Rf = std::pow(std::pow(a, -5.f) + std::pow(b, -5.f), -.2f);
    Front F = carry(gas, c0, Rf, 0.3f * Rf, rnd.in(0.10f, 0.25f), axis, 0, 0.08f, rnd); float v0 = 0.55f * Rf / t * 978;
    fprintf(stderr, "ia %d: n0 %.2f t %.2f kyr R %.1f pc v %.0f km/s\n", seed, n0, t, F.mean, v0);
    float cover = rnd.in(0.06f, 0.22f), slope = rnd.in(0.02f, 0.045f); V3 lop = norm({rnd.gauss(), rnd.gauss(), rnd.gauss()});
    std::vector<float> X(size_t(N) * N);
#pragma omp parallel for
    for (size_t k = 0; k < X.size(); k++) { V3 d = dirs[k]; X[k] = 0.35f * fbm(d * 1.5f + V3{off, 0, 0}, 3, 0.5f) + 0.8f * F.n[k] + 1.2f * dot(d, lop); }
    float cut = quantile(X, 1 - cover);
    fill(0, 0, [&](size_t k, V3 d, int i, int j, float* o) {
      float R = *F.R.at(i, j) * (1 + wrinkle(d, field, 0.35f, 0.35f, slope, off, 6));
      // Hydrogen shines only where the gas ahead is still partly neutral: the side toward the denser clouds.
      float x = X[k], neutral = std::exp(3.2f * std::min(x - cut, 0.9f)) * std::exp(0.3f * fbm(d * 5.f + V3{off, 0, 0}, 4));
      o[0] = R; o[1] = (neutral + 0.01f) * F.v[k] * R * R; o[2] = 0; o[3] = 0;
    });
  } else if (cls == "cc") {
    float t = rnd.in(0.25f, 1.2f), n0 = rnd.in(0.6f, 3.f); Rf = 5 * std::pow(1 / n0, .2f) * std::pow(t, .4f) * 0.75f; float Rr = 0.68f * Rf;
    fprintf(stderr, "cc %d: t %.2f kyr forward shock %.2f pc, ejecta %.2f pc\n", seed, t, Rf, Rr);
    float cell = rnd.in(1.5f, 2.3f), gap = rnd.in(-0.5f, 0.3f); V3 kick = norm({rnd.gauss(), rnd.gauss(), rnd.gauss()});
    for (int l = 0; l < 4; l++) fill(0, 0, [&, l](size_t k, V3 d, int i, int j, float* o) {
      // Ejecta heated by the reverse shock: walls of cavities 0.3-0.6 of the radius, broken into knots.
      V3 q = d * cell + V3{off, 0, 0}, wq = q + V3{fbm(q * 1.3f, 5, 0.6f), fbm(q * 1.3f + V3{9, 2, 4}, 5, 0.6f), fbm(q * 1.3f + V3{1, 8, 5}, 5, 0.6f)} * 0.11f; Cell c = cells(wq);
      float wd = 0.05f + 0.07f * c.bright, wall = std::exp(-0.5f * c.edge * c.edge / (wd * wd)), big = fbm(d * 1.1f + V3{off, 5, 0}, 4) + 0.8f * dot(d, kick);
      V3 z = d * 17.f + V3{0, off + 9.f * l, 0}; z = z + V3{fbm(d * 13.f, 3), fbm(d * 13.f + V3{4, 4, 1}, 3), fbm(d * 13.f + V3{8, 1, 4}, 3)} * 0.5f; Cell strand = cells(z);
      float body = fbm(d * 6.f + V3{0, off, 3.f * l}, 4, 0.7f), knot = fbm(d * 40.f + V3{0, off, 7.f * l}, 3, 0.8f);
      // Knots and short crooked strands rather than an even surface.
      float grain = std::exp(-0.5f * strand.edge * strand.edge / (0.09f * 0.09f)) * std::pow(strand.bright, 1.5f) + 0.5f * smooth(1.0f, 2.4f, knot);
      float L = (wall * (0.15f + 1.2f * c.bright) + 0.03f) * smooth(gap, gap + 0.9f, big + 0.5f * body) * std::exp(1.0f * body) * (grain + 0.02f);
      float Rk = Rr * (1 + 0.09f * fbm(d * 1.2f + V3{off, 1, 1}, 2) + 0.055f * (l - 1.5f) + 0.035f * fbm(d * 3.f + V3{off, 1.f * l, 7}, 2) + 0.12f * dot(d, kick) - 0.10f * std::min(c.edge, 0.5f));
      float s = smooth(-0.7f, 0.7f, fbm(d * 2.6f + V3{5, off, 0}, 5, 0.65f) + 0.4f * (l - 1.5f));   // sulphur-rich and oxygen-rich patches
      o[0] = Rk; o[1] = L * s; o[2] = 1.3f * L * (1 - 0.88f * s); o[3] = 0; });
    // Fast knots ahead of the shell, thickest in one or two streams. Each keeps one distance, so none is drawn out.
    V3 jet = norm({rnd.gauss(), rnd.gauss(), rnd.gauss()});
    for (int l = 0; l < 3; l++) fill(0, 0, [&, l](size_t k, V3 d, int i, int j, float* o) {
      float fq = 22.f + 9.f * l; V3 p = d * fq + V3{off, 5.f * l, 0}, cc{std::floor(p.x), std::floor(p.y), std::floor(p.z)}; float best = 1e9; uint32_t bh = 0;
      for (int m = 0; m < 27; m++) { int X = int(cc.x) + m % 3 - 1, Y = int(cc.y) + m / 3 % 3 - 1, Z = int(cc.z) + m / 9 - 1; uint32_t h = uint32_t(X) * 0x8da6b343u + uint32_t(Y) * 0xd8163841u + uint32_t(Z) * 0xcb1ab31fu; h = (h ^ (h >> 16)) * 0x7feb352du; h = (h ^ (h >> 15)) * 0x846ca68bu; h ^= h >> 16;
        V3 e = V3{X + (h & 1023) / 1023.f, Y + ((h >> 10) & 1023) / 1023.f, Z + ((h >> 20) & 1023) / 1023.f} - p; float r = dot(e, e); if (r < best) { best = r; bh = h * 0x9E3779B1u; } }
      float u1 = (bh >> 22) / 1023.f, u2 = ((bh >> 12) & 1023) / 1023.f, g = std::fabs(dot(d, jet)), st = std::exp((g - 1) / 0.04f) * (dot(d, jet) > 0 ? 1.f : 0.35f);
      o[0] = Rr * (1.15f + (0.35f + 0.5f * st) * u1); float L = (u2 < 0.10f + 0.75f * st ? 1.f : 0.f) * std::exp(-best / (0.10f * 0.10f)) * (0.25f + 1.2f * u1 * u1); o[1] = 1.2f * L; o[2] = 0.35f * L; o[3] = 0; });
  } else if (cls == "pwn") {
    float t = rnd.in(0.7f, 3.f); Rf = std::min(4.f, 1.7f * std::pow(t, 1.2f)); float q = rnd.in(0.25f, 0.55f), nc = rnd.in(1.1f, 1.6f);
    fprintf(stderr, "pwn %d: t %.2f kyr R %.2f pc\n", seed, t, Rf);
    float lop = rnd.in(0, 0.12f); V3 side = norm({rnd.gauss(), rnd.gauss(), rnd.gauss()});
    auto body = [&](V3 d) { float a = dot(d, axis); return Rf * (1 - 0.3f * q) / std::sqrt(a * a / ((1 + q) * (1 + q)) + 1 - a * a) * (1 + 0.04f * fbm(d * 1.4f + V3{off, 0, 0}, 3) + lop * dot(d, side)); };
    // Threads: swept-up ejecta drawn into cell edges by the light bubble that pushes them (Rayleigh-Taylor), on nested shells.
    for (int l = 0; l < 4; l++) { const float scale[4] = {1, 1.25f, 1.9f, 3.6f}, deep[4] = {1, 0.78f, 0.95f, 1.0f}, wt[4] = {1, 0.7f, 0.4f, 0.15f}, wdt[4] = {0.0085f, 0.0075f, 0.0055f, 0.004f};
      fill(0, 0, [&, l](size_t k, V3 d, int i, int j, float* o) {
        float L = 0, sc = nc * scale[l], hang = 0;
        for (int m = 0; m < 3; m++) {
          V3 sd{off + 11.f * l + 23.f * m, 5.f * m, 0}; V3 q0 = d * (sc * 1.15f) + sd; q0 = q0 + V3{fbm(q0 * 0.9f, 4, 0.5f), fbm(q0 * 0.9f + V3{9, 2, 4}, 4, 0.5f), fbm(q0 * 0.9f + V3{1, 8, 5}, 4, 0.5f)} * 0.20f;
          // Edges of warped cells: they branch, and never close into small rings.
          float e = 0.5f * cells(q0).edge / (sc * 1.15f), w = wdt[l] * (m ? 0.7f : 1.f), b = fbm(d * (1.1f * scale[l]) + sd, 3, 0.45f), kn = fbm(d * 8.f + sd, 4, 0.7f);
          b = std::exp(1.9f * std::min(b, 1.5f) - 1.4f); w *= std::pow(b, 0.35f) * std::exp(0.3f * kn);
          // A bright spine with a faint sheath of finer strands.
          L += b * std::exp(0.4f * kn) * (std::exp(-0.5f * e * e / (w * w)) + 0.10f * std::exp(-e / (2.5f * w))); hang = std::max(hang, std::exp(-e / 0.10f) * std::min(b, 1.f));
        }
        L *= wt[l];
        float R = body(d) * deep[l] * (1 - 0.07f * hang + 0.04f * fbm(d * 1.8f + V3{off, 1.f * l, 0}, 2));
        float ion = smooth(-0.7f, 0.9f, fbm(d * 2.4f + V3{3, off, 1.f * l}, 5, 0.6f) + (l == 3 ? 0.9f : l == 1 ? -0.5f : 0));
        o[0] = R; o[1] = L * (1 - 0.7f * ion); o[2] = L * (0.10f + 0.9f * ion); o[3] = 0; }); }
    synR = Rf * (1 - 0.3f * q); synA = axis; synQ = 1 + q;
  } else {
    Rf = rnd.in(3, 8); float q = rnd.in(0.05f, 0.35f); int kind = int(3 * rnd());   // clean, broken, mixed [48]
    float soft = kind == 0 ? 0.2f : kind == 1 ? 0.55f : 0.35f;
    Front F = carry(gas, c0, Rf, 0.25f * Rf, soft, axis, q, 0.08f, rnd), G = carry(gas, c0, Rf * rnd.in(1.04f, 1.12f), 0.3f * Rf, 0.7f * soft, axis, 0.7f * q, 0.12f, rnd);
    fprintf(stderr, "wind %d: R %.1f pc kind %d\n", seed, F.mean, kind); float nc = rnd.in(2.6f, 4.2f), more = 0.6f / soft; V3 lop = norm({rnd.gauss(), rnd.gauss(), rnd.gauss()});
    fill(0, 0, [&](size_t k, V3 d, int i, int j, float* o) {
      // Swept slow wind, broken by the fast wind behind it: a net of dense strands between thin places.
      float al = dot(d, axis), net = 0, dip = 0;
      for (int m = 0; m < 5; m++) { V3 sd{off + 17.f * m, 0, 3.f * m}; float sc = nc * (m < 2 ? 0.8f : m < 4 ? 1.7f : 3.4f), e = thread(d, sc, sd), b = std::exp(1.3f * std::min(fbm(d * sc + sd, 4, 0.6f), 1.8f) - 1.0f), w = (m < 2 ? 0.014f : m < 4 ? 0.009f : 0.006f) * std::pow(b, 0.4f);
        net += b * (std::exp(-0.5f * e * e / (w * w)) + 0.22f * std::exp(-e / (3.f * w))) * (m < 2 ? 1 : 0.6f); dip = std::max(dip, std::exp(-e / 0.06f)); }
      float L = (0.02f + net) * std::exp(1.0f * more * F.n[k] * 0.6f + 0.7f * fbm(d * 7.f + V3{off, 0, 0}, 5, 0.75f)) * (0.35f + 1.8f * al * al);
      float big = fbm(d * 1.4f + V3{0, 0, off}, 4) + 0.6f * more * F.n[k] + 0.7f * dot(d, lop), cut = kind == 0 ? -1.6f : kind == 1 ? -0.1f : -0.6f; L *= smooth(cut, cut + 1.0f, big);
      float R = *F.R.at(i, j) * (1 + wrinkle(d, field, 0.6f, 0.45f, 0.06f, off, 6) + 0.03f * dip);
      o[0] = R; o[1] = L * R * R; o[2] = 0.15f * L * R * R; o[3] = 0; });
    fill(0, 0, [&](size_t k, V3 d, int i, int j, float* o) { float R = *G.R.at(i, j) * (1 + wrinkle(d, field, 0.35f, 0.5f, 0.04f, off + 9, 6)), big = fbm(d * 1.1f + V3{off, off, 0}, 4) + 0.5f * more * G.n[k] + 0.5f * dot(d, lop);
      o[0] = R; o[1] = 0; o[2] = R * R * 0.02f * std::exp(1.8f * std::min(big, 1.3f)); o[3] = 0; });
  }
  // View and light.
  float rmax = 0, thickest = 0; for (auto& s : S) for (int j = 0; j < N; j++) for (int i = 0; i < N; i++) if (s.m.at(i, j)[1] + s.m.at(i, j)[2] > 0) rmax = std::max(rmax, s.m.at(i, j)[0]);
  V3 f = norm({rnd.gauss(), rnd.gauss(), rnd.gauss()}), a = norm(cross(f, {0.3f, 0.2f, 1})), b = cross(f, a); (void)thickest;
  float half = 1.1f * rmax / zoom, px = 2 * half / W; std::vector<float> im(size_t(W) * W * 3); long knots = 0;
  for (auto& s : S) {
    float lo = 1e9, hi = 0, lag = 0; for (int j = 0; j < N; j++) for (int i = 0; i < N; i++) { const float* q = s.m.at(i, j); lo = std::min(lo, q[0] - std::max(q[3], 0.f)); hi = std::max(hi, q[0]); lag = std::max(lag, std::fabs(q[3])); }
    float d = std::max(0.4f * px, s.thick), out = hi + s.lead + 4 * d + lag, inner = lo - 4 * d;
    double lum = 0, w0 = 0, got = 0; for (int j = 0; j < N; j++) for (int i = 0; i < N; i++) { float w = solid(i, j); lum += w * (s.m.at(i, j)[1] + s.m.at(i, j)[2]); w0 += w; } lum *= 4 * 3.14159265 / w0;
#pragma omp parallel for schedule(dynamic, 4) reduction(+ : knots, got)
    for (int y = 0; y < W; y++) for (int x = 0; x < W; x++) {
      V3 o = a * ((x + .5f) * px - half + cx * rmax) + b * (half - (y + .5f) * px + cy * rmax); float b2 = dot(o, o);
      if (b2 > out * out) continue;
      float te = std::sqrt(out * out - b2), q[4], p[4], t = -te; float* I = &im[(size_t(y) * W + x) * 3];
      float hole = b2 < inner * inner ? std::sqrt(inner * inner - b2) : 0;
      auto knot = [&](float t, float* q) { V3 w = o + f * t; float r = len(w); s.m.read(w, q); q[0] = r - q[0]; q[3] += q[0]; knots++; return r; };
      float r = knot(t, q);
      while (t < te) {
        float near = std::min(std::fabs(q[0]), std::fabs(q[3])), h = std::max(0.33f * near, 1.3f * px), u = std::min(te, t + h);
        if (hole > 0 && t > -hole && t < hole) { u = hole; }
        float r2 = knot(u, p), rr = r * r2, e = 0.5f * (u - t) / rr;
        float A = layer(q[3], p[3], d) * (q[1] + p[1]) * e, O = layer(q[0] - s.lead, p[0] - s.lead, d) * (q[2] + p[2]) * e;
        I[0] += A; I[1] += O; got += A + O; t = u; r = r2; std::memcpy(q, p, 16);
      }
    }
    fprintf(stderr, "  light drawn / light of the shock: %.4f\n", got * px * px / lum);
  }
  if (synR > 0) for (int y = 0; y < W; y++) for (int x = 0; x < W; x++) {   // smooth cloud, brighter to the middle
    V3 o = a * ((x + .5f) * px - half + cx * rmax) + b * (half - (y + .5f) * px + cy * rmax); float s = 0; const int n = 48; for (int i = 0; i < n; i++) { V3 p = o + f * (rmax * (2 * (i + .5f) / n - 1)); p = p + axis * (dot(p, axis) * (1 / synQ - 1));
      float r = len(p) / synR; if (r < 1.1f) { float w = 1 + 0.35f * fbm(p * (3.f / synR) + V3{off, 0, 0}, 5, 0.6f); s += (1 - smooth(0.75f, 1.0f, r + 0.05f * fbm(p * (5.f / synR), 3))) * std::exp(-1.3f * r * r) * std::max(0.1f, w); } }
    im[(size_t(y) * W + x) * 3 + 2] = s / n; }
  fprintf(stderr, "  map reads per pixel %.1f\n", double(knots) / W / W);
  FILE* fo = fopen(argv[2], "wb"); fwrite(im.data(), 4, im.size(), fo); fclose(fo);
}
