// Pictures of debris and planetary nebulae: a volume marched on the CPU whose light comes only from tables of the
// chemistry (tables.py). g++ -O3 -march=native -ffast-math -fopenmp -o march march.cpp ; ./march job.bin out.f32
// Job: 16 floats of header, then tables. Kinds: 0 core collapse, 1 Type Ia, 2 planetary nebula.
#include <algorithm>
#include <cmath>
#include <cstdint>
#include <cstdio>
#include <vector>
using std::max; using std::min;
struct V { float x, y, z; };
static V operator+(V a, V b) { return {a.x + b.x, a.y + b.y, a.z + b.z}; }
static V operator-(V a, V b) { return {a.x - b.x, a.y - b.y, a.z - b.z}; }
static V operator*(V a, float s) { return {a.x * s, a.y * s, a.z * s}; }
static float dot(V a, V b) { return a.x * b.x + a.y * b.y + a.z * b.z; }
static float len(V a) { return std::sqrt(dot(a, a)); }
static V cross(V a, V b) { return {a.y * b.z - a.z * b.y, a.z * b.x - a.x * b.z, a.x * b.y - a.y * b.x}; }
static V unit(V a) { return a * (1 / max(len(a), 1e-20f)); }
static float ss(float a, float b, float x) { float t = min(1.f, max(0.f, (x - a) / (b - a))); return t * t * (3 - 2 * t); }
static uint32_t hash(int x, int y, int z, uint32_t s) { uint32_t h = uint32_t(x) * 0x8da6b343u + uint32_t(y) * 0xd8163841u + uint32_t(z) * 0xcb1ab31fu + s * 0x9E3779B1u; h = (h ^ (h >> 16)) * 0x7feb352du; h = (h ^ (h >> 15)) * 0x846ca68bu; return h ^ (h >> 16); }
static float noise(V p, uint32_t s) {   // gradient noise, rms about 0.27
  float X = std::floor(p.x), Y = std::floor(p.y), Z = std::floor(p.z), x = p.x - X, y = p.y - Y, z = p.z - Z; auto f = [](float t) { return t * t * t * (t * (t * 6 - 15) + 10); };
  float v[8]; for (int i = 0; i < 8; i++) { uint32_t h = hash(int(X) + (i & 1), int(Y) + ((i >> 1) & 1), int(Z) + (i >> 2), s); float a = x - (i & 1), b = y - ((i >> 1) & 1), c = z - (i >> 2); uint32_t q = (h >> 2) % 3; float g = q == 2 ? b : a, e = q == 0 ? b : c; v[i] = (h & 1 ? -g : g) + (h & 2 ? -e : e); }
  float a = f(x), b = f(y), c = f(z); for (int i = 0; i < 4; i++) v[i] += c * (v[i + 4] - v[i]); v[0] += b * (v[2] - v[0]); v[1] += b * (v[3] - v[1]); return v[0] + a * (v[1] - v[0]);
}
static float fbm(V p, uint32_t s, int oct, float gain = .55f) { float a = 1, t = 0, n = 0; for (int o = 0; o < oct; o++) { t += a * noise(p, s + 101 * o); n += a * a; a *= gain; p = p * 2.07f + V{1.7f, 9.2f, 3.1f}; } return t / (.27f * std::sqrt(n)); }  // rms 1
static float ridge(V p, uint32_t s, int oct) { float a = 1, t = 0, n = 0; for (int o = 0; o < oct; o++) { float r = 1 - min(1.f, 3.f * std::fabs(noise(p, s + 131 * o))); t += a * r * r; n += a; a *= .6f; p = p * 2.1f + V{3.3f, 7.9f, 1.3f}; } return t / n; }
struct Tab { int n, k; std::vector<float> a; void at(float u, float* o) const { float x = min(1.f, max(0.f, u)) * (n - 1); int i = min(n - 2, int(x)); float f = x - i; for (int c = 0; c < k; c++) o[c] = a[i * k + c] * (1 - f) + a[(i + 1) * k + c] * f; } };

int main(int argc, char** argv) {
  FILE* f = fopen(argv[1], "rb"); float H[24]; if (!f || fread(H, 4, 24, f) != 24) return 1;
  int kind = int(H[0]), W = int(H[1]), K = int(H[3]), N = int(H[4]); uint32_t seed = uint32_t(H[2]); Tab T{N, K, std::vector<float>(size_t(N) * K)}; if (fread(T.a.data(), 4, T.a.size(), f) != T.a.size()) return 1; fclose(f);
  // H: 5 Rr/Rb, 6 shocked share, 7 plume, 8 jets, 9 lop, 10 steps, 11 zoom | nebula: 5 contrast a, 6 opening b, 7 photons over gas, 8 knots, 12 halo
  auto rnd = [&](int k) { return (hash(k, 7, 3, seed) >> 8) / 16777216.f; }; auto dir = [&](int k) { float z = 2 * rnd(k) - 1, p = 6.2831853f * rnd(k + 1), r = std::sqrt(1 - z * z); return V{r * std::cos(p), r * std::sin(p), z}; };
  V axis = dir(10), kick = dir(20), view = kind == 2 ? unit(cross(axis, dir(30)) + axis * H[13]) : dir(30), up = unit(cross(view, V{.3f, .2f, .93f})), right = cross(up, view); V off{40 * rnd(40), 40 * rnd(41), 40 * rnd(42)};
  int steps = int(H[10]); float half = 1.12f / H[11]; std::vector<float> im(size_t(W) * W * K, 0.f);
  // ---- planetary nebula: gas on directions x radius, then the photon budget along each direction
  const int D = 384, M = 224; std::vector<float> rho, left; float Rn = 1;
  auto octd = [](float u, float v) { float x = 2 * u - 1, y = 2 * v - 1, z = 1 - std::fabs(x) - std::fabs(y); if (z < 0) { float a = x; x = (1 - std::fabs(y)) * (a >= 0 ? 1 : -1); y = (1 - std::fabs(a)) * (y >= 0 ? 1 : -1); } return unit(V{x, y, z}); };
  auto octu = [](V d, float& u, float& v) { float s = 1 / (std::fabs(d.x) + std::fabs(d.y) + std::fabs(d.z)), x = d.x * s, y = d.y * s; if (d.z < 0) { float a = x; x = (1 - std::fabs(y)) * (a >= 0 ? 1 : -1); y = (1 - std::fabs(a)) * (y >= 0 ? 1 : -1); } u = .5f * x + .5f; v = .5f * y + .5f; };
  if (kind == 2) {
    rho.resize(size_t(D) * D * M); left = rho; float a = H[5], b = H[6]; double use = 0;
    float gmin = 1 - a, scale = .62f * std::pow(gmin, .2f);
#pragma omp parallel for schedule(dynamic, 4) reduction(+ : use)
    for (int j = 0; j < D; j++) for (int i = 0; i < D; i++) {
      V d = octd((i + .5f) / D, (j + .5f) / D); float c = dot(d, axis), g = 1 - a * (1 - std::exp(-2 * b * c * c)) / (1 - std::exp(-2 * b)), R = scale * std::pow(g, -.2f); V q = d * 2.2f + off;
      R *= 1 + .05f * fbm(q, seed + 1, 5, .6f); float edge = 1.24f + .03f * fbm(d * 3.f + off, seed + 2, 4), S = 1; size_t o = (size_t(j) * D + i) * M;
      for (int k = 0; k < M; k++) {
        float r = (k + .5f) / M, x = r / R; V p = d * r; V w{fbm(p * 5.f + off, seed + 5, 3), fbm(p * 5.f + off, seed + 6, 3), fbm(p * 5.f + off, seed + 7, 3)};
        float cl = std::exp(.42f * fbm(p * 6.f + w * .4f + off, seed + 8, 6, .60f) - .09f) * (.7f + 1.0f * ridge(p * 6.5f + w * .14f + off, seed + 9, 4));
        float body = ss(.95f, 1.02f, x) * (2.2f * std::exp(-(x - 1) / .07f) + .6f) * (1 - ss(edge - .03f, edge + .06f, x)) * std::pow(scale / R, 1.8f), in = .035f * (1 - ss(.9f, 1.02f, x)), halo = H[12] * (1 - ss(.9f, 1.f, r)) * (R * edge * R * edge) / (r * r) * ss(edge, edge + .1f, x) * (1 + .7f * std::pow(std::cos(3.14159f * (r / .09f + .2f * w.x)), 6.f));
        float n = body * cl + in * std::exp(.4f * w.y) + halo * std::exp(.35f * w.z);
        if (H[8] > 0) { V u = d * 26.f + off; float X = std::floor(u.x), Y = std::floor(u.y), Z = std::floor(u.z), bst = 9; uint32_t hh = 0; for (int m = 0; m < 27; m++) { int A = int(X) + m % 3 - 1, B = int(Y) + m / 3 % 3 - 1, C = int(Z) + m / 9 - 1; uint32_t h = hash(A, B, C, seed + 77); V e = V{A + (h & 1023) / 1023.f, B + ((h >> 10) & 1023) / 1023.f, C + ((h >> 20) & 1023) / 1023.f} - u; float t = dot(e, e); if (t < bst) { bst = t; hh = h * 0x9E3779B1u; } }
          float rk = R * (1.02f + .25f * ((hh >> 20) / 4096.f)); if ((hh & 255) < 255 * H[8] * std::exp(-2 * c * c)) { float t = (r - rk) / .012f; n += std::exp(-bst / .035f) * (t < 0 ? 9 * std::exp(-t * t) : 9 * std::exp(-t) + .8f * std::exp(-t / 9)); } }
        rho[o + k] = n; use += n * n * r * r / M / double(D) / D;
      }
    }
    // One star feeds every direction alike: photons left after each cell.
#pragma omp parallel for
    for (int t = 0; t < D * D; t++) { float s = 1; for (int k = 0; k < M; k++) { float r = (k + .5f) / M, n = rho[size_t(t) * M + k]; left[size_t(t) * M + k] = max(s, 0.f); s -= n * n * r * r / M / float(use) / H[7]; } }
  }
  float Rr = H[5], msh = H[6];
  auto light = [&](V p, float* out) {
    float r = len(p); if (r > 1.1f) return; V d = p * (1 / max(r, 1e-6f)); float e[24];
    if (kind == 2) {
      if (r > .998f) return; float u, v; octu(d, u, v); u = u * D - .5f; v = v * D - .5f; float w = r * M - .5f; int i = int(std::floor(u)), j = int(std::floor(v)), k = max(0, min(M - 2, int(std::floor(w)))); float a = u - i, b = v - j, c = min(1.f, max(0.f, w - k)), n = 0, l = 0;
      for (int q = 0; q < 8; q++) { int x = i + (q & 1), y = j + ((q >> 1) & 1); if (x < 0 || x >= D) { x = min(D - 1, max(0, x)); y = D - 1 - y; } if (y < 0 || y >= D) { y = min(D - 1, max(0, y)); x = D - 1 - x; } float g = (q & 1 ? a : 1 - a) * (q & 2 ? b : 1 - b) * (q & 4 ? c : 1 - c); size_t o = (size_t(y) * D + x) * M + k + (q >> 2); n += g * rho[o]; l += g * left[o]; }
      T.at(1 - l, e); if (l > 0) for (int q = 0; q < K - 1; q++) out[q] += e[q] * n * n; out[K - 1] += n; return;                 // last channel: gas
    }
    V w{fbm(p * 2.6f + off, seed + 1, 4), fbm(p * 2.6f + off, seed + 2, 4), fbm(p * 2.6f + off, seed + 3, 4)};
    float big = fbm(d * 1.5f + off, seed + 4, 3), lop = 1 + H[9] * dot(d, kick), Rb = 1 - .02f + (kind ? .012f : .02f) * fbm(d * 2.2f + off, seed + 5, 6, .5f), R1 = Rr * (1 + .05f * big + .5f * H[9] * dot(d, kick));
    // Fingers: the edge of the debris reaches out in narrow plumes and falls back between them.
    float fing = fbm(d * (kind ? 9.f : 6.f) + w * .10f + off, seed + 6, 5, .6f), Rc = min(Rb - .015f, (kind ? .90f : .84f) * Rb * (1 + .045f * fing + .02f * big));
    if (r > Rb) return;
    if (r > Rc) { float x = (r - Rc) / max(Rb - Rc, 1e-3f); out[K - 3] += (.35f + .65f * x) * std::exp(.6f * w.x + .3f * fbm(p * 7.f + off, seed + 23, 4)); float rim = std::exp(-(Rb - r) / .006f); out[K - 2] += rim * (.15f + .85f * std::pow(std::fabs(dot(d, axis)), 3.f)) * std::exp(.35f * fbm(d * 4.f + off, seed + 9, 4)); float t = (Rb - r) / .007f, x0 = dot(d, kick) + .45f * fbm(d * 1.6f + off, seed + 21, 5, .6f); out[K - 1] += std::exp(-t) * std::exp(4.5f * min(x0 - .9f, .6f)) * std::exp(.5f * fbm(d * 9.f + off, seed + 22, 4)); return; }
    bool hot = r > R1; float m = hot ? msh * (Rc - r) / max(Rc - R1, 1e-3f) : msh + (1 - msh) * (1 - std::pow(r / R1, 3.f));
    // Overturn: plumes carry deep gas outwards. Only the layer coordinate moves.
    float pl = fbm(d * (kind ? 3.4f : 2.1f) + w * .12f + off, seed + 7, 4, .5f); m += H[7] * (ss(.45f, 1.25f, pl) * (1 - m) - .35f * ss(.2f, 1.5f, -pl) * m) * (hot ? 1.f : .7f) + .05f * w.y * m * (1 - m) * 4;
    float jet = H[8] * ss(.90f, .985f, std::fabs(dot(d, kick))); m = m + jet * (.93f - m) * ss(.3f, .8f, r);
    V q = p * 3.3f + w * .16f + off; float cell = ridge(q, seed + 8, 3), fine = fbm(p * 11.f + w * .5f + off, seed + 12, 6, .68f);
    float n; if (hot) { n = std::exp(.75f * fine - .28f) * (kind ? .55f + .9f * cell : .16f + 2.6f * cell * cell) * lop; n *= .45f + .55f * std::exp(-(r - R1) / (.25f * (Rc - R1))) + .35f * ss(.6f, 1.f, (r - R1) / (Rc - R1)); }
    else n = (kind ? .8f : .25f + 1.7f * cell * cell) * std::exp(.4f * fine) * .45f;
    T.at(m, e); int half = (K - 3) / 2;
    // First half of the channels: shocked. The other half: debris still coasting (its own table columns).
    float ion = 1; if (hot) { float knot = ss(1.2f, 2.6f, fbm(p * 19.f + off, seed + 15, 4, .75f) + .8f * cell); for (int c = 0; c < half; c++) out[c] += e[c] * n * n * ion; for (int c = half; c < K - 3; c++) if (H[14 + c - half] > 0) out[c] += e[c] * H[14 + c - half] * knot * n * n * 6; }
    for (int c = half; c < K - 3; c++) if (H[14 + c - half] < 0) out[c] += e[c] * n;
  };
#pragma omp parallel for schedule(dynamic, 2)
  for (int y = 0; y < W; y++) for (int x = 0; x < W; x++) {
    float u = (2 * (x + .5f) / W - 1) * half, v = (1 - 2 * (y + .5f) / W) * half, b2 = u * u + v * v; if (b2 > 1.02f) continue; float h = std::sqrt(1.02f - b2), ds = 2 * h / steps, j = (hash(x, y, 1, 5) >> 8) / 16777216.f; float* o = &im[(size_t(y) * W + x) * K];
    for (int s = 0; s < steps; s++) light(right * u + up * v + view * (-h + (s + j) * ds), o);
    for (int c = 0; c < K; c++) o[c] *= ds;
  }
  f = fopen(argv[2], "wb"); fwrite(im.data(), 4, im.size(), f); fclose(f);
}
